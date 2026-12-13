// DMS and its plugins through their IPC, with the PC guides (shared/guides.ts). A target alone gives its guide; a call
// is checked against it (an unknown function or a wrong argument is refused with the right syntax, nothing run), runs as
// `dms ipc call` through the same gate as run_shell (its row in the chat, a card when the trust level wants one), and
// is judged: an answer that means nothing was done (No timer, not found, an error, a non-zero exit, nothing at all)
// comes back as an error with the guide to retry once, and the chat's row turns red. After an action, the target's
// read function (status, list, get…) shows its effect, on the same row and to the model.
import { homedir } from 'node:os';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  checkCall,
  failureOf,
  type Guides,
  guideText,
  type IpcFn,
  isRead,
  isTimer,
  parseIpcShow,
  readGuides,
  type TargetGuide,
  TIMER_FALLBACK,
} from '../../../shared/guides.ts';
import { loadTrust } from '../../../shared/trust.ts';
import { gate, type Island } from '../island.ts';
import { refused, run, stream, text } from '../run.ts';
import { decideShell } from '../safety/gate.ts';
import { maskSecrets } from '../safety/mask.ts';

const HOME = homedir();

// A word as bash reads it back: bare when it is safe, else in single quotes
const quote = (s: string) => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`);
// dms reads a word starting with - as its own option: -- before the arguments says they are not
const argvOf = (target: string, fn: string, args: string[]) => [
  'ipc',
  'call',
  target,
  fn,
  ...(args.some((a) => a.startsWith('-')) ? ['--'] : []),
  ...args,
];
export const ipcLine = (target: string, fn: string, args: string[]): string =>
  ['dms', ...argvOf(target, fn, args)].map(quote).join(' ');

// `dms ipc show` now, by target (empty: DMS does not answer)
async function liveTargets(): Promise<Record<string, IpcFn[]>> {
  const r = await run('dms', ['ipc', 'show'], { timeout: 5000 });
  return r.code === 0 ? parseIpcShow(r.out) : {};
}

// A target the guides do not know yet (a plugin just installed) but DMS shows: its functions by name
const bare = (target: string, fns: IpcFn[]): TargetGuide => {
  const verify = (
    fns.find((f) => f.name === 'status' && !f.args.length) ?? fns.find((f) => isRead(f.name) && !f.args.length)
  )?.name;
  return { target, title: 'DMS IPC (no guide yet)', about: '', fns, fails: [], live: true, from: 'none', verify };
};

// What to say of a target nobody has: the near names, or for a timer what to do without a timer plugin
function unknown(target: string, g: Guides | null, live: Record<string, IpcFn[]>): string {
  const names = [...new Set([...Object.keys(g?.targets ?? {}), ...Object.keys(live)])];
  if (!names.length) return 'DMS is not running and no guide is made yet: no DMS call can work now. Tell the user.';
  const low = target.toLowerCase();
  const asked = /timer|minut|chrono|countdown|alarm/i.test(target);
  // a timer asked by another name: the timer plugin there is, else the reminder without one
  const timers = asked
    ? Object.values(g?.targets ?? {})
        .filter(isTimer)
        .map((t) => t.target)
    : [];
  const near = [
    ...new Set([...names.filter((n) => n.toLowerCase().includes(low) || low.includes(n.toLowerCase())), ...timers]),
  ];
  const timer = asked && !timers.length;
  return [
    `No DMS target "${target}".`,
    near.length ? `Did you mean ${near.join(', ')}?` : '',
    timer ? TIMER_FALLBACK.replace(/^- /, '') : '',
    near.length || timer ? '' : `The targets: ${names.join(', ')}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

// Why a target that should be there did not answer, and what can be done
function notThere(g: TargetGuide, failed: string): string {
  if (failed === 'DMS is not running')
    return 'DMS is not running: no DMS call can work now. Tell the user; systemctl --user start dms starts it (ask first).';
  return `${g.target} is not running now: ${
    g.plugin
      ? `the plugin ${g.plugin} is off or was removed. dms_ipc plugins enable ${g.plugin} turns it back on (ask the user first).`
      : 'DMS may be restarting: try again in a moment.'
  }${/timer/i.test(g.about) ? ` Meanwhile, ${TIMER_FALLBACK.replace(/^- No timer plugin: /, '')}` : ''}`;
}

export function registerDms(s: McpServer): void {
  s.registerTool(
    'dms_ipc',
    {
      description:
        'DMS and its plugins (theme, wallpaper, bar, timers, panels…), through their IPC: the targets are listed in your prompt. Give a target alone to read its guide (what each function does and takes, the answers that mean it failed, how to check); give the function and its arguments to call it. A wrong call is refused with the right syntax, nothing run. A failed answer (No timer, not found, an error) comes back as an error with the guide: retry once with the right call. After an action, the state read back shows whether it worked. The target can also be a command (niri msg, nmcli, wpctl, playerctl) to read its guide; run those with run_shell.',
      inputSchema: {
        target: z.string().describe('A target from your prompt: smartTimer, theme, wallpaper…'),
        function: z.string().optional().describe("The function to call; leave it out to read the target's guide"),
        args: z
          .union([z.array(z.union([z.string(), z.number(), z.boolean()])), z.string(), z.number(), z.boolean()])
          .optional()
          .describe('Its arguments in order; a text with spaces is ONE argument: ["30 min lasagnes"]'),
        why: z.string().optional().describe('One short sentence for the user: what this call does.'),
      },
      annotations: { destructiveHint: true },
    },
    async ({ target, function: fn, args, why }) => {
      const g = readGuides();
      const cmd = g?.commands[target];
      if (cmd) return text(`${cmd.name}: run it with run_shell.\n${cmd.text}`);
      let guide = g?.targets[target] ?? null;
      let live: Record<string, IpcFn[]> | null = null;
      if (!guide) {
        live = await liveTargets();
        if (live[target]) guide = bare(target, live[target]);
        else return text(unknown(target, g, live), true);
      }
      if (!fn) return text(guideText(guide));
      const list = args === undefined ? [] : Array.isArray(args) ? args : [args];
      const c = checkCall(guide, fn, list);
      if (c.error !== undefined) return text(`Not run: ${c.error}`, true);
      const line = ipcLine(target, fn, c.argv);
      const d = decideShell(line, { cwd: HOME, home: HOME, trust: loadTrust() });
      const { yes, io } = await gate(
        {
          title: d.auto ? 'Bmo called DMS' : 'Bmo wants to call DMS',
          detail: line,
          why: why ?? '',
          kind: 'shell',
          rule: d.rule,
        },
        d.auto,
      );
      if (!yes) return refused;
      // the row ends once the answer is judged and the state read back
      const held: Island | null = io && { ...io, done: () => {} };
      const r = await stream('dms', argvOf(target, fn, c.argv), HOME, held, 15000);
      const ret = guide.fns.find((x) => x.name === fn)?.ret;
      const failed = failureOf(guide, fn, r.out, r.code, ret);
      if (failed) {
        io?.done(r.code || 1, failed);
        let fresh = guide;
        if (/^(Target|Function) not found/.test(failed) || failed === 'DMS is not running') {
          live ??= await liveTargets();
          // the plugin changed its functions since the guide was made: the ones it has now
          if (live[target] && failed.startsWith('Function')) fresh = { ...guide, fns: live[target] };
          else return text(`FAILED: ${failed}. ${notThere(guide, failed)}`, true);
        }
        return text(
          `FAILED: ${failed}${r.out && !r.out.startsWith(failed) ? ` (it answered: ${r.out.slice(0, 300)})` : ''}. Nothing was done. Read the guide below, retry once with the right call, and if that fails too tell the user plainly.\n\n${guideText(fresh)}`,
          true,
        );
      }
      let check = '';
      if (!isRead(fn) && guide.verify && guide.verify !== fn) {
        const v = await run('dms', ['ipc', 'call', target, guide.verify], { timeout: 5000 });
        check = `Read back with ${guide.verify}: ${v.out.trim() || '(nothing)'}`;
        // the row's output already ends its line
        io?.out(maskSecrets(`\n${check}\n`));
        check = `\n\n${check}`;
      }
      io?.done(r.code);
      return text(`${r.out || 'ok'}${check}`);
    },
  );
}

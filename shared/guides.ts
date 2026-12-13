// The PC guides: what each DMS IPC target (DMS itself and every plugin with an IpcHandler) and a few system commands
// do, so BMO calls them right. The daemon (daemon/src/guides.ts) makes them from the plugins' READMEs and docs and the
// comments in their QML sources, writes guides.json in his knowledge folder, and lists the targets in his prompt; the
// dms_ipc tool (mcp/src/tools/dms.ts) reads one target's guide, checks a call against it and tells a failed answer
// from a good one. Pure parts only here, shared by both.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { knowledgeDir } from './skills.ts';

// An argument as `dms ipc show` types it: string, int, bool or real (unknown when only the source said it)
export type Arg = { name: string; type: string };
// A function: its signature, what the doc says it does, an example call, the answers its source returns
export type IpcFn = { name: string; args: Arg[]; ret: string; doc?: string; example?: string; answers?: string[] };
export type TargetGuide = {
  target: string;
  // where it comes from: "Sands 3.2.0 (DMS plugin smartTimer)", "DMS"
  title: string;
  // one line for the prompt
  about: string;
  plugin?: string;
  fns: IpcFn[];
  // the answers that mean it did not do it, learned from the source and the doc
  fails: string[];
  // a read function that shows an action's effect (status, list, get…)
  verify?: string;
  // in `dms ipc show` when the guides were made (null: DMS was not running then)
  live: boolean | null;
  // how the functions were explained: the doc, the source's comments, a model's summary of the doc, or nothing
  from: 'doc' | 'summary' | 'none';
};
// A system command's guide: its --help, trimmed (niri msg, nmcli, wpctl, playerctl)
export type CommandGuide = { name: string; text: string };
export type Guides = {
  v: 1;
  // DMS answered `dms ipc show` when they were made
  dms: boolean;
  targets: Record<string, TargetGuide>;
  commands: Record<string, CommandGuide>;
  // each source's fingerprint and what came of it, so an unchanged plugin is not read again
  sources: Record<string, { fp: string; targets: TargetGuide[]; commands?: CommandGuide[] }>;
};

export const guidesFile = (): string => join(knowledgeDir(), 'guides.json');

// `dms ipc show`: "target x" then "  function f(a: int): string" lines (signals skipped)
export function parseIpcShow(text: string): Record<string, IpcFn[]> {
  const out: Record<string, IpcFn[]> = {};
  let cur = '';
  for (const line of text.split('\n')) {
    const t = line.match(/^target (\S+)/);
    if (t) {
      cur = t[1];
      out[cur] = [];
    }
    const f = line.match(/^\s+function (\w+)\(([^)]*)\)(?::\s*(\w+))?/);
    if (f && cur) out[cur].push({ name: f[1], args: argsOf(f[2]), ret: f[3] ?? 'void' });
  }
  return out;
}

export const argsOf = (s: string): Arg[] =>
  s
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean)
    .map((a) => {
      const [name, type] = a.split(':').map((x) => x.trim());
      return { name, type: type || 'unknown' };
    });

// The guides as last written, null when there are none yet (read at each call: a refresh holds at once)
export function readGuides(file = guidesFile()): Guides | null {
  try {
    const g = JSON.parse(readFileSync(file, 'utf8'));
    return g?.v === 1 && g.targets ? g : null;
  } catch {
    return null;
  }
}

// A guide's size in the tool's answer, in characters (about 750 tokens)
export const GUIDE_MAX = 3000;

// A function that only reads (its answer is the state, never a failure by its words)
export const isRead = (name: string): boolean =>
  /^(get|is|has|list|count|query)([A-Z_]|$)|Status$|^(status|current|today|hidden|info|state|version)$/.test(name);

// A target DMS shows but no source explains: its functions by name, checked by its status, else its first read
export const bareGuide = (target: string, fns: IpcFn[], title: string): TargetGuide => {
  const v = fns.find((f) => f.name === 'status' && !f.args.length) ?? fns.find((f) => isRead(f.name) && !f.args.length);
  return { target, title, about: '', fns, fails: [], live: true, from: 'none', ...(v ? { verify: v.name } : {}) };
};

export const signature = (f: IpcFn): string => `${f.name}(${f.args.map((a) => `${a.name}: ${a.type}`).join(', ')})`;

// The guide the tool hands the model: the functions with what they do and an example, the failure answers, how to
// check. Cut to GUIDE_MAX.
export function guideText(g: TargetGuide): string {
  const lines = [
    `# ${g.target}: ${g.title}`,
    g.about,
    g.live === false ? 'Not running now: the plugin is off or DMS restarted without it.' : '',
    g.from === 'none'
      ? 'No doc: the functions by name only. Read the state first (a get, list or status), then check what you did.'
      : '',
    g.from === 'summary' ? 'From a summary of its doc (no IPC section): check what you did.' : '',
    `Call with dms_ipc: target "${g.target}", the function, its arguments in order (a text with spaces is one argument).`,
    ...g.fns.map((f) => {
      const doc = f.doc ? ` — ${f.doc}` : '';
      const ex = f.example ? ` e.g. ${f.example}` : '';
      const ans =
        !f.doc && f.answers?.length
          ? ` → ${f.answers
              .slice(0, 3)
              .map((a) => `"${a}"`)
              .join(' | ')}`
          : '';
      return `- ${signature(f)}${doc}${ex}${ans}`;
    }),
    g.fails.length ? `Answers that mean it failed: ${g.fails.map((f) => `"${f}"`).join(', ')}.` : '',
    g.verify ? `To check an action: ${g.verify}.` : '',
  ].filter(Boolean);
  const text = lines.join('\n');
  return text.length > GUIDE_MAX ? `${text.slice(0, GUIDE_MAX - 8)}\n[… cut]` : text;
}

// The arguments as `dms ipc call` takes them, or what is wrong with the call and the right way
export function checkCall(
  g: TargetGuide,
  fnName: string,
  args: unknown[],
): { argv: string[]; error?: undefined } | { error: string; argv?: undefined } {
  const f = g.fns.find((x) => x.name === fnName);
  const syntax = (x: IpcFn) => `${signature(x)}${x.example ? ` (e.g. ${x.example})` : ''}`;
  if (!f) {
    const near = g.fns.filter((x) => x.name.toLowerCase().includes(fnName.toLowerCase().slice(0, 3)));
    return {
      error: `${g.target} has no function ${fnName}. Its functions: ${(near.length ? near : g.fns).map(syntax).join('; ')}`,
    };
  }
  if (args.length !== f.args.length)
    return {
      error: `${g.target}.${f.name} takes ${f.args.length} argument${f.args.length === 1 ? '' : 's'}, not ${args.length}: ${syntax(f)}. Quickshell has no optional arguments: give every one.`,
    };
  const argv: string[] = [];
  for (const [i, a] of f.args.entries()) {
    const v = args[i];
    const s = typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : null;
    const bad =
      s === null ||
      (a.type === 'int' && !/^-?\d+$/.test(s.trim())) ||
      (a.type === 'real' && !/^-?\d+(\.\d+)?$/.test(s.trim())) ||
      (a.type === 'bool' && !/^(true|false)$/.test(s.trim()));
    if (bad)
      return {
        error: `${a.name} must be ${a.type === 'int' ? 'a whole number' : a.type === 'real' ? 'a number' : a.type === 'bool' ? 'true or false' : 'a text'}: ${syntax(f)}`,
      };
    argv.push(a.type === 'string' || a.type === 'unknown' ? s : s.trim());
  }
  return { argv };
}

// Answers of `dms ipc call` that mean nothing was done, whatever the target: quickshell's own (it exits 0 on them)
// and DMS's when it is down
const IPC_ERRORS =
  /^(Target not found|Function not found|Unable to parse argument|.*arguments? provided|DMS is not running|No running instances)/i;
// Words that say an action did not happen; a read function's answer is never judged by them
const FAIL_WORDS =
  /^(no|not|nothing|none|cannot|can't|could not|couldn't|unable|failed|error|invalid|unknown|missing|aucun|aucune|pas|rien|impossible|erreur)\b|^échec|\b(not found|not started|not changed|not available|not supported|unavailable|no such|failed|error:|is required|must be|nothing to|introuvable|pas démarré|pas changé|rien à)/i;

// Why the answer of a call means it failed, '' when it did what it says. fn: the function called (a read is judged
// by its exit only); code: the exit code
export function failureOf(g: TargetGuide | null, fn: string, out: string, code: number, ret = 'string'): string {
  const text = out.trim();
  const first = text.split('\n')[0];
  if (/DMS is not running|No running instances/i.test(text)) return 'DMS is not running';
  if (IPC_ERRORS.test(first)) return first.replace(/\.$/, '');
  if (code !== 0) return `exit ${code}${first ? `: ${first}` : ''}`;
  if (isRead(fn)) return '';
  if (!text) return ret === 'void' ? '' : 'it answered nothing';
  // a failure answer of its own source ("No timer"; a template's … stands for anything)
  const low = first.toLowerCase();
  if (
    g?.fails.some((f) => {
      const head = f.split('…')[0].trim().toLowerCase();
      return head.length > 2 && low.startsWith(head);
    })
  )
    return first;
  try {
    const j = JSON.parse(text);
    if (
      j &&
      typeof j === 'object' &&
      (j.ok === false || j.success === false || 'error' in j || ('reason' in j && Object.values(j).includes(false)))
    )
      return String(j.error ?? j.reason ?? 'it answered false');
  } catch {}
  // DMS's own codes say it with underscores (PLUGIN_ENABLE_FAILED)
  return FAIL_WORDS.test(first.replace(/_/g, ' ')) ? first : '';
}

// A timer plugin's target (Sands' smartTimer): its start takes a text, and its words say timer
export function isTimer(t: TargetGuide): boolean {
  const text = `${t.target} ${t.title} ${t.about} ${t.fns.map((f) => f.doc ?? '').join(' ')}`;
  return (
    /timer|minuteur|countdown|hourglass/i.test(text) &&
    t.fns.some((f) => f.name === 'start' && f.args.length === 1 && f.args[0].type === 'string')
  );
}

// A timer plugin's calls that run without a card: a timer is harmless. clear, which empties every timer at once, and
// the others (diagnostics) still ask
export const TIMER_FREE = [
  'start',
  'stop',
  'add',
  'toggle',
  'pause',
  'resume',
  'undo',
  'snooze',
  'status',
  'list',
  'panel',
];
// Whether a timer plugin's call runs without a card (dms_ipc or a plain dms call in run_shell): unless Settings ›
// Approvals asks for everything
export const timerFree = (g: TargetGuide | null | undefined, fn: string, level: string): boolean =>
  !!g && level !== 'ask' && isTimer(g) && TIMER_FREE.includes(fn);

// No timer plugin: a reminder from systemd and a notification, and Sands offered
export const TIMER_FALLBACK =
  "- No timer plugin: for a timer, run_shell systemd-run --user --on-active=<seconds>s --unit=bmo-timer-<n> notify-send -u critical -a BMO '<label>' '<duration> done' (systemctl --user list-timers 'bmo-timer-*' lists them, systemctl --user stop bmo-timer-<n>.timer cancels one); offer Sands for a visible hourglass: dms_ipc plugins install smartTimer (a card asks).";

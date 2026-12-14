// The terminal and files. What runs at once and what waits for the user's yes is the gate's call (safety/gate.ts:
// the trust level of Settings › Approvals, read-only programs, the always-allowed kinds, private places); either
// way the command shows in the chat as a row with its output, and what goes back to the model is masked.
import { mkdir, open, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { failureOf, readGuides, timerFree } from '../../../shared/guides.ts';
import { loadTrust } from '../../../shared/trust.ts';
import { gate } from '../island.ts';
import { ok, refusal, stream, text } from '../run.ts';
import { decideRead, decideShell, decideWrite } from '../safety/gate.ts';

const HOME = homedir();
const expand = (p: string) => resolve(p.replace(/^~(?=\/|$)/, HOME));

// A file's first 64 KB, more than the model is given: a huge log or /dev/zero is never read whole
async function head(p: string): Promise<string> {
  const f = await open(p);
  try {
    const { buffer, bytesRead } = await f.read({ buffer: Buffer.alloc(64 << 10) });
    return buffer.toString('utf8', 0, bytesRead);
  } finally {
    await f.close();
  }
}

export function registerShell(s: McpServer): void {
  s.registerTool(
    'run_shell',
    {
      description:
        'Run a bash command on the PC. Simple read-only commands (date, ls, df, journalctl, git status, systemctl status…, alone or in plain pipes) run at once; anything that can change something waits for the user, who sees the exact command and why. Either way they see it and its output live. ' +
        'Prefer system_info for the PC state. For root, set admin: the system asks the password in its own dialog, you never see it; do not write sudo. 10 min limit. Secrets in the output come back masked.',
      inputSchema: {
        command: z.string(),
        why: z.string().describe('One short sentence for the user: what this command does and why.'),
        admin: z.boolean().optional().describe('Run as root (pkexec): the user types the password in a system dialog.'),
        cwd: z.string().optional(),
      },
      annotations: { destructiveHint: true },
    },
    async ({ command, why, admin, cwd }) => {
      // a sudo written anyway becomes admin: sudo has no terminal to ask the password in
      const su = command.match(/^\s*sudo\s+((?:-\S+\s+)*)([\s\S]*)$/);
      if (su) {
        admin = true;
        command = su[2];
      }
      const dir = cwd ? expand(cwd) : HOME;
      const trust = loadTrust();
      const d = decideShell(command, { admin, cwd: dir, home: HOME, trust });
      // a plain DMS call is judged like dms_ipc's: "No timer" exits 0 yet did nothing, and a timer's goes without a card
      const ipc = admin ? null : command.match(/^\s*dms\s+ipc\s+call\s+(\S+)\s+(\w+)[^|;&<>`$\n]*$/);
      const guide = ipc ? (readGuides()?.targets[ipc[1]] ?? null) : null;
      const auto = d.auto || (!!ipc && timerFree(guide, ipc[2], trust.level));
      const title = admin
        ? 'Bmo wants to run a command as admin'
        : auto
          ? 'Bmo ran a command'
          : 'Bmo wants to run a command';
      // the card says the gate's reason too (it has more than one line, it touches .ssh…)
      const shownWhy = auto ? why : `${why} (${d.why})`;
      const { yes, io } = await gate(
        { title, detail: command, why: shownWhy, admin, kind: 'shell', rule: d.rule },
        auto,
      );
      if (!yes) return refusal(yes);
      const held = ipc && io ? { ...io, done: () => {} } : io;
      // pkexec runs bash as root in the same folder: the command goes as an argument, never pasted into a string
      const r = admin
        ? await stream('pkexec', ['bash', '-c', 'cd "$1" && eval "$2"', 'bmo', dir, command], HOME, io)
        : await stream('bash', ['-c', command], dir, held);
      if (!ipc) return ok(r);
      const failed = failureOf(guide, ipc[2], r.out, r.code);
      io?.done(r.code, failed);
      return failed
        ? text(
            `FAILED: ${failed}. Nothing was done. Use dms_ipc with target ${ipc[1]} alone for its guide, then retry once.`,
            true,
          )
        : ok(r);
    },
  );

  s.registerTool(
    'read_file',
    {
      description:
        'Read a text file. Ordinary files are read at once; private ones (keys, keyrings, browser profiles, .env…) wait for the user. Secrets come back masked.',
      inputSchema: { path: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ path }) => {
      const p = expand(path);
      const d = decideRead(p, { home: HOME, trust: loadTrust() });
      const { yes, io } = await gate(
        { title: d.auto ? 'Bmo read a file' : 'Bmo wants to read a file', detail: p, kind: 'read' },
        d.auto,
      );
      if (!yes) return refusal(yes);
      return head(p).then(
        (t) => {
          io?.done(0);
          return text(t);
        },
        (e) => {
          io?.done(1);
          return text(String(e.message), true);
        },
      );
    },
  );

  s.registerTool(
    'write_file',
    {
      description: 'Create or overwrite a text file. The user must approve it first.',
      inputSchema: { path: z.string(), content: z.string() },
      annotations: { destructiveHint: true },
    },
    async ({ path, content }) => {
      const p = expand(path);
      const d = decideWrite(p, { home: HOME, trust: loadTrust() });
      const { yes, io } = await gate(
        {
          title: d.auto ? 'Bmo wrote a file' : 'Bmo wants to write a file',
          detail: p + '\n' + content.length + ' characters',
          kind: 'write',
        },
        d.auto,
      );
      if (!yes) return refusal(yes);
      return mkdir(dirname(p), { recursive: true })
        .then(() => writeFile(p, content))
        .then(
          () => {
            io?.done(0);
            return text('written ' + p);
          },
          (e) => {
            io?.done(1);
            return text(String(e.message), true);
          },
        );
    },
  );
}

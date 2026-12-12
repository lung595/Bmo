// The terminal and files: each call waits for the user's yes, and a command's output streams to the Island.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { confirm, type Island, openIsland } from '../island.ts';
import { ok, refused, stream, text } from '../run.ts';

const HOME = homedir();
const expand = (p: string) => resolve(p.replace(/^~(?=\/|$)/, HOME));

export function registerShell(s: McpServer): void {
  s.registerTool(
    'run_shell',
    {
      description:
        'Run a bash command on the PC. The user sees the exact command and why, approves it, and watches its output live (they can stop it). ' +
        'For root, set admin: the system asks the password in its own dialog, you never see it; do not write sudo. 10 min limit.',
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
      const title = admin ? 'Bmo wants to run a command as admin' : 'Bmo wants to run a command';
      const dir = cwd ? expand(cwd) : HOME;
      let io: Island | null = null;
      if (process.env.BMO_CONFIRM) {
        if (!(await confirm(title, command))) return refused;
      } else {
        io = await openIsland({ title, detail: command, why, admin, kind: 'shell' });
        if (io) {
          if (!(await io.ask())) {
            io.close();
            return refused;
          }
        } else if (!(await confirm(title, command))) return refused;
      }
      // pkexec runs bash as root in the same folder: the command goes as an argument, never pasted into a string
      const r = admin
        ? await stream('pkexec', ['bash', '-c', 'cd "$1" && eval "$2"', 'bmo', dir, command], HOME, io)
        : await stream('bash', ['-c', command], dir, io);
      return ok(r);
    },
  );

  s.registerTool(
    'read_file',
    {
      description: 'Read a text file. The user must approve it first.',
      inputSchema: { path: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ path }) => {
      const p = expand(path);
      if (!(await confirm('Bmo wants to read a file', p, 'read'))) return refused;
      return readFile(p, 'utf8').then(
        (t) => text(t),
        (e) => text(String(e.message), true),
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
      if (!(await confirm('Bmo wants to write a file', p + '\n' + content.length + ' characters', 'write')))
        return refused;
      return mkdir(dirname(p), { recursive: true })
        .then(() => writeFile(p, content))
        .then(
          () => text('written ' + p),
          (e) => text(String(e.message), true),
        );
    },
  );
}

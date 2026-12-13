// Running a command for a tool, and turning what it gave into the tool's answer (secrets masked).
import { execFile, spawn } from 'node:child_process';
import { type Island, tell } from './island.ts';
import { maskSecrets } from './safety/mask.ts';

// characters of command output handed back to the model
const OUT_MAX = 20000;

export type Run = { code: number; out: string };

export function run(
  cmd: string,
  args: string[],
  opts: { timeout?: number; cwd?: string; input?: string } = {},
): Promise<Run> {
  return new Promise((done) => {
    const child = execFile(
      cmd,
      args,
      { timeout: opts.timeout ?? 15000, cwd: opts.cwd, maxBuffer: 8 << 20 },
      (err, stdout, stderr) => {
        // a command this PC does not have: the chat may offer the package it comes in
        if ((err as NodeJS.ErrnoException | null)?.code === 'ENOENT' && !cmd.includes('/'))
          tell({ type: 'missing', program: cmd }).catch(() => {});
        const out = (stdout + (stderr ? (stdout ? '\n' : '') + stderr : '')).trim();
        done({
          code: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
          out: out || (err && !stdout && !stderr ? String(err.message) : out),
        });
      },
    );
    if (opts.input !== undefined) child.stdin?.end(opts.input);
  });
}

// Runs a command, handing each piece of its output to the Island as it comes; Stop or the time limit ends it
export function stream(cmd: string, args: string[], cwd: string, io: Island | null, ms = 600000): Promise<Run> {
  return new Promise((done) => {
    const p = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const take = (b: Buffer) => {
      const t = b.toString();
      out = (out + t).slice(-2 * OUT_MAX);
      io?.out(t);
    };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    const t = setTimeout(() => p.kill('SIGTERM'), ms);
    io?.onStop(() => p.kill('SIGTERM'));
    p.on('error', (e: NodeJS.ErrnoException) => {
      out += String(e.message);
      if (e.code === 'ENOENT' && !cmd.includes('/')) tell({ type: 'missing', program: cmd }).catch(() => {});
    });
    p.on('close', (code) => {
      clearTimeout(t);
      io?.done(code ?? 1);
      done({ code: code ?? 1, out: out.trim() });
    });
  });
}

// What goes back to the model, its secrets masked
export const text = (raw: string, isError = false) => {
  const s = maskSecrets(raw);
  return {
    content: [{ type: 'text' as const, text: s.length > OUT_MAX ? s.slice(0, OUT_MAX) + '\n[… cut]' : s }],
    isError,
  };
};
export const ok = (r: Run) => text(r.out || (r.code === 0 ? 'ok' : 'failed'), r.code !== 0);
export const refused = text('Denied by the user.', true);

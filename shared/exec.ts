// A command run without a shell: its exit code (1 when it was killed, timed out or is missing), its output and
// error, and node's error when there was one. Never rejects: each caller says what a failure means.
import { type ExecFileOptions, execFile } from 'node:child_process';

export type Ran = { code: number; out: string; err: string; error: NodeJS.ErrnoException | null };

export const exec = (cmd: string, args: string[], opts: ExecFileOptions = {}): Promise<Ran> =>
  new Promise((done) =>
    execFile(cmd, args, { encoding: 'utf8', ...opts }, (e, out, err) =>
      done({
        code: e ? (typeof e.code === 'number' ? e.code : 1) : 0,
        out: String(out),
        err: String(err),
        error: e as NodeJS.ErrnoException | null,
      }),
    ),
  );

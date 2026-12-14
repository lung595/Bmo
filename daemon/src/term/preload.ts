// His frames drawn ahead: when the daemon starts and the frames of the face as it is now are missing (a first
// install, an update that changed his drawing), it starts `bmo --frames` in the background at the lowest CPU and
// disk priority, once, so the first `bmo` after it draws him at once. BMO_FRAMES=off (the tests) skips it.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { canDraw, framesReady } from './frames.ts';

const MAIN = join(import.meta.dirname, 'main.ts');

// The command it runs, or null when there is nothing to do
export function preloadCommand(env = process.env, ready = framesReady, drawable = canDraw): string[] | null {
  if (env.BMO_FRAMES === 'off' || ready() || !drawable()) return null;
  const io = existsSync('/usr/bin/ionice') ? ['/usr/bin/ionice', '-c', '3'] : [];
  return ['nice', '-n', '19', ...io, process.execPath, MAIN, '--frames'];
}

export function preloadFrames(): void {
  const cmd = preloadCommand();
  if (!cmd) return;
  const p = spawn(cmd[0], cmd.slice(1), { detached: true, stdio: 'ignore' });
  p.on('error', () => {});
  p.unref();
}

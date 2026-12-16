// The Island live, in the running DMS: `node scripts/perf/island.ts open [n]` times n openings to the face's first
// frame; `node scripts/perf/island.ts cold [n]` stops the daemon, opens the Island and times until the daemon's
// socket answers (the chat starts it). Prints the times in ms; the history is put back after.
import { execFileSync } from 'node:child_process';
import { connect } from 'node:net';
import { join } from 'node:path';
import { sleep } from './common.ts';
import { ipc, keepHistory } from './shell-cpu.ts';

const SOCK = join(process.env.XDG_RUNTIME_DIR ?? '/tmp', 'heybmo.sock');
const can = () =>
  new Promise<boolean>((r) => {
    const s = connect(SOCK, () => {
      s.end();
      r(true);
    }).on('error', () => r(false));
  });

const mode = process.argv[2] ?? 'open';
const n = Number(process.argv[3] ?? (mode === 'cold' ? 5 : 16));
const restore = keepHistory();
const out: number[] = [];
try {
  for (let i = 0; i < n; i++) {
    ipc('hide');
    await sleep(1000);
    if (mode === 'cold') {
      try {
        execFileSync('pkill', ['-x', 'bmo']);
      } catch {}
      while (await can()) await sleep(50);
    }
    await sleep(500);
    const t0 = performance.now();
    ipc('toggle');
    if (mode === 'cold') while (!(await can())) await sleep(5);
    else while (!/^\d/.test(ipc('paintMs'))) await sleep(10);
    out.push(Math.round(performance.now() - t0));
    if (mode === 'cold') await sleep(3000);
  }
} finally {
  ipc('hide');
  restore();
}
console.log(JSON.stringify(out));

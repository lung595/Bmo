// The reply's pieces as a chat receives them: a question to the brain in use, through the socket of a silent daemon
// of this checkout; how many delta messages came, over how long, and how many closer than 33 ms to the last (C1).
// `node scripts/perf/deltas.ts [label]` writes docs/perf/data/deltas-<label>.json; puts the history back after.
import { spawn } from 'node:child_process';
import { connect } from 'node:net';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { sleep, writeData } from './common.ts';
import { keepHistory } from './shell-cpu.ts';

const ROOT = join(import.meta.dirname, '../..');
const SOCK = join(process.env.XDG_RUNTIME_DIR ?? '/tmp', 'heybmo.sock');

export async function deltas(question: string) {
  const s = connect(SOCK);
  await new Promise((r) => s.on('connect', r));
  const times: number[] = [];
  let chars = 0;
  const t0 = performance.now();
  await new Promise<void>((done) => {
    createInterface({ input: s }).on('line', (l) => {
      const ev = JSON.parse(l);
      if (ev.type === 'delta') {
        times.push(performance.now() - t0);
        chars += ev.text.length;
      } else if (ev.type === 'done') done();
    });
    s.write(JSON.stringify({ type: 'say', text: question, big: true }) + '\n');
  });
  s.end();
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  return {
    deltas: times.length,
    chars,
    spanMs: Math.round((times.at(-1) ?? 0) - (times[0] ?? 0)),
    under33: gaps.filter((g) => g < 33).length,
  };
}

if (import.meta.main) {
  const label = process.argv[2] ?? 'now';
  const restore = keepHistory();
  try {
    try {
      process.kill(
        Number((await import('node:child_process')).execFileSync('pgrep', ['-x', 'bmo'], { encoding: 'utf8' }).trim()),
      );
    } catch {}
    await sleep(500);
    const d = spawn('node', [join(ROOT, 'daemon/src/main.ts'), '--serve'], {
      env: { ...process.env, BMO_VOICE_VOLUME: '0', BMO_FRAMES: 'off' },
      stdio: 'ignore',
    });
    await sleep(3000);
    const out = await deltas('Raconte-moi une histoire de BMO en 200 mots, sans liste.');
    d.kill();
    console.log(JSON.stringify(out));
    await writeData('deltas-' + label, out);
  } finally {
    restore();
  }
}

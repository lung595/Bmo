// Face benchmark: draws each pose (rest, talk, dance, backflip, swap; Smooth and Spider-Verse) 90 times
// headless at scales 1 and 2 (FaceBench.qml) and writes the JS time per frame (paintMs) and the whole picture's
// time to docs/perf/data/face-bench-<label>.json. `node scripts/perf/face-bench.ts [label]`.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { qmlBinary, stats, writeData } from './common.ts';

const here = import.meta.dirname;
const FACE = join(here, '../../qml/face/Face.qml');

export function bench(scale: number): Record<string, { js: ReturnType<typeof stats>; full: ReturnType<typeof stats> }> {
  const run = spawnSync(qmlBinary(), [join(here, 'FaceBench.qml'), '--', pathToFileURL(FACE).href], {
    env: {
      ...process.env,
      QT_QPA_PLATFORM: 'offscreen',
      QT_SCALE_FACTOR: String(scale),
      QML_XHR_ALLOW_FILE_READ: '1',
      QT_FORCE_STDERR_LOGGING: '1',
    },
    encoding: 'utf8',
    timeout: 600000,
  });
  const out: Record<string, { js: ReturnType<typeof stats>; full: ReturnType<typeof stats> }> = {};
  for (const line of (run.stdout + run.stderr).split('\n')) {
    const at = line.indexOf('BENCH ');
    if (at < 0) continue;
    const r = JSON.parse(line.slice(at + 6));
    out[r.name] = { js: stats(r.js), full: stats(r.full) };
  }
  if (!Object.keys(out).length) throw new Error('face bench drew nothing:\n' + run.stderr.slice(-3000));
  return out;
}

if (import.meta.main) {
  const label = process.argv[2] ?? 'now';
  const data = { scale1: bench(1), scale2: bench(2) };
  console.log(JSON.stringify(data, null, 1));
  await writeData('face-bench-' + label, data);
}

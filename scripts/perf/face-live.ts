// The face on its own clock (FaceLive.qml, offscreen, as the Island runs it) for 20 s per state: the CPU its process
// takes and the frames it paints. Measures what changes how often he is stepped and drawn (V1, V5, V6) without DMS.
// `node scripts/perf/face-live.ts [label] [seconds] [--base <git ref>]` writes docs/perf/data/face-live-<label>.json.
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { qmlBinary, sampleProc, sleep, writeData } from './common.ts';
import { baseFace } from './face-bench.ts';

const here = import.meta.dirname;
const FACE = join(here, '../../qml/face/Face.qml');
const MODES = (process.env.FACE_MODES ?? 'rest,sv-rest,talk,dance,unseen').split(',');
const CPUS = process.env.BENCH_CPUS ?? '2,3';

// CPU % of one core over `secs`, after a second to settle; the Qt env of the render tests
export async function liveCpu(face: string, mode: string, secs: number, env: Record<string, string> = {}) {
  const p = spawn(
    'taskset',
    ['-c', CPUS, qmlBinary(), join(here, 'FaceLive.qml'), '--', pathToFileURL(face).href, mode],
    {
      env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', QML_XHR_ALLOW_FILE_READ: '1', ...env },
      stdio: 'ignore',
    },
  );
  await sleep(2500);
  const a = await sampleProc(p.pid ?? 0);
  const t0 = Date.now();
  await sleep(secs * 1000);
  const b = await sampleProc(p.pid ?? 0);
  const dt = (Date.now() - t0) / 1000;
  p.kill();
  if (!a || !b) throw new Error('the face stopped');
  return Math.round(((b.ticks - a.ticks) / 100 / dt) * 1000) / 10;
}

if (import.meta.main) {
  const label = process.argv[2] ?? 'now';
  const secs = Number(process.argv[3] ?? 20);
  const at = process.argv.indexOf('--base');
  const base = at > 0 ? baseFace(process.argv[at + 1]) : null;
  const mine: Record<string, number> = {};
  const theirs: Record<string, number> = {};
  for (const m of MODES) {
    mine[m] = await liveCpu(FACE, m, secs);
    if (base) theirs[m] = await liveCpu(base, m, secs);
  }
  console.log(JSON.stringify({ mine, theirs }));
  await writeData('face-live-' + label, {
    cpus: CPUS,
    secs,
    cpuPct: mine,
    ...(base ? { base: process.argv[at + 1], baseCpuPct: theirs } : {}),
  });
}

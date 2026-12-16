// Face benchmark: draws each pose (rest, talk, dance, backflip, swap; Smooth and Spider-Verse) 90 times
// headless at scales 1 and 2 (FaceBench.qml) and writes the JS time per frame (paintMs) and the whole picture's
// time to docs/perf/data/face-bench-<label>.json. `node scripts/perf/face-bench.ts [label] [passes] [--base <git ref>]`.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { qmlBinary, stats, writeData } from './common.ts';

const here = import.meta.dirname;
const FACE = join(here, '../../qml/face/Face.qml');

// pinned to two performance cores (BENCH_CPUS): on this hybrid processor an efficient core draws two to three
// times slower, and where the scheduler puts Qt's threads would swamp what is measured
const CPUS = process.env.BENCH_CPUS ?? '2,3';

export function bench(
  scale: number,
  face = FACE,
): Record<string, { js: ReturnType<typeof stats>; full: ReturnType<typeof stats> }> {
  const run = spawnSync(
    'taskset',
    ['-c', CPUS, qmlBinary(), join(here, 'FaceBench.qml'), '--', pathToFileURL(face).href],
    {
      env: {
        ...process.env,
        QT_QPA_PLATFORM: 'offscreen',
        QT_SCALE_FACTOR: String(scale),
        QML_XHR_ALLOW_FILE_READ: '1',
        QT_FORCE_STDERR_LOGGING: '1',
      },
      encoding: 'utf8',
      timeout: 600000,
    },
  );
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

// --base <git ref>: that commit's qml/face too, in a temp folder, its passes taking turns with this one's
// (written as <label>-base), so both see the machine in the same state
export function baseFace(ref: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'bmo-face-'));
  execFileSync('sh', ['-c', 'git archive ' + ref + ' qml | tar -x -C ' + dir], { cwd: join(here, '../..') });
  return join(dir, 'qml/face/Face.qml');
}

if (import.meta.main) {
  const label = process.argv[2] ?? 'now';
  const passes = Number(process.argv[3] ?? 5);
  const at = process.argv.indexOf('--base');
  const base = at > 0 ? baseFace(process.argv[at + 1]) : null;
  const mine: ReturnType<typeof bench>[][] = [[], []];
  const theirs: ReturnType<typeof bench>[][] = [[], []];
  for (let i = 0; i < passes; i++)
    for (const [s, scale] of [1, 2].entries()) {
      mine[s].push(bench(scale));
      if (base) theirs[s].push(bench(scale, base));
    }
  const fold = (runs: ReturnType<typeof bench>[]) => {
    const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    const out: Record<string, { js: { mean: number; p95: number }; full: { mean: number; p95: number } }> = {};
    for (const k of Object.keys(runs[0]))
      out[k] = {
        js: { mean: mid(runs.map((r) => r[k].js.mean)), p95: mid(runs.map((r) => r[k].js.p95)) },
        full: { mean: mid(runs.map((r) => r[k].full.mean)), p95: mid(runs.map((r) => r[k].full.p95)) },
      };
    return out;
  };
  await writeData('face-bench-' + label, { passes, cpus: CPUS, scale1: fold(mine[0]), scale2: fold(mine[1]) });
  if (base) {
    await writeData('face-bench-' + label + '-base', {
      passes,
      cpus: CPUS,
      base: process.argv[at + 1],
      scale1: fold(theirs[0]),
      scale2: fold(theirs[1]),
    });
    rmSync(join(base, '../../..'), { recursive: true, force: true });
  }
}

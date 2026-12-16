// `bmo --frames`: draws all of BMO's terminal frames into an empty cache (XDG_CACHE_HOME in a temp folder, so the
// real cache is left alone) and times it, with the cache's size. `node scripts/perf/frames.ts [label] [runs]` writes
// docs/perf/data/frames-<label>.json.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stats, writeData } from './common.ts';

const ROOT = join(import.meta.dirname, '../..');

export function framesOnce(): { ms: number; mb: number } {
  const cache = mkdtempSync(join(tmpdir(), 'bmo-frames-'));
  try {
    const t0 = performance.now();
    const r = spawnSync('node', [join(ROOT, 'daemon/src/term/main.ts'), '--frames'], {
      env: { ...process.env, XDG_CACHE_HOME: cache },
      encoding: 'utf8',
      timeout: 1200000,
    });
    const ms = performance.now() - t0;
    if (r.status !== 0) throw new Error('bmo --frames failed: ' + (r.stderr || r.stdout).slice(-1500));
    const kb = Number(execFileSync('du', ['-sk', join(cache, 'heybmo/term')], { encoding: 'utf8' }).split('\t')[0]);
    return { ms: Math.round(ms), mb: Math.round(kb / 1024) };
  } finally {
    rmSync(cache, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const label = process.argv[2] ?? 'now';
  const runs = Number(process.argv[3] ?? 2);
  const all = [];
  for (let i = 0; i < runs; i++) all.push(framesOnce());
  const out = { ms: stats(all.map((r) => r.ms)), mb: all[0].mb, runs: all };
  console.log(JSON.stringify(out));
  await writeData('frames-' + label, out);
}

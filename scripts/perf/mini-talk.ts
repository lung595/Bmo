// How often BMO's bar face repaints while he says a 6 s sentence (MiniTalk.qml, offscreen), per style; V8 draws
// it again only when the mouth's shape changes. `node scripts/perf/mini-talk.ts [label] [--base <git ref>]` writes
// docs/perf/data/mini-talk-<label>.json.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { qmlBinary, writeData } from './common.ts';
import { baseFace } from './face-bench.ts';

const here = import.meta.dirname;
const MINI = join(here, '../../qml/mini/MiniFace.qml');

export function paints(mini: string, style: string): number {
  const r = spawnSync(qmlBinary(), [join(here, 'MiniTalk.qml'), '--', pathToFileURL(mini).href, style], {
    env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', QT_FORCE_STDERR_LOGGING: '1' },
    encoding: 'utf8',
    timeout: 60000,
  });
  const m = (r.stdout + r.stderr).match(/PAINTS (\d+)/);
  if (!m) throw new Error('mini-talk: ' + r.stderr.slice(-1500));
  return Number(m[1]);
}

if (import.meta.main) {
  const label = process.argv[2] ?? 'now';
  const at = process.argv.indexOf('--base');
  const base = at > 0 ? baseFace(process.argv[at + 1]).replace('face/Face.qml', 'mini/MiniFace.qml') : null;
  const out: Record<string, unknown> = {};
  for (const s of ['smooth', 'comic', 'pixel']) {
    out[s] = paints(MINI, s);
    if (base) out['base-' + s] = paints(base, s);
  }
  console.log(JSON.stringify(out));
  await writeData('mini-talk-' + label, out);
}

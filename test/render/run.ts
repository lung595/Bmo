// Render tests: draws the face headless (Qt's offscreen platform) at fixed clock times and compares each
// frame with its reference in ref/. `node test/render/run.ts` compares; `--update` writes the references.
// A frame passes when under 0.5 % of its pixels differ by more than a few levels (antialiasing noise).
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { decodePng, diffShare } from './png.ts';

const here = import.meta.dirname;
const FACE = join(here, '../../qml/face/Face.qml');
const MINI = join(here, '../../qml/mini/MiniFace.qml');
const REF = join(here, 'ref');
const OUT = join(here, 'out');
const MAX_SHARE = 0.005;

function qmlBinary(): string {
  if (process.env.QML_BIN) return process.env.QML_BIN;
  for (const p of ['/usr/lib64/qt6/bin/qml', '/usr/lib/qt6/bin/qml', '/usr/bin/qml6', '/usr/bin/qml'])
    if (existsSync(p)) return p;
  throw new Error('Qt 6 `qml` not found; set QML_BIN');
}

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
// the chat's face, then BMO's bar face
for (const [harness, face] of [
  ['Harness.qml', FACE],
  ['MiniHarness.qml', MINI],
]) {
  const run = spawnSync(qmlBinary(), [join(here, harness), '--', pathToFileURL(face).href, OUT], {
    // Qt logs to the journal when stderr is no terminal: forced here, or a QML error would never show
    env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', QML_XHR_ALLOW_FILE_READ: '1', QT_FORCE_STDERR_LOGGING: '1' },
    encoding: 'utf8',
    timeout: 120000,
  });
  if (run.status !== 0) {
    console.error(run.stderr);
    throw new Error(harness + ' failed (' + run.status + ')');
  }
  // QML errors do not fail the harness: a broken face would draw nothing, so show them
  if (/\bqml\b.*(Error|TypeError|ReferenceError)|Warning/.test(run.stderr)) console.error(run.stderr);
}

const frames = (await readdir(OUT)).filter((f) => f.endsWith('.png')).sort();
if (process.argv.includes('--update')) {
  await rm(REF, { recursive: true, force: true });
  await mkdir(REF, { recursive: true });
  for (const f of frames) await copyFile(join(OUT, f), join(REF, f));
  console.log('wrote ' + frames.length + ' references');
} else {
  const refs = (await readdir(REF)).filter((f) => f.endsWith('.png')).sort();
  let failed = 0;
  for (const f of refs) {
    if (!frames.includes(f)) {
      console.log('✗ ' + f + ': not drawn');
      failed++;
      continue;
    }
    const share = diffShare(decodePng(await readFile(join(REF, f))), decodePng(await readFile(join(OUT, f))));
    const ok = share <= MAX_SHARE;
    if (!ok) failed++;
    console.log((ok ? '✓ ' : '✗ ') + f + ' ' + (share * 100).toFixed(2) + ' % off');
  }
  console.log(refs.length - failed + '/' + refs.length + ' frames match');
  if (failed) process.exit(1);
}

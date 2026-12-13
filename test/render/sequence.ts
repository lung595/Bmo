// Review tool: draws the face at a run of times (Sequence.qml), to look at a move frame by frame or make a GIF.
// `node test/render/sequence.ts spec.json`: see Sequence.qml for the spec. Not a test: nothing is compared.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const here = import.meta.dirname;
const FACE = join(here, '../../qml/face/Face.qml');

function qmlBinary(): string {
  if (process.env.QML_BIN) return process.env.QML_BIN;
  for (const p of ['/usr/lib64/qt6/bin/qml', '/usr/lib/qt6/bin/qml', '/usr/bin/qml6', '/usr/bin/qml'])
    if (existsSync(p)) return p;
  throw new Error('Qt 6 `qml` not found; set QML_BIN');
}

const file = process.argv[2];
if (!file) throw new Error('usage: node test/render/sequence.ts spec.json');
const spec = JSON.parse(readFileSync(file, 'utf8'));
mkdirSync(spec.out, { recursive: true });
const run = spawnSync(qmlBinary(), [join(here, 'Sequence.qml'), '--', pathToFileURL(FACE).href, JSON.stringify(spec)], {
  env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', QT_FORCE_STDERR_LOGGING: '1' },
  encoding: 'utf8',
  timeout: 600000,
});
if (/Error|TypeError|ReferenceError|Warning/.test(run.stderr)) console.error(run.stderr);
if (run.status !== 0) throw new Error('the sequence failed (' + run.status + ')');
console.log('drew ' + spec.frames.length + ' frames in ' + spec.out);

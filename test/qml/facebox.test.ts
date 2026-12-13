// The chat's FaceBox, headless: a skate ride that fails ends with a line in English, the one the chat sends to
// the daemon to be said aloud. Needs Qt 6's `qml` (skipped without it, like the render tests on CI).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const here = import.meta.dirname;
const QML = [process.env.QML_BIN, '/usr/lib64/qt6/bin/qml', '/usr/lib/qt6/bin/qml', '/usr/bin/qml6'].find(
  (p) => p && existsSync(p),
);

// his lines after falling off the board (FaceBox.qml's skateLines)
const SKATE_LINES = [
  'The board cheated!',
  'It moved by itself, BMO swears.',
  'Ooh... is the board still spinning?',
  'BMO saw his whole life go by.',
  'Hehe! A pro fall!',
  'That was a new trick. Really.',
];

test('a skate bail: once up, he says an English line, and the chat has the daemon speak it', { skip: !QML }, () => {
  const run = spawnSync(
    QML!,
    [join(here, 'SaidProbe.qml'), '--', pathToFileURL(join(here, '../../qml/chat/FaceBox.qml')).href],
    {
      env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', QT_FORCE_STDERR_LOGGING: '1' },
      encoding: 'utf8',
      timeout: 40000,
    },
  );
  assert.equal(run.status, 0, run.stderr);
  const said = run.stderr.match(/SAID (.*)/)?.[1];
  assert.ok(said && SKATE_LINES.includes(said), `said: ${said}\n${run.stderr}`);
  // what the box says goes to the daemon's voice (Settings › Voice decides there)
  assert.match(
    readFileSync(join(here, '../../qml/chat/Chat.qml'), 'utf8'),
    /onSaid: text => daemon\.speakLine\(text\)/,
  );
});

test("the rizz line: written in the reply's language in the bubble, said in English", { skip: !QML }, () => {
  const run = spawnSync(
    QML!,
    [join(here, 'SaidProbe.qml'), '--', 'rizz', pathToFileURL(join(here, '../../qml/chat/FaceBox.qml')).href],
    {
      env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', QT_FORCE_STDERR_LOGGING: '1' },
      encoding: 'utf8',
      timeout: 40000,
    },
  );
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stderr.match(/SAID (.*)/)?.[1], 'Feeling needy, huh?');
});

// The chat's FaceBox, headless: a skate ride that fails ends with an Ouch as he hits the ground, then a line in
// English once he is up, the ones the chat sends to the daemon to be said aloud. Needs Qt 6's `qml` (skipped without it, like the render tests on CI).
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
// what he says as he hits the ground (FaceBox.qml's ouchLines)
const OUCH_LINES = ['Ouch!', 'Ow!', 'Oof!', 'Owie!'];

function probe(...args: string[]): string[] {
  const run = spawnSync(
    QML!,
    [join(here, 'SaidProbe.qml'), '--', ...args, pathToFileURL(join(here, '../../qml/chat/FaceBox.qml')).href],
    {
      env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', QT_FORCE_STDERR_LOGGING: '1' },
      encoding: 'utf8',
      timeout: 40000,
    },
  );
  assert.equal(run.status, 0, run.stderr);
  return [...run.stderr.matchAll(/SAID (.*)/g)].map((m) => m[1]);
}

test('a skate bail: an Ouch as he lands, an English line once up, the chat has the daemon speak them', {
  skip: !QML,
}, () => {
  const said = probe();
  assert.ok(OUCH_LINES.includes(said[0]), `said: ${said}`);
  assert.ok(SKATE_LINES.includes(said[1]), `said: ${said}`);
  // what the box says goes to the daemon's voice (Settings › Voice decides there)
  assert.match(
    readFileSync(join(here, '../../qml/chat/Chat.qml'), 'utf8'),
    /onSaid: text => daemon\.speakLine\(text\)/,
  );
});

test("the rizz line: written in the reply's language in the bubble, said in English", { skip: !QML }, () => {
  assert.deepEqual(probe('rizz'), ['Feeling needy, huh?']);
});

test('falls in a row: an Ouch each, picked at random, never the same twice running', { skip: !QML }, () => {
  const said = probe('ouch');
  assert.equal(said.length, 8);
  assert.ok(
    said.every((l) => OUCH_LINES.includes(l)),
    `said: ${said}`,
  );
  assert.ok(
    said.every((l, i) => i === 0 || l !== said[i - 1]),
    `said: ${said}`,
  );
});

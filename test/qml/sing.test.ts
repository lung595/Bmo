// BMO sings (qml/face/sing.mjs): his pose eases in and out, sways on the beat, shuts his eyes on a long note, music
// notes float up; in Spider-Verse a page at the song's big moments
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { noteAt } from '../../qml/face/lipsync.mjs';
import { moment, pose, weight } from '../../qml/face/sing.mjs';

// four beats at 120 bpm after half a second, then a note of two beats
const SONG = {
  len: 4000,
  bpm: 120,
  lead: 0.5,
  notes: [
    [500, 500],
    [1000, 500],
    [1500, 1000],
    [2500, 1200],
  ],
  panels: [[2500, 1000, 'JINGLE !', 44]],
};
const base = () =>
  ({
    turn: 0,
    roll: 0,
    bob: 0,
    pos: [0, 0, 0],
    screen: { eyes: 'open', mouth: 'smile' },
    armL: { a: 0.4 },
    armR: { a: 0.4 },
  }) as any;

test('the note sung at a time, none between', () => {
  assert.deepEqual(noteAt(SONG.notes, 1700), [1500, 1000]);
  assert.equal(noteAt(SONG.notes, 300), null);
  assert.equal(noteAt(SONG.notes, 3800), null);
});

test('the pose eases in before the sound and out after it', () => {
  assert.equal(weight(SONG, -0.5), 0);
  assert.ok(weight(SONG, -0.2) > 0 && weight(SONG, -0.2) < 1);
  assert.equal(weight(SONG, 1), 1);
  assert.equal(weight(SONG, 4.6), 0);
});

test('he sways on the beat, eyes shut once into a long note, notes rising', () => {
  const a = base();
  pose(a, SONG, 0.75);
  const b = base();
  pose(b, SONG, 1.25);
  assert.ok(Math.sign(a.turn) !== Math.sign(b.turn), 'one side, then the other');
  assert.equal(a.screen.eyes, 'open', 'a short note');
  const c = base();
  pose(c, SONG, 2.0);
  assert.equal(c.screen.eyes, 'closed', 'into the 1 s note');
  const d = base();
  pose(d, SONG, 1.55);
  assert.equal(d.screen.eyes, 'open', 'not yet');
  assert.ok(
    c.fx.some((f: any) => f.note),
    'a music note',
  );
  const off = base();
  pose(off, SONG, 6);
  assert.equal(off.turn, 0);
});

test('a page lives on the beat at its moment, nothing else', () => {
  const m = moment(SONG, 2.7);
  assert.ok(m);
  assert.equal(m.mo.word[0], 'JINGLE !');
  assert.equal(m.mo.beat.bps, 2);
  assert.ok(m.u > 0);
  assert.equal(moment(SONG, 1), null);
});

const RUNNER = [
  process.env.QMLTESTRUNNER,
  '/usr/lib64/qt6/bin/qmltestrunner',
  '/usr/lib/qt6/bin/qmltestrunner',
  '/usr/bin/qmltestrunner-qt6',
].find((p) => p && existsSync(p));

// The chat's side (tst_sing.qml): singing till the song's end or a hush, with Voice Off too
test('the chat knows he sings till the end or a hush', { skip: !RUNNER }, () => {
  const here = import.meta.dirname;
  const run = spawnSync(RUNNER!, ['-import', join(here, 'stubs'), '-input', join(here, 'tst_sing.qml')], {
    env: { ...process.env, QT_QPA_PLATFORM: 'offscreen' },
    encoding: 'utf8',
    timeout: 60000,
  });
  const out = run.stdout + run.stderr;
  assert.equal(run.status, 0, out);
  assert.match(out, /Totals: \d+ passed, 0 failed/, out);
});

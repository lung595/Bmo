// A named move done several times in a row, checked without drawing it: each one goes on from where the one
// before landed (a flip keeps turning the same way, he never snaps back to rest in between), the tracks take the
// whole run, and the cap holds.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { track } from '../../qml/face/motion.mjs';
import { ACT_MOMENTS, DIZZY_FROM, KEY_MOVES, MAX_TIMES, repeatKeys } from '../../qml/face/moves.mjs';
import { tracksOf } from '../../qml/face/poses.mjs';

const TAU = 2 * Math.PI;

test('five frontflips: one long move turning forward five times, no jump between frames', () => {
  const one = KEY_MOVES.frontflip;
  const keys = repeatKeys(one, 5);
  assert.equal(keys.length, one.length * 5);
  const T: any = tracksOf(keys, true);
  assert.equal(T.len, one.at(-1)!.t * 5 + 0.5);
  // settled after each one (he lands a little past upright and comes back): a whole number of turns
  for (let i = 1; i <= 5; i++) assert.ok(Math.abs(track(T.flip, i * 1.6) - i * TAU) < 0.01);
  assert.ok(Math.abs(track(T.flip, T.len) - 5 * TAU) < 1e-9);
  let prev = 0;
  for (let x = 0; x <= T.len; x += 1 / 120) {
    const f = track(T.flip, x);
    // a flip turns about 6.28 in 0.8 s: under 0.15 a frame at 120 fps, and only backward for the crouch
    assert.ok(Math.abs(f - prev) < 0.15 && f - prev > -0.05, `x ${x.toFixed(3)}: ${prev} -> ${f}`);
    prev = f;
  }
  // a message's keys stay capped: 24 keys, 8 s, a flip of two turns at most
  const capped: any = tracksOf(keys);
  assert.ok(capped.len <= 8.5);
  assert.ok(Math.max(...capped.flip.map((p: number[]) => p[1])) <= 12.6);
});

test('repeats: backflips turn backward, cartwheels roll, and the limits are 5 and dizzy from 3', () => {
  const back: any = tracksOf(repeatKeys(KEY_MOVES.backflip, 3), true);
  assert.ok(Math.abs(track(back.flip, back.len) + 3 * TAU) < 1e-9);
  const wheel: any = tracksOf(repeatKeys(KEY_MOVES.cartwheel, 2), true);
  assert.ok(Math.abs(track(wheel.roll, wheel.len) - 2 * TAU) < 1e-9);
  // a move that ends where it started (a bow) is only played again
  const bows = repeatKeys(KEY_MOVES.bow, 2);
  assert.deepEqual(
    bows.slice(5).map((k: any) => k.lean),
    KEY_MOVES.bow.map((k: any) => k.lean),
  );
  assert.equal(MAX_TIMES, 5);
  assert.equal(DIZZY_FROM, 3);
});

// The rizz line is a recording said with its bubble, 0.7 s into the gag (Chat.qml rizz()): in Spider-Verse its
// comic panel, from `at`, stays about a second after the recording ends, so the line is never cut off
test('rizz: the comic panel outlasts his recorded line by about a second', () => {
  const wav = readFileSync(join(import.meta.dirname, '../../assets/voice/rizz.wav'));
  const rate = wav.readUInt32LE(24) * wav.readUInt16LE(32);
  const data = wav.indexOf('data');
  const lineEnd = 0.7 + wav.readUInt32LE(data + 4) / rate;
  const mo: any = ACT_MOMENTS.rizz;
  assert.ok(mo.at < lineEnd);
  const after = mo.at + mo.hold - lineEnd;
  assert.ok(after >= 0.8 && after <= 1.3, `the panel ends ${after.toFixed(2)} s after the line`);
  // the move goes on under the hold no further than the move lasts
  assert.ok(mo.inTime <= KEY_MOVES.rizz.at(-1)!.t - mo.at);
});

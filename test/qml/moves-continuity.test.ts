// BMO's moves hold together from one frame to the next: the sweep (test/render/sweep-moves.ts) runs the face's
// own state machine through every move, fall, trick, dance, seat and scene and the ways one follows or cuts
// another, in Smooth and in Spider-Verse, and no point of him may jump on the sheet. Then blend.mjs, which
// carries him from the pose he was in, and each way a skate trick fails, with their own dice.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { delta, mix, near, shift } from '../../qml/face/blend.mjs';
import { lowest } from '../../qml/face/motion.mjs';
import { idleAt, sit } from '../../qml/face/poses.mjs';
import { finish, plan, pose, TRICKS } from '../../qml/face/skate.mjs';
import { type Frame, points, QML, scenarios, spikes, sweep } from '../render/sweep-moves.ts';

// The jumps that are left, each with the most it may be (pixels on the 320 x 360 sheet) and why it is there
const KNOWN: [RegExp, number, string][] = [
  [/-skate-cut-skate$/, 400, 'one board on the sheet (body.mjs): the one he rode goes as the next one rolls in'],
  [/^sv-groove-(long|seek)/, 200, "Spider-Verse: the dance's freeze frame cuts back onto the beat, on purpose"],
  [/-jump-cut-|^sv-groove-hey$/, 40, "the idle's wave has pops of its own (poses.mjs idleAt)"],
  [/-skate-(manual|combo-a)$/, 5, "a toe on the tilted deck: its height is read off the deck's points (board.mjs)"],
  [
    /^sv-.*-fall-(back|belly|side|head|dizzy)(-late)?$/,
    20,
    "Spider-Verse: the fall's freeze frame holds on the hit, and a fall goes faster and faster into its hit (its weight): the drawing before the hold is the fastest one, a hand thrown up most of all",
  ],
];

test('no point of him jumps in any move, fall, trick, dance, seat or scene, nor from one to the next', {
  skip: QML ? false : 'Qt 6 qml not found',
  timeout: 300000,
}, async () => {
  const list = scenarios();
  assert.ok(list.length > 600, 'the sweep lost scenarios: ' + list.length);
  const all = await sweep(list);
  const bad: string[] = [];
  for (const [name, frames] of all) {
    assert.ok(frames.length > 60, name + ': ' + frames.length + ' frames');
    const worst = spikes(frames)[0];
    if (!worst) continue;
    const known = KNOWN.find(([re]) => re.test(name));
    if (!known || worst.px > known[1])
      bad.push(`${name}: ${worst.key} jumps ${worst.px.toFixed(1)} px at ${worst.c.toFixed(2)} s (${worst.why})`);
  }
  assert.deepEqual(bad, []);
});

const onSheet = (o: any) => points(o);
const gap = (a: any, b: any) =>
  Math.max(
    ...Object.keys(onSheet(a)).map((k) =>
      Math.hypot(onSheet(a)[k][0] - onSheet(b)[k][0], onSheet(a)[k][1] - onSheet(b)[k][1]),
    ),
  );

test('blend: an angle goes to another the short way round', () => {
  assert.ok(Math.abs(near(2 * Math.PI - 0.1) + 0.1) < 1e-9);
  assert.ok(Math.abs(near(-3.1, 3.1) - (2 * Math.PI - 3.1)) < 1e-9);
  // a backflip nearly done (flip close to a whole turn) against the idle: a little left to turn, not a whole turn
  const d: any = delta({ flip: -2 * Math.PI + 0.2, pos: [0, 0.3, 0] }, { flip: 0, pos: [0, 0, 0] });
  assert.ok(Math.abs(d.n.flip - 0.2) < 1e-9);
});

test('blend: a pose carried whole is the old pose, carried by nothing the new one, never under the ground', () => {
  // the idle, its arm up in the wave; a move's pose with arms given at the wrist and a foot of its own; the seat
  const wave: any = idleAt(10.2);
  const moved: any = Object.assign(idleAt(3), {
    turn: 2.4,
    flip: -1.3,
    roll: 0.4,
    pos: [0.1, 0.35, -0.2],
    legs: 0.6,
    armL: { wr: [-0.5, 0.9, 0.1], hd: [-1, 0, 0] },
    footR: { p: [0.2, 0.1, 0.1], f: [0, 0, 1], u: [0, 1, 0] },
  });
  const seat: any = idleAt(3);
  sit(seat, 1);
  for (const [A, B] of [
    [wave, moved],
    [moved, wave],
    [moved, seat],
    [seat, wave],
  ]) {
    const d = delta(A, B);
    assert.ok(gap(shift(B, d, 1), A) < 0.5, 'whole: ' + gap(shift(B, d, 1), A));
    assert.equal(shift(B, d, 0), B);
    // never through the ground on the way
    assert.ok(lowest(shift(B, d, 0.5)) > -1e-6);
    assert.ok(gap(mix(A, B, 1), A) < 0.5);
  }
});

// a sequence of a seeded random
function seq(...v: number[]) {
  let i = 0;
  return () => v[i++ % v.length];
}

test('skate: each way a trick fails, to each side, with no jump', () => {
  for (const [name, k] of Object.entries(TRICKS as Record<string, { bails: string[] }>))
    k.bails.forEach((kind, i) => {
      for (const side of [0.25, 0.75]) {
        const P: any = plan([name], 0, seq((i + 0.5) / k.bails.length, side, 0.5));
        assert.equal(P.bail.kind, kind);
        const frames: Frame[] = [];
        for (let x = 0; x < P.len; x += 1 / 60) {
          // the face's pose at x seconds into the act, at rest turned 0.9 like the face
          const o: any = idleAt(5 + x);
          pose(o, P, x, 0.9, 5 + x);
          o.turn += 0.9;
          finish(o);
          frames.push({ c: x, o });
        }
        const s = spikes(frames)[0];
        assert.ok(!s, s && `${name} ${kind} ${side}: ${s.key} jumps ${s.px.toFixed(1)} px at ${s.c.toFixed(2)} s`);
      }
    });
});

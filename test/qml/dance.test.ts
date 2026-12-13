// The music's dance, checked without drawing it: a seed always gives the same sets, a set is 2 to 4 moves over 8
// or 16 beats and never the same twice in a row, nothing jumps from one frame to the next (between moves and
// between sets alike), a foot on the ground never slides, and the freeze frames come on their beat.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  danceP,
  finish,
  holdBetween,
  holdEnd,
  MOVE_NAMES,
  MOVES,
  mix,
  plan,
  pose,
  rng,
  SETS,
  seedOf,
} from '../../qml/face/dance.mjs';
import { idleAt } from '../../qml/face/poses.mjs';
import { holdTime } from '../../qml/face/swap-comic.mjs';

const NUM = ['view', 'tw', 'x', 'z', 'bob', 'hop', 'roll', 'lean'];

test('a seed always gives the same sets', () => {
  const a = plan(42, 0.5, 200).map((s: any) => s.id + s.moves.map((m: any) => m.name + m.m + m.view).join());
  const b = plan(42, 0.5, 200).map((s: any) => s.id + s.moves.map((m: any) => m.name + m.m + m.view).join());
  assert.deepEqual(a, b);
  const ids = (seed: number) => plan(seed, 0.5, 200).map((s: any) => s.id);
  assert.notDeepEqual(ids(42), ids(43));
  assert.equal(seedOf('Artist\nSong'), seedOf('Artist\nSong'));
  const r1 = rng(7),
    r2 = rng(7);
  for (let i = 0; i < 10; i++) assert.equal(r1(), r2());
});

test('a set is 2 to 4 moves over 8 or 16 beats, never the same twice in a row', () => {
  for (const s of SETS) {
    const len = s.moves.reduce((a: number, m: any) => a + m[1], 0);
    assert.ok(len === 8 || len === 16, s.id + ' lasts ' + len);
    assert.ok(s.moves.length >= 2 && s.moves.length <= 4, s.id);
    for (const m of s.moves) assert.ok((MOVES as any)[m[0]], String(m[0]));
  }
  for (const E of [0, 0.5, 1])
    for (const seed of [1, 2, 3, 99]) {
      const sets = plan(seed, E, 400);
      for (let i = 1; i < sets.length; i++) {
        assert.notEqual(sets[i].id, sets[i - 1].id);
        assert.equal(sets[i].from, sets[i - 1].from + sets[i - 1].len);
      }
    }
});

test('the energy picks the sets: calm songs sway, wild ones spin and hop', () => {
  const count = (E: number, ids: string[]) =>
    plan(5, E, 4000).filter((s: any) => ids.includes(s.id)).length / plan(5, E, 4000).length;
  const wild = ['robot', 'steps-spin', 'hands-spin', 'robot-steps'];
  assert.ok(count(1, wild) > 0.5);
  assert.ok(count(0, wild) < 0.15);
  assert.ok(count(0, ['calm', 'shy-groove', 'groove-reach']) > 0.5);
});

test('the six moves of the clip and the extras are all there', () => {
  for (const m of ['walk', 'sway', 'groove', 'reach', 'shy', 'steps', 'robot', 'hands', 'spin'])
    assert.ok(MOVE_NAMES.includes(m), m);
});

// the angle difference the short way round
function dAngle(a: number, b: number) {
  const d = b - a;
  return Math.abs(d - 2 * Math.PI * Math.round(d / (2 * Math.PI)));
}

test('nothing jumps from one frame to the next, between moves or between sets', () => {
  // 60 frames a second at 150 BPM: 0.04 beat a frame; limits per frame, the spin's turn aside
  const db = 0.04;
  for (const E of [0, 0.6, 1])
    for (const seed of [1, 9]) {
      let prev: any = danceP(seed, E, 0);
      for (let b = db; b < 160; b += db) {
        const P: any = danceP(seed, E, b);
        for (const k of NUM) {
          const d = k === 'tw' || k === 'view' ? dAngle(prev[k], P[k]) : Math.abs(P[k] - prev[k]);
          assert.ok(
            d < (k === 'tw' ? 0.6 : 0.08),
            `${k} jumps by ${d.toFixed(3)} at beat ${b.toFixed(2)} (seed ${seed}, E ${E})`,
          );
        }
        for (const s of ['aL', 'aR'])
          for (const k of ['a', 'fw', 'bend', 'r', 'tilt'])
            assert.ok(Math.abs(P[s][k] - prev[s][k]) < 0.4, `${s}.${k} jumps at beat ${b.toFixed(2)}`);
        for (const s of ['fL', 'fR'])
          for (const k of ['x', 'z', 'h', 'v']) {
            // (a foot in the air turns as fast as the spin's steps take it round)
            if (k === 'v' && (P[s].h > 0 || prev[s].h > 0)) continue;
            assert.ok(Math.abs(P[s][k] - prev[s][k]) < 0.06, `${s}.${k} jumps at beat ${b.toFixed(2)}`);
          }
        prev = P;
      }
    }
});

test('a foot on the ground never slides', () => {
  // in the world, after finish(): two frames in a row with the foot down keep it in place
  const at = (b: number) => {
    const o: any = idleAt(0.5);
    pose(o, b, { seed: 3, energy: 0.7 });
    o.turn += 0.9;
    finish(o);
    return o;
  };
  let prev = at(0);
  for (let b = 0.02; b < 120; b += 0.02) {
    const o = at(b);
    for (const f of ['footL', 'footR']) {
      const a = prev[f].p,
        c = o[f].p;
      if (a[1] < 1e-4 && c[1] < 1e-4) {
        const slide = Math.hypot(c[0] - a[0], c[2] - a[2]);
        assert.ok(slide < 0.002, `${f} slides by ${slide.toFixed(4)} at beat ${b.toFixed(2)}`);
      }
    }
    prev = o;
  }
});

test('the dance comes in from the idle and goes back to it with no jump', () => {
  const o0: any = idleAt(3.3);
  const o1: any = idleAt(3.3);
  pose(o1, 12.3, { seed: 1, energy: 0.5, w: 0 });
  assert.ok(Math.abs(o1.turn - o0.turn) < 1e-9);
  assert.ok(Math.abs(o1.bob - o0.bob) < 1e-9);
  // the idle's arms, drawn as wrists, at the same place as the idle's own
  const P = danceP(1, 0.5, 12.3);
  const half = mix(P, P, 0.5);
  assert.deepEqual(half.aL, P.aL);
});

test('the freeze frames come on their set, once, never on the first set', () => {
  const sets = plan(11, 0.5, 400);
  const held = sets.filter((s: any) => s.hold);
  assert.ok(held.length > 2, 'some sets hold a freeze frame');
  for (const s of held) {
    const at = s.from + s.hold.at;
    const mo = holdBetween(11, 0.5, at - 0.1, at + 0.05);
    if (s === sets[0]) assert.equal(mo, null);
    else {
      assert.ok(mo, 'the hold of ' + s.id + ' at ' + at);
      assert.match(mo.word[0], /GROOVE|DANCE/);
      assert.equal(holdBetween(11, 0.5, at + 0.05, at + 0.2), null);
    }
  }
});

test('the dance freeze frame holds about 1.5 s and cuts on a strong beat', () => {
  for (const bpm of [70, 90, 110, 120, 128, 135]) {
    const bps = bpm / 60;
    for (const b of [3.5, 10.5, 17.02, 42.5, 8.97]) {
      const len = holdEnd(b, bps),
        end = b + len * bps;
      assert.ok(Math.abs(end - Math.round(end)) < 1e-9, `${bpm} BPM from ${b}: ends on a beat`);
      assert.ok(len >= 1.2 && len <= 1.8, `${bpm} BPM from ${b}: ${len} s`);
      // a strong (even) beat whenever one falls between 1.3 and 1.7 s
      const strong = [];
      for (let n = Math.ceil(b + 1.3 * bps); n <= b + 1.7 * bps; n++) if (n % 2 === 0) strong.push(n);
      if (strong.length) assert.equal(Math.round(end) % 2, 0, `${bpm} BPM from ${b}: strong beat`);
    }
  }
  // 120 BPM from beat 10.5: beats every 0.5 s, beat 13 at 1.25 s and 14 at 1.75 s; 13.5 is the aim, 14 the strong one
  assert.equal(holdEnd(10.5, 2), 1.75);
  // 90 BPM from beat 4: beat 6 at 1.33 s is strong, in the window
  assert.ok(Math.abs(holdEnd(4, 1.5) - 4 / 3) < 1e-9);
  // the moment carries it, and the comic clock honours it; without a tempo the old rule stays
  const sets = plan(11, 0.5, 400);
  const s = sets.filter((x: any) => x.hold)[1];
  const at = s.from + s.hold.at;
  const mo: any = holdBetween(11, 0.5, at - 0.1, at + 0.05, 2);
  assert.equal(mo.hold, holdEnd(at + 0.05, 2));
  assert.deepEqual(mo.beat, { b: at + 0.05, bps: 2 });
  assert.equal(holdTime(mo), mo.hold);
  assert.equal(holdTime(holdBetween(11, 0.5, at - 0.1, at + 0.05) as any), 0.5);
});

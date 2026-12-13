// The realistic-motion prototype (realism.mjs), checked without drawing it: standing, his feet stay where they
// are and his weight stays over them; a lean starts from the hips; a fall speeds up, squashes him at the hit and
// bounces; nothing goes into the ground or jumps between two frames; the moves keep moves.mjs's lengths.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { FALL_KINDS, fallKeys as plainFalls } from '../../qml/face/acts.mjs';
import * as Dance from '../../qml/face/dance.mjs';
import { D, H, LEG, W } from '../../qml/face/dimensions.mjs';
import { track } from '../../qml/face/motion.mjs';
import { KEY_MOVES } from '../../qml/face/moves.mjs';
import { idleAt, keyPose as plainPose, tracksOf as plainTracks, rise, sit } from '../../qml/face/poses.mjs';
import { bodyXf } from '../../qml/face/projection.mjs';
import * as Realism from '../../qml/face/realism.mjs';
import * as Skate from '../../qml/face/skate.mjs';
import { HOME } from '../../qml/face/swap.mjs';

const BASE = 0.9;
// the pose x seconds into the tracks K, as the face draws it (its turn at rest added)
function poseOf(K: any, x: number): any {
  const o: any = idleAt(0.5 + x);
  Realism.keyPose(o, K, x, BASE, 0.5 + x);
  o.turn += BASE;
  return o;
}
const middle = (o: any) => bodyXf(o).pt([0, LEG + (o.bob || 0) + H / 2, 0]);
function boxLow(o: any): number {
  const xf = bodyXf(o);
  let lo = 1e9;
  for (const x of [-W / 2, W / 2])
    for (const y of [LEG, LEG + H]) for (const z of [-D / 2, D / 2]) lo = Math.min(lo, xf.pt([x, y, z])[1]);
  return lo;
}
const fallTracks = (kind: string) =>
  Realism.tracksOf([{ t: 0.02, flip: 0, roll: 0, lean: 0, sq: 1 }, ...Realism.fallKeys(kind, 1)]);

test('standing, his feet stay planted while his body moves', () => {
  const K: any = Realism.tracksOf(Realism.MOVES.hey);
  // facing the viewer, from the hold through the breath in and the HEY ! thrown at him
  const feet = (x: number) => [poseOf(K, x).footL.p, poseOf(K, x).footR.p].flat();
  const at = feet(0.7);
  for (let x = 0.7; x <= 1.85; x += 1 / 60)
    for (const [i, v] of feet(x).entries()) assert.ok(Math.abs(v - at[i]) < 1e-9, 'a foot moved at ' + x.toFixed(2));
  // and his body did move meanwhile
  assert.ok(Math.abs(poseOf(K, 1.45).lean - poseOf(K, 0.7).lean) > 0.1);
  // a turn of more than a twist is stepped: each foot leaves the ground, one after the other
  const lifted = [0, 1].map((i) => K.feet[i].h.filter((p: number[]) => p[1] > 0).map((p: number[]) => p[0]));
  assert.ok(lifted[0].length >= 2 && lifted[1].length >= 2);
  assert.notEqual(lifted[0][0], lifted[1][0]);
});

test('a lean keeps his weight over his feet, and starts from the hips', () => {
  const keys = [
    { t: 0.4, lean: 0.3 },
    { t: 1.6, lean: 0.3 },
  ];
  const K: any = Realism.tracksOf(keys);
  const o = poseOf(K, 1.3);
  const feet = [0, 2].map((i) => (o.footL.p[i] + o.footR.p[i]) / 2);
  const off = (q: any) => Math.hypot(middle(q)[0] - feet[0], middle(q)[2] - feet[1]);
  // as before: the whole block pivots, his middle far from over his feet
  const plain: any = idleAt(1.8);
  plainPose(plain, plainTracks(keys), 1.3);
  plain.turn += BASE;
  const plainMiddle = bodyXf(plain).pt([0, LEG + H / 2, 0]),
    plainFeet = bodyXf(plain).pt([0, 0, 0]);
  const before = Math.hypot(plainMiddle[0] - plainFeet[0], plainMiddle[2] - plainFeet[2]);
  // within a foot's length of the middle of his feet
  assert.ok(off(o) < 0.08, 'his middle is ' + off(o).toFixed(3) + ' from over his feet');
  assert.ok(off(o) < before / 2);
  // early in the lean the hips have gone further than the box has leaned
  const early = poseOf(K, 0.12),
    hips = (q: any) => Math.hypot(q.pos[0] - HOME[0], q.pos[2] - HOME[2]);
  assert.ok(hips(early) / hips(o) > early.lean / o.lean + 0.1);
  // the box arrives after, past the pose, and comes back to it
  let most = 0;
  for (let x = 0.4; x < 0.9; x += 1 / 60) most = Math.max(most, poseOf(K, x).lean);
  assert.ok(most > 0.3 && most < 0.33, 'overshoot ' + most);
});

test('a fall speeds up, squashes him at the hit and bounces', () => {
  const K: any = fallTracks('back');
  const turned = (a: number, b: number) => Math.abs(track(K.flip, b) - track(K.flip, a)) / (b - a);
  assert.ok(turned(0.35, 0.4) > 3 * turned(0.15, 0.2));
  assert.ok(turned(0.15, 0.2) > turned(0.02, 0.1) * 0.5);
  let squash = 1,
    bounce = 0;
  for (let x = 0.4; x < 0.7; x += 1 / 120) {
    squash = Math.min(squash, track(K.sq, x));
    bounce = Math.max(bounce, track(K.lift, x));
  }
  assert.ok(squash < 0.83 && squash > 0.75);
  assert.ok(bounce > 0.03 && bounce < 0.08);
  // up on his feet again: planted, and past upright before he settles
  assert.ok(Math.max(...[1.9, 1.96, 2.0].map((x) => track(K.flip, x))) > 0.1);
  assert.ok(poseOf(K, 2.3).footL && Math.abs(poseOf(K, 2.3).flip) < 1e-6);
});

test('no move goes into the ground or jumps between two frames', () => {
  const all: [string, any][] = FALL_KINDS.map((k: string) => ['fall ' + k, fallTracks(k)]);
  for (const name in Realism.MOVES) all.push([name, Realism.tracksOf((Realism.MOVES as any)[name])]);
  for (const name of ['bow', 'cartwheel', 'celebrate', 'fart', 'sleep'])
    all.push([name, Realism.tracksOf((KEY_MOVES as any)[name])]);
  for (const [name, K] of all) {
    let prev: any = null;
    for (let x = 0; x <= K.len; x += 1 / 120) {
      const o = poseOf(K, x);
      for (const v of [...o.pos, o.roll, o.lean, o.sq, o.armL.a, o.armR.a])
        assert.ok(Number.isFinite(v), name + ' at ' + x);
      assert.ok(
        boxLow(o) > -0.012,
        name + ': the box is ' + boxLow(o).toFixed(3) + ' under the ground at ' + x.toFixed(2),
      );
      if (prev) {
        // his middle: his place itself is at his feet, which a flip swings round fast
        const m = middle(o),
          pm = middle(prev),
          d = Math.hypot(m[0] - pm[0], m[1] - pm[1], m[2] - pm[2]);
        assert.ok(d < 0.1, name + ' jumps ' + d.toFixed(3) + ' at ' + x.toFixed(3));
        for (const f of ['footL', 'footR'])
          if (o[f] && prev[f]) {
            const fd = Math.hypot(...[0, 1, 2].map((i) => o[f].p[i] - prev[f].p[i]));
            // a foot swept off the ground by a fall goes as fast as the box does
            assert.ok(fd < 0.17, name + ': ' + f + ' jumps ' + fd.toFixed(3) + ' at ' + x.toFixed(3));
          }
      }
      prev = o;
    }
  }
});

test('the moves keep their lengths: the chat, the voice and the comic moments stay in step', () => {
  for (const name in Realism.MOVES)
    if ((KEY_MOVES as any)[name])
      assert.equal((Realism.MOVES as any)[name].at(-1).t, (KEY_MOVES as any)[name].at(-1).t, name);
  // the spin was drawn by a formula over 1.6 s
  assert.equal((Realism.tracksOf(Realism.MOVES.spin) as any).len, 1.6);
  for (const kind of FALL_KINDS) {
    const keys: any[] = Realism.fallKeys(kind, -1);
    assert.equal(keys.at(-1).t, (plainFalls(kind, -1) as any[]).at(-1).t, kind);
    // a fall goes through the checks of a message's keys: at most 24 with where he was
    assert.ok(keys.length <= 23, kind);
    for (let i = 1; i < keys.length; i++) assert.ok(keys[i].t > keys[i - 1].t, kind + ' key ' + i);
  }
});

test('the module runs in the QML engine, which has neither Object.hasOwn nor **', () => {
  const src = readFileSync(join(import.meta.dirname, '../../qml/face/realism.mjs'), 'utf8');
  assert.ok(!/Object\.hasOwn|\*\*/.test(src));
});

test("a message's keys are still checked", () => {
  assert.equal(Realism.tracksOf('no'), null);
  assert.equal(Realism.tracksOf([{ t: 'x' }]), null);
  const K: any = Realism.tracksOf([
    { t: 0.3, lean: 9, dip: 5, sway: -7, ease: 'constructor' },
    { t: 1, lean: 0, ease: 'in' },
  ]);
  assert.equal(Math.max(...K.lean.map((p: number[]) => p[1])), 1.2);
  assert.equal(Math.max(...K.dip.map((p: number[]) => p[1])), 0.16);
  assert.equal(Math.min(...K.sway.map((p: number[]) => p[1])), -0.45);
  assert.equal(K.lean[0][2], undefined);
  assert.equal(K.lean[1][2], 'in');
});

test('picked up and let go: he falls faster and faster, lands squashed, and comes back to rest', () => {
  const S: any = Realism.grabInit();
  for (let i = 0; i < 40; i++) Realism.grabStep(S, 1 / 60, true, 0.8, 0);
  assert.ok(Math.abs(S.lift - 0.075) < 0.01 && S.arm > 0.8);
  // in the air his feet trail his turn
  assert.ok(Math.abs(S.fy[0] - 0.8) < 0.05);
  const speeds = [];
  let squash = 1,
    frames = 0;
  while (S.air && frames++ < 60) {
    Realism.grabStep(S, 1 / 60, false, 0.8, 0);
    speeds.push(S.vy);
  }
  assert.ok(frames > 5 && frames < 16, 'the drop lasts ' + frames + ' frames');
  for (let i = 1; i < speeds.length - 1; i++) assert.ok(speeds[i] < speeds[i - 1]);
  assert.ok(Realism.grabHolds(S));
  // back on the ground his turn goes home (as the face's spring does) and his feet step after it
  let yaw = 0.8,
    stepped = 0;
  for (let i = 0; i < 120; i++) {
    yaw *= 0.9;
    Realism.grabStep(S, 1 / 60, false, yaw, 0);
    squash = Math.min(squash, S.sq);
    stepped = Math.max(stepped, S.fh[0], S.fh[1]);
  }
  assert.ok(squash < 0.93 && squash > 0.8, 'squash ' + squash);
  assert.ok(Math.abs(S.sq - 1) < 0.01 && Math.abs(S.dip) < 0.005 && Math.abs(S.arm) < 0.05);
  assert.ok(stepped > 0.01 && Math.abs(S.fy[0]) < 0.05 && Math.abs(S.fy[1]) < 0.05);
  assert.ok(!Realism.busy(Realism.attendInit(), S));
});

test('the lean to listen winds up the other way, goes past the pose and settles; the box follows the hips', () => {
  const S: any = Realism.attendInit();
  let low = 0,
    high = 0,
    lead = 0;
  for (let i = 0; i < 90; i++) {
    Realism.attendStep(S, 1 / 60, true);
    low = Math.min(low, S.w);
    high = Math.max(high, S.w);
    lead = Math.max(lead, S.w - S.top);
  }
  assert.ok(low < -0.04 && low > -0.25, 'wind-up ' + low);
  assert.ok(high > 1.03 && high < 1.2, 'overshoot ' + high);
  assert.ok(lead > 0.1);
  assert.ok(Math.abs(S.w - 1) < 0.01 && Math.abs(S.top - 1) < 0.02 && Math.abs(S.arm - 1) < 0.03);
});

test('dancing, the box trails the hips and he squashes as the ground stops him', () => {
  const at = (x: number, y: number): any => ({
    pos: [x, y, 0],
    turn: 0,
    roll: 0,
    lean: 0,
    sq: 1,
    armL: { a: 1 },
    armR: { a: 1 },
  });
  // his hips go to his right: his top trails to his left (roll > 0)
  const side = at(0.02, 0);
  Realism.follow(side, at(0, 0), at(-0.02, 0));
  assert.ok(side.roll > 0.02 && side.sq === 1);
  // coming down fast then stopped: squashed
  const land = at(0, 0);
  Realism.follow(land, at(0, 0), at(0, 0.05));
  assert.ok(land.sq < 0.95);
  // going up: stretched, arms trailing down
  const rise = at(0, 0.05);
  Realism.follow(rise, at(0, 0), at(0, -0.05));
  assert.ok(rise.sq > 1.02 && rise.armL.a < 1);
});

test('the turn is stepped on the ground: he never leaves it, each foot steps four times', () => {
  const K: any = Realism.tracksOf(Realism.MOVES.spin);
  assert.equal(K.lift, undefined);
  assert.equal(K.hop, undefined);
  for (const f of K.feet) assert.equal(f.h.filter((p: number[]) => p[1] > 0).length, 4);
  for (let x = 0; x <= K.len; x += 1 / 60) {
    const o = poseOf(K, x);
    // a foot on the ground, or both
    assert.ok(Math.min(o.footL.p[1], o.footR.p[1]) < 1e-9, 'both feet off the ground at ' + x.toFixed(2));
    assert.ok(o.pos[1] < 0.001);
  }
});

test('in the air his middle flies a parabola: the same height gained and lost in the same time, speeding up', () => {
  const K: any = Realism.tracksOf(Realism.MOVES.backflip);
  // (where he stands: his middle's height, without his breath)
  const y = (x: number) => poseOf(K, x).pos[1];
  const top = y(0.76);
  assert.ok(top - y(0.3) > 0.2, 'he rises ' + (top - y(0.3)).toFixed(3));
  for (const d of [0.1, 0.2, 0.25]) {
    // symmetric about the top, and the drop is as the square of the time
    assert.ok(Math.abs(y(0.76 - d) - y(0.76 + d)) < 0.012, 'at ' + d);
    assert.ok(Math.abs(top - y(0.76 + d) - (0.2 * d * d) / (0.36 * 0.36)) < 0.012, 'drop at ' + d);
  }
  // the rolling fall too, until the ground stops him on his side
  const R: any = fallTracks('roll');
  const drop = (x: number) => poseOf(R, 0.25).pos[1] - poseOf(R, x).pos[1];
  assert.ok(Math.abs(drop(0.45) / drop(0.35) - 4) < 0.4, 'ratio ' + drop(0.45) / drop(0.35));
  assert.ok(Math.abs(middle(poseOf(R, 1.2))[1] - W / 2) < 0.03);
});

test('thinking: a hand at his chin, his weight on one leg over planted feet, his free foot tapping', () => {
  const T: any = Realism.attendInit();
  for (let i = 0; i < 120; i++) Realism.attendStep(T, 1 / 60, true);
  const at = (t: number): any => {
    const o: any = idleAt(t);
    Realism.idle(o, t, BASE, Realism.attendInit(), Realism.grabInit(), 0, T, 1);
    return o;
  };
  const o = at(3.0);
  assert.ok(o.armR.wr && Math.abs(o.armR.wr[2] - (D / 2 + 0.07)) < 0.01);
  assert.ok(Math.hypot(o.pos[0] - HOME[0], o.pos[2] - HOME[2]) > 0.03);
  assert.ok(o.roll > 0.07 && o.lean < -0.05 && o.screen.look);
  // his right foot never moves; his left one taps, then rests
  let tap = 0;
  for (let t = 0; t < 3.4; t += 1 / 60) {
    assert.ok(Math.hypot(...at(t).footR.p.map((v: number, i: number) => v - o.footR.p[i])) < 1e-9);
    tap = Math.max(tap, at(t).footL.p[1]);
  }
  assert.ok(tap > 0.015 && at(2.5).footL.p[1] === 0);
  // not thinking: the idle's own arm, and its weight comes onto a leg only once he has stood a moment
  const plain: any = idleAt(3.0);
  Realism.idle(plain, 3.0, BASE, Realism.attendInit(), Realism.grabInit(), 0, Realism.attendInit(), 0);
  assert.ok(plain.armR.a !== undefined && Math.hypot(plain.pos[0] - HOME[0], plain.pos[2] - HOME[2]) < 1e-9);
});

test('rising from his seat into a move, his feet are planted before he is up', () => {
  const K: any = Realism.tracksOf([
    { t: 0.5, lean: 0.1 },
    { t: 1, lean: 0 },
  ]);
  const at = (u: number): any => {
    const o: any = idleAt(3.0);
    Realism.keyPose(o, K, u * 0.3, BASE, 3.0, 0);
    const seat: any = idleAt(3.0);
    sit(seat, 1);
    rise(o, seat, 1, u);
    Realism.riseFeet(o, BASE, 1, u);
    return o;
  };
  // seated: out in front of him, off the ground; then on it while the box still rises
  assert.ok(at(0).footL.p[1] > 0.05);
  assert.ok(at(0.7).footL.p[1] < 0.003 && at(0.7).footR.p[1] < 0.003);
  assert.ok(at(1).pos[1] - at(0.7).pos[1] > 0.02);
  let prev = at(0);
  for (let u = 0.02; u <= 1; u += 0.02) {
    const o = at(u);
    assert.ok(Math.hypot(...o.footL.p.map((v: number, i: number) => v - prev.footL.p[i])) < 0.06, 'at ' + u);
    prev = o;
  }
});

test('the dance with weight: no foot slides on the ground, nothing jumps, and the hips go over the standing foot', () => {
  const at = (name: string, b: number, m: number): any => {
    const o: any = idleAt(1);
    Dance.pose(o, b, { move: { name, m }, real: true, energy: 0.7 });
    o.turn += BASE;
    Dance.finish(o);
    return o;
  };
  for (const name of Dance.MOVE_NAMES)
    for (const m of [1, -1]) {
      let prev: any = null;
      for (let b = 0; b <= 8; b += 1 / 66) {
        const o = at(name, b, m);
        if (prev) {
          for (const f of ['footL', 'footR']) {
            const d = Math.hypot(...[0, 1, 2].map((i) => o[f].p[i] - prev[f].p[i]));
            assert.ok(d < 0.03, name + ': ' + f + ' jumps ' + d.toFixed(3) + ' at beat ' + b.toFixed(2));
            if (o[f].p[1] < 1e-9 && prev[f].p[1] < 1e-9) assert.ok(d < 1e-6, name + ': ' + f + ' slides at ' + b);
          }
          const d = Math.hypot(...middle(o).map((v: number, i: number) => v - middle(prev)[i]));
          assert.ok(d < 0.03, name + ' jumps ' + d.toFixed(3) + ' at beat ' + b.toFixed(2));
        }
        prev = o;
      }
    }
  // walking on the spot: while a foot is up, his hips are on the other one's side
  for (let b = 0.3; b < 4; b += 0.5) {
    const o = at('walk', b, 1);
    if (o.footL.p[1] > 0.02) assert.ok(o.dance.x > 0.02, 'beat ' + b);
    if (o.footR.p[1] > 0.02) assert.ok(o.dance.x < -0.02, 'beat ' + b);
  }
  // the spin stays on the ground
  for (let b = 0; b <= 4; b += 1 / 30) assert.equal(at('spin', b, 1).dance.hop, 0);
});

test('the skateboard with weight: a crouch before the jump, a parabola, bent knees at the landing', () => {
  const P: any = Skate.plan(['ollie'], -1, Math.random, true),
    t0 = P.segs[0].t0;
  const S = (x: number): any => Skate.stateAt(P, t0 + x);
  assert.ok(S(0.2).crouch > 0.07 && S(0.2).sq < 0.9);
  // his feet minus his tucked knees: the throw
  const y = (x: number) => S(x).y - 0.06 * Math.sin((Math.PI * (x - 0.3)) / 0.56);
  const top = y(0.55);
  assert.ok(Math.abs(y(0.55 - 0.2) - y(0.55 + 0.2)) < 0.004);
  assert.ok(Math.abs((top - y(0.75)) / (top - y(0.65)) - 4) < 0.1);
  assert.ok(S(0.96).crouch > 0.08 && S(0.93).sq < 0.87);
  assert.ok(Math.abs(S(1.15).crouch) < 1e-9 && S(1.15).sq === 1);
  // without it: as before, no crouch
  assert.equal((Skate.stateAt(Skate.plan(['ollie'], -1), t0 + 0.2) as any).crouch, undefined);
});

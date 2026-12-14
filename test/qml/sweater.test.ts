// The winter sweater without drawing it: the season's dates, what he wears and which scene is due (wardrobe), the
// scene where he puts it on (not on, then on his head, then pulled down into place, in 2 to 4 s), the one where he
// takes it off and puts it away, its back lifted off the hatch during the battery swap, and its sleeves traced (not
// painted) with his arms out all the way round.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { draw } from '../../qml/face/body.mjs';
import { ARM_Y, D, H, W } from '../../qml/face/dimensions.mjs';
import { KEY_MOVES } from '../../qml/face/moves.mjs';
import { frame } from '../../qml/face/projection.mjs';
import { SWAP_LENGTH, sweaterLift } from '../../qml/face/swap.mjs';
import { putOn, sleeveFaults, sleeveGeo, takeOff, wardrobe, winterOf, winterSeason } from '../../qml/face/sweater.mjs';
import { CUT, goesAtOnce, jumps, sweaterPixels, wrong } from '../render/sweater-sweep.ts';
import { actOf, facePose } from '../render/sweep-box.ts';

test('he wears it from December 1 to the end of February', () => {
  assert.equal(winterSeason(new Date(2026, 10, 30, 23, 59)), false);
  assert.equal(winterSeason(new Date(2026, 11, 1, 0, 0)), true);
  assert.equal(winterSeason(new Date(2027, 0, 15)), true);
  assert.equal(winterSeason(new Date(2027, 1, 28)), true);
  assert.equal(winterSeason(new Date(2028, 1, 29)), true);
  assert.equal(winterSeason(new Date(2027, 2, 1)), false);
  assert.equal(winterSeason(new Date(2027, 6, 14)), false);
  // a winter is named by its December
  assert.equal(winterOf(new Date(2026, 11, 13)), 2026);
  assert.equal(winterOf(new Date(2027, 1, 2)), 2026);
  assert.equal(winterOf(new Date(2027, 5, 2)), -1);
});

test('wardrobe: put on once a winter and again when the setting comes back, taken off once after February', () => {
  const dec = new Date(2026, 11, 13),
    jan = new Date(2027, 0, 5),
    mar = new Date(2027, 2, 1),
    jul = new Date(2027, 6, 1),
    nextDec = new Date(2027, 11, 2);
  // his first winter: the scene is due, nothing worn until it plays
  let w = wardrobe(null, dec, true);
  assert.deepEqual(w, { wear: false, scene: 'sweater', after: { on: true, winter: 2026 } });
  // played: worn all winter, no scene again (a restart reads the same file)
  let state = w.after;
  assert.deepEqual(wardrobe(state, jan, true), { wear: true, scene: '', after: state });
  // the setting off: nothing worn, remembered at once
  w = wardrobe(state, jan, false);
  assert.deepEqual(w, { wear: false, scene: '', after: { on: false, winter: 2026 } });
  // back on: he puts it on again
  assert.equal(wardrobe(w.after, jan, true).scene, 'sweater');
  // March 1: he still wears it until he shows, then takes it off, once
  w = wardrobe(state, mar, true);
  assert.deepEqual(w, { wear: true, scene: 'sweaterOff', after: { on: false, winter: 2026 } });
  state = w.after;
  assert.deepEqual(wardrobe(state, jul, true), { wear: false, scene: '', after: state });
  // the setting off in March: gone at once, no scene
  assert.deepEqual(wardrobe({ on: true, winter: 2026 }, mar, false).scene, '');
  // next winter: on again; a sweater never taken off (he did not show from March to December) is put on anew
  assert.equal(wardrobe(state, nextDec, true).scene, 'sweater');
  assert.equal(wardrobe({ on: true, winter: 2026 }, nextDec, true).scene, 'sweater');
  // out of season with no winter yet: nothing
  assert.deepEqual(wardrobe(null, jul, true), { wear: false, scene: '', after: null });
  // a broken file is no winter
  assert.equal(wardrobe({ on: 'x', winter: '2026' } as any, jan, true).scene, 'sweater');
});

test('the put-on scene: off, then over his head, pulled down, worn; it never sinks into him', () => {
  const at = (x: number) => {
    const o: any = { screen: {}, armL: { a: 0.45 }, armR: { a: 0.45 } };
    putOn(o, x);
    return o.sweater;
  };
  assert.equal(at(0.2), false);
  assert.ok(at(1.0).d > 0.4, 'stuck over his screen');
  assert.equal(at(1.0).cover, 0);
  assert.ok(at(1.85).d < at(1.5).d, 'pulled down');
  const done = at(2.5);
  assert.ok(Math.abs(done.d) < 1e-9);
  assert.equal(done.cover, undefined);
  for (let x = 0.5; x < 3; x += 1 / 60) {
    const s = at(x);
    if (s) assert.ok(s.d >= -0.03 - 1e-9, `x ${x}: ${s.d}`);
  }
  const len = KEY_MOVES.sweater.at(-1)!.t + 0.5;
  assert.ok(len >= 2 && len <= 4, `${len} s`);
});

test('the take-off scene: worn, pulled up over his screen, off, folded in his hands, put away behind him, gone', () => {
  const at = (x: number) => {
    const o: any = { screen: {}, armL: { a: 0.45 }, armR: { a: 0.45 } };
    takeOff(o, x);
    return o.sweater;
  };
  assert.deepEqual(at(0.1), {});
  assert.ok(at(0.84).d > 0.45 && at(0.84).cover < 0.01, 'up over his screen, his arms out');
  assert.ok(at(1.5).d > 1, 'popped off');
  assert.ok(at(1.7).k < 1, 'folding');
  assert.ok(at(2.0).bundle, 'folded in his hands');
  assert.ok(!at(2.0).behind);
  assert.equal(at(2.68).behind, true, 'behind his back');
  assert.equal(at(2.8).behind, true, 'his hand comes back empty');
  assert.equal(at(3.05), false);
  const len = KEY_MOVES.sweaterOff.at(-1)!.t + 0.5;
  assert.ok(len >= 2 && len <= 4, `${len} s`);
});

test('in the swap its back lifts off the hatch before he opens it and falls back once he is up', () => {
  assert.equal(sweaterLift(0), 0);
  assert.equal(sweaterLift(4.5), 1, 'lifted when he opens the hatch');
  assert.equal(sweaterLift(8.0), 1, 'still lifted while he lies on the new batteries');
  assert.equal(sweaterLift(SWAP_LENGTH), 0, 'fallen back');
});

test("the sweep lists a step far above the steps round it, and counts the wool's own colours", () => {
  const steady = Array.from({ length: 20 }, (_, i) => 1000 + 10 * i);
  assert.deepEqual(jumps(steady, 5, 4), []);
  steady[12] += 300;
  assert.deepEqual(jumps(steady, 5, 4), [11, 12], 'on, then off again');
  // a red, a green, BMO's teal, a see-through red
  const img = {
    width: 4,
    height: 1,
    data: Uint8Array.from([200, 30, 20, 255, 30, 130, 20, 255, 99, 200, 170, 255, 200, 30, 20, 0]),
  };
  assert.equal(sweaterPixels(img as any), 2);
});

test('a step of the wool looked at again at finer steps: a piece popping goes at once, wool coming round an edge does not', () => {
  // (counts of the turn's own fine frames, wobble and all, then the same change in one fine step)
  assert.equal(goesAtOnce([13229, 13299, 13247, 13283, 13298, 13285, 13322, 13333, 13360]), false);
  assert.equal(goesAtOnce([15171, 15176, 15150, 15128, 15076, 15087, 15061, 15037, 15050]), false);
  assert.equal(goesAtOnce([13229, 13259, 13217, 13243, 13370, 13345, 13382, 13343, 13360]), true);
});

test('all the way round with his arms out, his sleeves come out of his sides and his hands out of their cuffs', () => {
  const out = { t: 0.3, armL: 1.57, armR: 1.57 };
  for (let i = 0; i < 72; i++) {
    const o = facePose({ t: 2, x: 1.5, ...actOf('', 1, [out, { ...out, t: 4 }]), yawOff: (i / 72) * 2 * Math.PI });
    o.sweater = {};
    frame(o, 320, 360, 320, 360);
    o.trace = true;
    assert.deepEqual(wrong((draw(null, o) as unknown as { sleeves: [] }).sleeves), [], `at ${i * 5}°`);
  }
});

test('the sleeve checks see a sleeve glued onto his front and a hand hidden in its cuff', () => {
  // seen turned so that his right side faces away, 100 px a body height, his bottom at 0
  const [ca, sa] = [Math.cos(0.8), Math.sin(0.8)],
    L = (q: number[]) => [200 + 100 * (q[0] * ca + q[2] * sa), 200 - 100 * q[1]],
    up = (n: number[]) => n[2] * ca - n[0] * sa > 0.01,
    arm = (p3: number[][]) => {
      const pts = p3.map(L);
      return { pts, sl: sleeveGeo(L, up, 100, 1, 0, pts, p3, 3.6) };
    },
    faults = (sl: object, runs: object[]) => sleeveFaults(sl, runs, L, up, 100, 0, H),
    // his right arm straight out, from behind his edge (it crosses it at x 0.59)
    side = arm([0.3535, 0.5, 0.7, 0.85].map((x) => [x, ARM_Y, 0])),
    edge = L([0.59, ARM_Y, 0]),
    // and across his front
    front = arm([
      [W / 2 + 0.02, ARM_Y, 0.05],
      [W / 2 - 0.05, ARM_Y + 0.05, D / 2 + 0.1],
      [0.1, ARM_Y + 0.12, D / 2 + 0.1],
      [-0.05, ARM_Y + 0.15, D / 2 + 0.17],
      [-0.2, ARM_Y + 0.17, D / 2 + 0.2],
    ]);
  // behind him up to his edge, then out from a cut there: right
  const behind = [
    { lab: 1, root: true, pts: [...side.pts.slice(0, 2), edge] },
    { lab: 2, end: true, pts: [edge, ...side.pts.slice(2)] },
  ];
  assert.ok(faults(side.sl, behind).cut < CUT);
  // its shoulder drawn over his front while his side faces away: glued on
  assert.ok(faults(side.sl, [{ lab: 2, root: true, end: true, pts: side.pts }]).cut > CUT);
  // across his front from a cut end well inside his outline: glued on
  const cut = [
    { lab: 1, root: true, pts: front.pts.slice(0, 4) },
    { lab: 2, end: true, pts: front.pts.slice(3) },
  ];
  assert.ok(faults(front.sl, cut).cut > CUT);
  // the arm points away, seen aslant: its hand comes out of the snug cuff past its rim; out of a cuff as wide as the
  // sleeve, it would be hidden in it, a mitten
  assert.equal(faults(side.sl, behind).hand, false);
  const c = L(side.sl.cuff),
    wide = side.sl.mouth.map((p: number[]) => [c[0] + (p[0] - c[0]) * 2.5, c[1] + (p[1] - c[1]) * 2.5]);
  assert.equal(faults({ ...side.sl, mouth: wide }, behind).hand, true);
});

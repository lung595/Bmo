// The skate act's motion, checked without drawing it: the board never goes through the ground, his feet never
// through the board, his box never into it, nothing jumps from one frame to the next, and the plan and the
// IPC's words come out as they should.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boardLow, boardPoints } from '../../qml/face/board.mjs';
import { LEG, W } from '../../qml/face/dimensions.mjs';
import { idleAt } from '../../qml/face/poses.mjs';
import { bodyXf, frame, view } from '../../qml/face/projection.mjs';
import { finish, NAMES, parseWords as parse, plan, pose } from '../../qml/face/skate.mjs';

const DT = 1 / 120;

// the face's pose at x seconds into the act, at rest turned 0.9 like the face
function at(P: any, x: number) {
  const o: any = idleAt(0.5 + x);
  pose(o, P, x, 0.9, 0.5 + x);
  o.turn += 0.9;
  finish(o);
  return o;
}

// a sequence of a seeded random
function seq(...v: number[]) {
  let i = 0;
  return () => v[i++ % v.length];
}

function check(P: any, label: string) {
  let prev: any = null;
  const end = P.bail ? P.bail.at : P.len;
  for (let x = 0; x < P.len; x += DT) {
    const o = at(P, x),
      b = o.board;
    const where = `${label} at ${x.toFixed(3)} s`;
    if (b) assert.ok(boardLow(b) >= -0.003, `${where}: the board under the ground (${boardLow(b)})`);
    if (x < end && b && o.footL) {
      const xf = bodyXf(o),
        hipY = (s: number) => xf.pt([(s * W) / 4, (LEG + (o.bob || 0)) * (o.sq || 1) + 0.05, 0])[1];
      for (const [s, f] of [
        [-1, o.footL],
        [1, o.footR],
      ] as const) {
        assert.ok(f.p[1] >= -0.003, `${where}: a foot under the ground`);
        // the legs stay long enough to read as legs, never folded up into stubs
        const hip = xf.pt([(s * W) / 4, (LEG + (o.bob || 0)) * (o.sq || 1) + 0.05, 0]);
        const len = Math.hypot(hip[0] - f.p[0], hip[1] - f.p[1], hip[2] - f.p[2]);
        assert.ok(len > 0.2, `${where}: a leg too short to read (${len.toFixed(3)})`);
        assert.ok(hipY(s) - f.p[1] > 0.12, `${where}: a foot up at the hip (${hipY(s) - f.p[1]})`);
        // no part of the board right over the sole
        for (const q of boardPoints(b))
          if (Math.hypot(q[0] - f.p[0], q[2] - f.p[2]) < 0.025)
            assert.ok(q[1] <= f.p[1] + 0.006, `${where}: the board through a foot (${q[1] - f.p[1]})`);
      }
      // the board stays under his box
      for (const q of boardPoints(b)) {
        const l = xf.inv(q);
        if (Math.abs(l[0]) < W / 2 && Math.abs(l[2]) < 0.25)
          assert.ok(l[1] < LEG + 0.005, `${where}: the board in his box (${l[1] - LEG})`);
      }
    }
    // he and the board (where it is under him) stay inside the sheet, with a margin
    const cam: any = { ...o };
    frame(cam, 320, 360, 320, 360);
    const v = view(cam),
      bx = bodyXf(o);
    for (const sx of [-1, 1])
      for (const sy of [0, LEG + 1])
        for (const sz of [-0.25, 0.25]) {
          const p = v.p(bx.pt([sx * 0.333, sy, sz]));
          assert.ok(p[1] > 12 && p[1] < 348 && p[0] > 4 && p[0] < 316, `${where}: out of the sheet (${p})`);
        }
    if (b && Math.hypot(b.p[0] - o.pos[0], b.p[2] - o.pos[2]) < 0.6)
      for (const q of boardPoints(b)) {
        const p = v.p(q);
        assert.ok(p[1] > 12 && p[1] < 348, `${where}: the board out of the sheet (${p})`);
      }
    if (prev) {
      // nothing pops: no jump bigger than a fast move covers in one frame at 120 Hz (a fall speeds up into
      // the hit: half as much again)
      const jump = (a: number[], c: number[]) =>
        Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]) / (x < end ? 1 : 1.5);
      assert.ok(Math.abs(o.turn - prev.turn) < 0.2, `${where}: his turn jumps`);
      assert.ok(jump(o.pos, prev.pos) < 0.05, `${where}: he jumps (${jump(o.pos, prev.pos)})`);
      if (o.footL && prev.footL) {
        assert.ok(
          jump(o.footL.p, prev.footL.p) < 0.06,
          `${where}: the left foot pops (${jump(o.footL.p, prev.footL.p)})`,
        );
        assert.ok(jump(o.footR.p, prev.footR.p) < 0.06, `${where}: the right foot pops`);
      }
      if (b && prev.board) {
        assert.ok(jump(b.p, prev.board.p) < 0.06, `${where}: the board pops (${jump(b.p, prev.board.p)})`);
        for (const k of ['yaw', 'roll', 'pitch'])
          assert.ok(Math.abs(b[k] - prev.board[k]) < 0.25, `${where}: the board's ${k} pops`);
      }
      for (const k of ['sq', 'lean', 'roll'])
        assert.ok(Math.abs((o[k] ?? 1) - (prev[k] ?? 1)) < (x < end ? 0.08 : 0.12), `${where}: his ${k} pops`);
    }
    prev = o;
  }
  // he ends where he started: on the ground, a whole turn, the board gone
  const last = at(P, P.len - 1e-6);
  assert.ok(Math.abs(last.pos[1]) < 0.01, `${label}: he ends in the air`);
}

for (const name of NAMES) test(`skate ${name}: clean`, () => check(plan([name], -1), name));
for (const name of NAMES) test(`skate ${name}: bail`, () => check(plan([name], 0, seq(0.1, 0.7, 0.3)), name + ' bail'));
test('skate combo', () => check(plan(['kickflip', 'frontside_180', 'manual', 'tre_flip', 'pivot'], -1), 'combo'));

test('skate plan: random pick, one in six fails, a bail ends the run', () => {
  assert.equal(plan(undefined, -1, seq(0)).segs[0].name, NAMES[0]);
  assert.equal(plan(['kickflip'], undefined, seq(0.5)).bail, null);
  const p: any = plan(['kickflip', 'ollie', 'manual'], undefined, seq(0.9, 0.1, 0, 0, 0));
  assert.deepEqual(
    p.segs.map((s: any) => s.name),
    ['kickflip', 'ollie'],
  );
  assert.ok(p.bail && p.bail.at > p.segs[1].t0);
  assert.ok(p.bail.upAt < p.len);
  // a panel per trick landed; the one that fails gets the crash's alone
  assert.equal(p.moments.length, 2);
  assert.equal(p.moments[0].word[0], 'KICKFLIP !');
  assert.notEqual(p.moments[1].word[0], 'OLLIE !');
  assert.ok(p.moments[1].at > p.bail.at);
  assert.equal(plan(['nope', 'pivot', 'x', 'ollie', 'ollie', 'ollie', 'ollie', 'ollie'], -1).segs.length, 5);
});

test('skate IPC words', () => {
  assert.deepEqual(parse('kickflip'), { names: ['kickflip'], bail: undefined });
  assert.deepEqual(parse('kickflip,heelflip:bail'), { names: ['kickflip', 'heelflip'], bail: 1 });
  assert.deepEqual(parse('tre-flip:clean'), { names: ['tre_flip'], bail: -1 });
  assert.equal(parse('combo').names.length, 3);
  assert.equal(parse('bail').bail, 0);
  assert.equal(parse('nonsense', seq(0)).names[0], NAMES[0]);
});

test('skate panels: every trick name has its glyphs', async () => {
  const { GLYPH }: any = await import('../../qml/face/lettering.mjs');
  for (const n of NAMES)
    for (const ch of (plan([n], -1) as any).moments[0].word[0]) assert.ok(GLYPH[ch], `${n}: no glyph for ${ch}`);
});

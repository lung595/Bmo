// The box never pops: over a full turn, a flip, a roll, the drag, his seat and the moves that turn him, drawn on
// a canvas that only records (test/render/sweep-box.ts), nothing the box shows jumps between two poses as close
// as wanted: not its outline when a face turns into view, not the buttons or the hatch that stand out of it, not
// a face's width, the screen or the shadow. All the sweeps, and the moves' own jumps: node test/render/sweep-box.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { idleAt } from '../../qml/face/poses.mjs';
import { actOf, facePose, jumps, type Look, scan, shot, sweeps } from '../render/sweep-box.ts';

const ALL = sweeps();
function clean(names: RegExp, look: Look) {
  const list = ALL.filter((s) => names.test(s.name));
  assert.ok(list.length, 'no sweep is named ' + names);
  for (const sw of list) {
    const j = scan(sw, look).box[0];
    assert.equal(j, undefined, j && `${sw.name} (${look.size}): ${j.what} jumps by ${j.by.toFixed(2)} px at ${j.at}`);
  }
}

test('the jump finder: a step is found where it is, a fast motion is not one', () => {
  const f = (x: number) => ({ v: 400 * Math.sin(3 * x) + (x > 0.7321 ? 1 : 0) });
  const found = jumps(f, 0, 2, 20, 0.25);
  assert.equal(found.length, 1);
  assert.ok(Math.abs(found[0].at - 0.7321) < 1e-6 && Math.abs(found[0].by - 1) < 0.01);
  assert.equal(jumps((x) => ({ v: 400 * Math.sin(3 * x) }), 0, 2, 20, 0.25).length, 0);
});

test('a full turn, a flip, a roll and a tumble: nothing of the box jumps', () => {
  clean(/^(turn|flip|roll|tumble)/, { size: 'island' });
});

test('the same big, and in Spider-Verse', () => {
  clean(/^(turn|flip, facing)$/, { size: 'big' });
  clean(/^(turn|flip, facing)$/, { size: 'island', comic: true });
});

test('the drag, his seat, the dance that faces us: the outline does not jump as a side comes into view', () => {
  clean(/^(drag|sit down|busy dance|dance in|dance sway, facing)/, { size: 'island' });
});

test('the moves that turn him or flip him, the falls, the skateboard and the swap scene', () => {
  clean(/^(spin|backflip|cartwheel|fart|hey)$/, { size: 'island' });
  clean(/^(fall roll right|fall head left|skate frontside_180|swap scene)$/, { size: 'island' });
});

test('faces never overlap, are painted in one order, and the ink keeps its widths', () => {
  const widths = new Set<string>();
  for (let i = 0; i < 400; i++) {
    const o = { ...idleAt(0.5), turn: i * 0.37, flip: i * 0.23, roll: i * 0.11, fc: 0.72, shadow: 1 },
      m = shot(o, { size: 'island' });
    assert.ok(m.over < 0.01, 'a face over another at ' + i);
    assert.ok(/^(front )?(back )?(right )?(left )?(top )?(bottom )?$/.test(m.order + ' '), m.order);
    assert.ok(m.order.split(' ').length <= 3);
    widths.add(m.widths.join());
  }
  // the outline, the faces, the details: the same widths whatever the angle (the limbs' and the details' vary
  // with what shows, the box's own two are always there)
  for (const w of widths) assert.ok(w.includes('1.15') && w.includes('2.3'), w);
});

test('the lines boil with the drawings, not with the motion', () => {
  // each point's wobble, by face (and the shadow's): where the boil puts it, from where it is without
  const wobble = (o: any, seed: number) => {
    const a = shot(o, { size: 'island', boil: 0.5, seed }),
      b = shot(o, { size: 'island' });
    const of = (p: number[][], q: number[][]) => p.map((x, i) => [x[0] - q[i][0], x[1] - q[i][1]]);
    const w: Record<string, number[][]> = { shadow: of(a.shadow!, b.shadow!) };
    for (const id in b.faces) w[id] = of(a.faces[id], b.faces[id]);
    return w;
  };
  const far = (p: number[][], q: number[][]) =>
    Math.max(...p.map((w, i) => Math.hypot(w[0] - q[i][0], w[1] - q[i][1])));
  // lying on his side, his side-to-side axis upright: the shadow is the same whichever way it leans by a hair
  const lying = (roll: number) =>
    shot({ ...idleAt(0.5), turn: 0.9, roll, fc: 0.72, shadow: 1 }, { size: 'island', boil: 0.5 }).shadow!;
  const s1 = lying(Math.PI / 2 + 1e-12);
  for (const p of lying(Math.PI / 2 - 1e-12))
    assert.ok(
      s1.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-3),
      'the shadow flickers on his side',
    );
  const spin = actOf('spin'),
    flip = actOf('backflip');
  for (const pose of [
    (x: number) => ({ ...facePose({ t: x }), shadow: 1 }),
    (x: number) => ({ ...facePose({ t: 0.5 + x, x, ...spin }), shadow: 1 }),
    (x: number) => ({ ...facePose({ t: 0.5 + x, x, ...flip }), shadow: 1 }),
  ])
    for (let f = 20; f < 60; f++) {
      const a = wobble(pose(f / 60), 2),
        b = wobble(pose((f + 1) / 60), 2),
        c = wobble(pose(f / 60), 3);
      // a frame later, however far he moved: the same wobble; another drawing: its own
      for (const id in a) {
        if (b[id]) assert.ok(far(a[id], b[id]) < 1e-6, id + ' boils between two frames of one drawing, frame ' + f);
        assert.ok(far(a[id], c[id]) > 0.2, id + ' does not boil from a drawing to the next');
      }
    }
});

test("from the front his corners are his front's round ones", () => {
  // a side seen by its edge adds nothing to the outline (its ends would square the corners under his front):
  // the outline reaches as far as his front and his top do, whichever way one measures, and no farther
  const ways = Array.from({ length: 64 }, (_, i) => [Math.cos((i * Math.PI) / 32), Math.sin((i * Math.PI) / 32)]);
  const reach = (pts: number[][]) => ways.map((d) => Math.max(...pts.map((p) => p[0] * d[0] + p[1] * d[1])));
  for (const size of ['island', 'big'] as const) {
    const m = shot({ ...idleAt(0.5), turn: 0.45 }, { size });
    const round = reach([...m.faces.front, ...m.faces.top]);
    reach(m.body).forEach((x, i) => {
      assert.ok(Math.abs(x - round[i]) < 1e-6, "the outline is not his front's and his top's, " + size);
    });
  }
});

test('in profile the buttons sink flush: none shows past his edge from behind, none can be clicked', () => {
  const at = (turn: number) => shot({ ...idleAt(0.5), turn }, { size: 'island' });
  assert.equal(at(0.45).buttons, 7);
  assert.equal(at(0.45 + Math.PI).buttons, 0);
  // a little before his profile they still stand past his edge; as his front comes to its edge they are flush
  const edge = 0.45 + Math.PI / 2;
  assert.ok(Math.max(...at(edge - 0.1).keysOut) > 1, 'the buttons no longer show past his edge from the front');
  assert.ok(Math.max(...at(edge - 0.01).keysOut) < 0.05, 'the buttons still stand out as his front turns away');
  // just past it, his front away: none is drawn
  const past = at(edge + 0.03);
  assert.equal(past.buttons, 0);
  assert.equal(Math.max(...past.keysOut), 0);
});

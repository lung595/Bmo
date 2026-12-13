// The box never pops: over a full turn, a flip, a roll, the drag, his seat and the moves that turn him, drawn on
// a canvas that only records (test/render/sweep-box.ts), nothing the box shows jumps between two poses as close
// as wanted: not its outline when a face turns into view, not the buttons or the hatch that stand out of it, not
// a face's width, the screen or the shadow. All the sweeps, and the moves' own jumps: node test/render/sweep-box.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { idleAt } from '../../qml/face/poses.mjs';
import { jumps, type Look, scan, shot, sweeps } from '../render/sweep-box.ts';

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

test('his front away: the buttons are under the box, and none can be clicked', () => {
  const m = shot({ ...idleAt(0.5), turn: 0.45 + Math.PI }, { size: 'island' });
  assert.equal(m.buttons, 0);
  assert.equal(shot({ ...idleAt(0.5), turn: 0.45 }, { size: 'island' }).buttons, 7);
  // in profile, just past his front's edge, they still stand out of the outline
  const side = shot({ ...idleAt(0.5), turn: 0.45 + Math.PI / 2 + 0.03 }, { size: 'island' });
  assert.equal(side.buttons, 0);
  assert.ok(Math.max(...side.keysOut) > 2, 'the buttons show past his edge');
});

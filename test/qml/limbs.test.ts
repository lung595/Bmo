// The limbs keep their shape from one step to the next: no arm, hand, leg or foot jumps, changes length, flips its
// bend or goes over the box or under it at once, through his turns, moves, falls, dances and tricks; and none grows
// out of the face beside its socket's
// (test/render/sweep-limbs.ts drives the real Face.qml without painting; needs Qt 6's `qml`, skipped without it).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { idleAt } from '../../qml/face/poses.mjs';
import { comicScenarios, jumps, QML, scenarios, sweep, trace } from '../render/sweep-limbs.ts';

const told = (f: { kind: string; scenario: string; limb: string; t: number; v: number }[]) =>
  f
    .sort((a, b) => b.v - a.v)
    .slice(0, 12)
    .map((x) => x.kind + ' ' + x.v + ' ' + x.scenario + ' ' + x.limb + ' at ' + x.t.toFixed(3) + ' s')
    .join('\n');

test('the idle wave hands the arms no jump', () => {
  // 2400 steps a second: the wave's fastest swing (16 rad/s) is 0.007 a step, the smallest jump it had 0.03
  const dt = 1 / 2400;
  let prev = idleAt(0);
  for (let i = 1; i < 16 * 2400; i++) {
    const o = idleAt(i * dt);
    for (const arm of ['armL', 'armR'] as const)
      for (const k of ['a', 'bend', 'tilt']) {
        const now: Record<string, number> = o[arm],
          was: Record<string, number> = prev[arm];
        const d = Math.abs((now[k] || 0) - (was[k] || 0));
        assert.ok(d < 0.012, arm + '.' + k + ' jumps by ' + d.toFixed(3) + ' at ' + (i * dt).toFixed(3) + ' s');
      }
    prev = o;
  }
});

// one sweep of each kind for the tests below
const list = scenarios();
let smooth: ReturnType<typeof sweep> | undefined, held: ReturnType<typeof sweep> | undefined;
const swept = () => (smooth ??= sweep(list));
const sweptHeld = () => (held ??= sweep(comicScenarios()));

test('no limb jumps through the turns, moves, falls, dances and tricks', { skip: !QML }, async () => {
  const bad = await jumps(await swept(), list);
  assert.equal(bad.length, 0, told(bad));
});

test('Spider-Verse: no drawing paints a limb on the wrong side of the box', { skip: !QML }, async () => {
  const bad = (await sweptHeld()).filter((x) => !x.body);
  assert.equal(bad.length, 0, told(bad));
});

// an arm leaves the box through its side, a leg through the bottom: seen edge on or turned away, that face leaves
// the limb no room on the sheet, and its first stretch was painted on the face beside it (the front, most often)
test('no arm or leg grows out of the face beside its socket', { skip: !QML }, async () => {
  const bad = [...(await swept()), ...(await sweptHeld())].filter((x) => x.kind === 'socket');
  assert.equal(bad.length, 0, told(bad));
});

test('the limbs are the same at the Island size and three times bigger', { skip: !QML }, async () => {
  const names = ['turn-idle', 'act-backflip', 'groove-1', 'fall-roll-r'],
    pick = (w: number, h: number) =>
      scenarios(w, h)
        .filter((sc) => names.includes(sc.name))
        .map((sc) => ({ ...sc, name: sc.name + '-' + w }));
  const got = await trace([...pick(320, 360), ...pick(960, 1080)]);
  for (const n of names) {
    const a = got.get(n + '-320') ?? [],
      b = got.get(n + '-960') ?? [];
    assert.equal(a.length, b.length);
    assert.ok(a.length > 100);
    for (let i = 0; i < a.length; i++)
      for (const limb of ['armL', 'armR', 'legL', 'legR'] as const) {
        assert.equal(a[i][limb].z, b[i][limb].z, n + ' ' + limb + ' step ' + i);
        a[i][limb].p.forEach((q, k) => {
          const d = Math.hypot(q[0] - b[i][limb].p[k][0], q[1] - b[i][limb].p[k][1]);
          assert.ok(d < 1e-3, n + ' ' + limb + ' step ' + i + ': ' + d);
        });
      }
  }
});

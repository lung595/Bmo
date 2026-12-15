import assert from 'node:assert/strict';
import { test } from 'node:test';
import { next } from '../../qml/common/recharge.mjs';

const at = (plugged: boolean, level: number, o: { dnd?: boolean; fullscreen?: boolean; shown?: boolean } = {}) => ({
  plugged,
  level,
  threshold: 10,
  dnd: false,
  fullscreen: false,
  shown: true,
  ...o,
});
// runs the states in turn and gives the plays
const plays = (...steps: ReturnType<typeof at>[]) => {
  let st: { armed: boolean; plugged: boolean; play?: boolean } = { armed: true, plugged: steps[0].plugged };
  return steps.slice(1).map((s) => {
    st = next(st, s);
    return st.play;
  });
};

test('charger: plays on a plug-in at or under the threshold, once per discharge', () => {
  assert.deepEqual(plays(at(false, 9), at(true, 9)), [true]);
  assert.deepEqual(plays(at(false, 10), at(true, 10)), [true]);
  assert.deepEqual(plays(at(false, 30), at(true, 30)), [false]);
  // unplugged and plugged again, still low: not twice
  assert.deepEqual(plays(at(false, 8), at(true, 8), at(false, 8), at(true, 7)), [true, false, false]);
  // charged over the threshold, then a new discharge: again
  assert.deepEqual(plays(at(false, 8), at(true, 8), at(true, 40), at(false, 40), at(false, 9), at(true, 9)), [
    true,
    false,
    false,
    false,
    true,
  ]);
  // plugged in when DMS starts: nothing; no reading (0): nothing
  assert.deepEqual(plays(at(true, 5), at(true, 5)), [false]);
  assert.deepEqual(plays(at(false, 0), at(true, 0)), [false]);
});

test('charger: skipped in DND, fullscreen or with no chat on screen, and still armed after', () => {
  assert.deepEqual(plays(at(false, 5), at(true, 5, { dnd: true }), at(false, 5), at(true, 5)), [false, false, true]);
  assert.deepEqual(plays(at(false, 5), at(true, 5, { fullscreen: true })), [false]);
  assert.deepEqual(plays(at(false, 5), at(true, 5, { shown: false }), at(false, 5), at(true, 5)), [false, false, true]);
});

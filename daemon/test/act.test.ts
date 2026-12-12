// bmo_act's message, checked before it reaches the chats.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actEvent, cleanKeys } from '../src/act.ts';

test('act keys: clamped, out-of-order and bad keys dropped, at most 24', () => {
  assert.equal(cleanKeys('nope'), undefined);
  assert.equal(cleanKeys([{ t: 'x' }, null, { t: NaN }]), undefined);
  assert.deepEqual(
    cleanKeys([
      { t: 0.5, flip: 99, lift: -3, armL: 'up', mood: 'angry', evil: 1 },
      { t: 0.4, turn: 1 }, // goes back in time
      { t: 9, roll: 1 }, // past 8 s
      { t: 1, lean: -Infinity, roll: -20, mood: 'wink' },
    ]),
    [
      { t: 0.5, flip: 12.6, lift: 0 },
      { t: 1, roll: -12.6, mood: 'wink' },
    ],
  );
  assert.equal(cleanKeys(Array.from({ length: 40 }, (_, i) => ({ t: i / 10 })))!.length, 24);
});

test('act: unknown moves, moods and looks are dropped', () => {
  assert.deepEqual(actEvent({ move: 'moonwalk', mood: 'angry', look: 'noir' }), {
    type: 'act',
    move: '',
    mood: '',
    keys: undefined,
    look: undefined,
  });
  assert.deepEqual(actEvent({ move: 'backflip', mood: 'wink', look: 'spiderverse', keys: [{ t: 1, turn: 1 }] }), {
    type: 'act',
    move: 'backflip',
    mood: 'wink',
    keys: [{ t: 1, turn: 1 }],
    look: 'spiderverse',
  });
});

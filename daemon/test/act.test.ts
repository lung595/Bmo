// bmo_act's message, checked before it reaches the chats.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actEvent, cleanKeys, cleanTricks } from '../src/act.ts';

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

test('act skate: trick then the combo, unknown ones dropped, at most 5, only with move skate', () => {
  assert.equal(cleanTricks(undefined, undefined), undefined);
  assert.equal(cleanTricks('moonwalk', 'kickflip'), undefined);
  assert.deepEqual(cleanTricks('ollie', ['kickflip', 'nope', 'pivot']), ['ollie', 'kickflip', 'pivot']);
  assert.equal(cleanTricks(undefined, Array(9).fill('manual'))!.length, 5);
  assert.deepEqual(actEvent({ move: 'skate', trick: 'tre_flip' }), {
    type: 'act',
    move: 'skate',
    mood: '',
    keys: undefined,
    look: undefined,
    tricks: ['tre_flip'],
  });
  // none named: he picks one himself
  assert.equal(actEvent({ move: 'skate' }).type === 'act' && 'tricks' in actEvent({ move: 'skate' }), false);
  assert.equal('tricks' in actEvent({ move: 'spin', trick: 'kickflip' }), false);
});

// His pill (qml/pill/pill.mjs): how long it shows after his voice.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { voiceHolds } from '../../qml/pill/pill.mjs';
import { RUNNER, runQmlTest } from './qmltest.ts';

test('his pill: while he speaks, a second after, and while his turn runs 15 s for the next sentence', () => {
  assert.equal(voiceHolds(true, 60000, false), true);
  assert.equal(voiceHolds(false, 999, false), true);
  assert.equal(voiceHolds(false, 1000, false), false);
  assert.equal(voiceHolds(false, 14999, true), true);
  assert.equal(voiceHolds(false, 15000, true), false);
  // never spoke (quietAt 0): nothing to show, even while he works
  assert.equal(voiceHolds(false, Date.now(), true), false);
});

test('his pill in the closed Island: its length, his lips on his voice, Stop, a click opens the chat', {
  skip: !RUNNER,
}, () => {
  runQmlTest('tst_pill.qml');
});

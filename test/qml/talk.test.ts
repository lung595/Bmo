// Talk mode's pure parts (qml/talk/talk.mjs): a press read as a tap, a hold or not yet; the states; the sheet's
// sizes; the read time; the approval's key guard; the replies too rich for the small sheet.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  keyArmed,
  kindOf,
  next,
  plain,
  pressOutcome,
  readMs,
  SHOWN,
  sizeOf,
  voiceHolds,
} from '../../qml/talk/talk.mjs';
import { RUNNER, runQmlTest } from './qmltest.ts';

test('a press: let go before 700 ms is a tap, after it the hold ends; no release yet shows the Island once BMO has the keys', () => {
  assert.equal(pressOutcome(1000, 1120, 1080, 1120), 'tap');
  assert.equal(pressOutcome(1000, 1699, 1080, 1699), 'tap');
  assert.equal(pressOutcome(1000, 1700, 1080, 1700), 'end');
  assert.equal(pressOutcome(1000, 0, 1080, 1650), 'wait');
  assert.equal(pressOutcome(1000, 0, 1080, 1700), 'show');
  // no keyboard yet: wait, and past 1000 ms read it as a tap (the launcher), as nothing could end a hold
  assert.equal(pressOutcome(1000, 0, 0, 1800), 'wait');
  assert.equal(pressOutcome(1000, 0, 1900, 1950), 'show');
  assert.equal(pressOutcome(1000, 0, 0, 2000), 'tap');
});

test('the states: a hold, its words, the send, the reply; a tap draws nothing; Esc ends any', () => {
  const run = (events: string[]) => events.reduce((s, e) => next(s, e), 'idle');
  assert.equal(run(['press', 'show', 'release', 'heard', 'send', 'speaking', 'quiet']), 'idle');
  // a slow first sentence: the answer showed as text, then his face speaks it
  assert.equal(run(['press', 'show', 'release', 'heard', 'send', 'reply', 'speaking']), 'voice');
  assert.equal(run(['press', 'show', 'release', 'heard', 'send', 'reply']), 'reply');
  assert.equal(run(['press', 'show', 'release', 'heard', 'send', 'ask', 'answered', 'rich']), 'rich');
  assert.equal(run(['press', 'tap']), 'idle');
  assert.equal(run(['press', 'show', 'release', 'silence']), 'silence');
  assert.equal(run(['press', 'wake', 'up', 'release']), 'transcribing');
  assert.equal(run(['press', 'show', 'error', 'type']), 'review');
  // Super+Space held again in review adds to the words
  assert.equal(run(['press', 'show', 'release', 'heard', 'press']), 'pressed');
  for (const s of SHOWN) assert.equal(next(s, 'cancel'), 'idle', s);
  // an event a state does not know changes nothing
  assert.equal(next('working', 'release'), 'working');
  assert.ok(!SHOWN.includes('pressed'));
});

test("the sheet's sizes: lines grow the field and his words up to 4, command rows up to 220", () => {
  assert.deepEqual(sizeOf('listening'), [448, 92]);
  assert.deepEqual(sizeOf('review', 1), [600, 124]);
  assert.deepEqual(sizeOf('review', 4), [600, 196]);
  assert.deepEqual(sizeOf('review', 9), [600, 196]);
  assert.deepEqual(sizeOf('working', 1, 1), [600, 150]);
  assert.deepEqual(sizeOf('working', 1, 2), [600, 180]);
  assert.deepEqual(sizeOf('working', 1, 6), [600, 220]);
  // no command yet: one short block, his face's height and the margins
  assert.deepEqual(sizeOf('working', 1, 0), [600, 92]);
  assert.deepEqual(sizeOf('reply', 2), [600, 148]);
  assert.deepEqual(sizeOf('reply', 6), [600, 196]);
  assert.deepEqual(sizeOf('approval'), [640, 224]);
  assert.deepEqual(sizeOf('approval', 1, 1, true), [640, 272]);
  assert.deepEqual(sizeOf('rich'), [600, 144]);
});

test('his pill: while he speaks, a second after, and while his turn runs 15 s for the next sentence', () => {
  assert.equal(voiceHolds(true, 60000, false), true);
  assert.equal(voiceHolds(false, 999, false), true);
  assert.equal(voiceHolds(false, 1000, false), false);
  assert.equal(voiceHolds(false, 14999, true), true);
  assert.equal(voiceHolds(false, 15000, true), false);
  // never spoke (quietAt 0): nothing to show, even while he works
  assert.equal(voiceHolds(false, Date.now(), true), false);
});

test('the read time: 2.5 s and 55 ms a letter, 4 to 15 s, half again with reduced motion', () => {
  assert.equal(readMs('ok'), 4000);
  assert.equal(readMs('x'.repeat(100)), 8000);
  assert.equal(readMs('x'.repeat(1000)), 15000);
  assert.equal(readMs('x'.repeat(100), true), 12000);
  assert.equal(readMs(undefined), 4000);
});

test("an approval's Enter or Esc: not in its first 400 ms, never an auto-repeat", () => {
  assert.equal(keyArmed(1000, 1399, false), false);
  assert.equal(keyArmed(1000, 1400, false), true);
  assert.equal(keyArmed(1000, 5000, true), false);
});

test('a reply too rich for the sheet: a table, a picture, code over 4 lines, a list over 5; its gist', () => {
  const table = 'Tes disques :\n\n| Disque | Utilisé |\n|---|---|\n| nvme0n1 | 91 % |\n| sda | 12 % |';
  assert.deepEqual(kindOf(table), {
    kind: 'table',
    icon: 'table_chart',
    title: 'A table: 2 rows',
    gist: 'Tes disques :',
  });
  assert.equal(kindOf('Voilà ![chat](/tmp/cat.png)')?.kind, 'image');
  assert.equal(kindOf('```sh\na\nb\nc\nd\ne\n```')?.title, 'Code: 5 lines');
  assert.equal(kindOf('```sh\na\nb\n```'), null);
  assert.equal(kindOf('- a\n- b\n- c\n- d\n- e\n- f')?.title, 'A list: 6 items');
  assert.equal(kindOf('- a\n- b'), null);
  assert.equal(kindOf("C'est fait ! Rappel demain à 9 h."), null);
  assert.equal(plain('## **Fait** : `ls` [ici](http://x)'), 'Fait : ls ici');
});

test("the sheet in each state at its size; the review's keys; the approval's Enter waits; the pointer holds the read time; his pill", {
  skip: !RUNNER,
}, () => {
  runQmlTest('tst_talk.qml');
});

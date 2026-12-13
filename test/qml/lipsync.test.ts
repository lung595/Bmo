import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addTrack, LEAD, LEAD_HELD, mouthAt } from '../../qml/face/lipsync.mjs';
import { mix, shape } from '../../qml/face/mouth.mjs';
import { VISEMES } from '../../shared/protocol.ts';

const SHAPES = [
  [0, 'rest', 1],
  [40, 'closed', 1],
  [106, 'open', 1],
  [300, 'rest', 1],
];
const gape = (m: { up: number; dn: number } | null) => (m ? m.up + m.dn : Number.NaN);

test('the shape on at a time is ahead of its sound; nothing outside a sentence', () => {
  const tr = addTrack([], 10, SHAPES, 400, 10);
  assert.equal(mouthAt(tr, 9.5, 0), null);
  assert.equal(mouthAt(tr, 10.04 - LEAD, 0)?.name, 'closed', 'the lips are shut LEAD before the m sounds');
  assert.deepEqual(mouthAt(tr, 10.15 - LEAD, 0), shape('open', '', 1));
  assert.equal(mouthAt(tr, 10.35, 0)?.name, 'rest');
  assert.equal(mouthAt(tr, 10.6, 0), null);
});

test('he pops open and closes slowly: in-between mouths only on the way down', () => {
  const tr = addTrack([], 0, SHAPES, 400, 0);
  const open = gape(shape('open', '', 1));
  // 40 ms after the open shape's time it is fully open; 40 ms before the rest's it is already closing
  assert.equal(gape(mouthAt(tr, 0.146 - LEAD, 0)), open);
  const closing = gape(mouthAt(tr, 0.26 - LEAD, 0));
  assert.ok(closing < open * 0.9 && closing > 0, String(closing));
  // and the closure before it is not eaten: the lips are still shut at the end of the m
  assert.ok(gape(mouthAt(tr, 0.1 - LEAD, 0)) < 0.006);
});

test('sentences follow each other, each with its mood; old ones are dropped', () => {
  let tr = addTrack([], 10, SHAPES, 300, 10, 'sad');
  tr = addTrack(tr, 10.3, [[0, 'round', 1]], 300, 10.1, 'happy');
  assert.equal(mouthAt(tr, 10.35, 0)?.name, 'round');
  assert.deepEqual(mouthAt(tr, 10.15 - LEAD, 0), shape('open', 'sad', 1));
  tr = addTrack(tr, 20, [[0, 'fv', 1]], 300, 20);
  assert.equal(tr.length, 1);
});

// Spider-Verse: one mouth per drawing (1/12 s), no in-between, and the lips shut are never skipped
test('at 12 drawings a second a drawing shows one shape, and a closure that fills less of it than a vowel still shows', () => {
  const keys = [
    [0, 'wide', 1],
    [104, 'closed', 1],
    [170, 'open', 1],
    [400, 'rest', 1],
  ];
  const tr = addTrack([], 0, keys, 500, 0);
  const hold = 1 / 12;
  // the drawings cover the sound from LEAD_HELD on: wide, then the m (37 ms of it against 47 ms of the open a), then open
  const drawn = [0, 1, 2].map((n) => mouthAt(tr, n * hold - LEAD_HELD + 0.05, hold));
  assert.deepEqual(
    drawn.map((m) => m?.name),
    ['wide', 'closed', 'open'],
  );
  assert.deepEqual(drawn[2], shape('open', '', 1), 'a key shape, nothing in between');
});

test('every viseme of the protocol has a mouth, and the mood bends it', () => {
  for (const v of VISEMES)
    for (const mood of ['', 'happy', 'sad', 'sleepy']) {
      const m = shape(v, mood, 1);
      for (const k of ['rx', 'cy', 'up', 'dn', 'p', 'teeth'] as const) assert.ok(Number.isFinite(m[k]), v + ' ' + k);
    }
  assert.ok(shape('open', 'happy', 1).rx > shape('open', 'sad', 1).rx, 'a happy mouth is wider');
  assert.ok(gape(shape('open', 'sad', 1)) < gape(shape('open', 'happy', 1)), 'a sad one opens less');
  assert.ok(shape('rest', 'sad').dn < 0 && shape('rest', 'happy').dn > 0, 'the rest droops or smiles');
  assert.ok(gape(shape('open', '', 0.6)) < gape(shape('open', '', 1)), 'a quiet vowel opens less');
  // the tongue is there or not: no half tongue between two mouths
  assert.equal(mix(shape('tongue', '', 1), shape('open', '', 1), 0.4).tongue, 'up');
});

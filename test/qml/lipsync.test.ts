import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addTrack, MOUTHS, mouthAt } from '../../qml/face/lipsync.mjs';
import { VISEMES } from '../../shared/protocol.ts';

const SHAPES = [
  [0, 'rest'],
  [40, 'closed'],
  [100, 'open'],
  [200, 'rest'],
];

test('the shape on at a time, nothing outside a sentence', () => {
  const tr = addTrack([], 10, SHAPES, 300, 10);
  assert.equal(mouthAt(tr, 9.99), '');
  assert.equal(mouthAt(tr, 10.0), 'smile');
  assert.equal(mouthAt(tr, 10.05), 'closed');
  assert.equal(mouthAt(tr, 10.15), 'open');
  assert.equal(mouthAt(tr, 10.25), 'smile');
  assert.equal(mouthAt(tr, 10.3), '');
});

test('sentences follow each other; old ones are dropped', () => {
  let tr = addTrack([], 10, SHAPES, 300, 10);
  tr = addTrack(tr, 10.3, [[0, 'round']], 300, 10.1);
  assert.equal(mouthAt(tr, 10.35), 'round');
  tr = addTrack(tr, 20, [[0, 'fv']], 300, 20);
  assert.equal(tr.length, 1);
});

// Spider-Verse asks at the held drawing's time: within one drawing (1/12 s) the mouth does not change
test('at 12 drawings a second the mouth snaps', () => {
  const tr = addTrack([], 0, SHAPES, 300, 0);
  const held = (x: number) => Math.floor(x * 12) / 12;
  assert.equal(mouthAt(tr, held(0.05)), 'smile');
  assert.equal(mouthAt(tr, held(0.09)), 'closed');
  assert.equal(mouthAt(tr, 0.12), 'open');
  assert.equal(mouthAt(tr, held(0.12)), 'closed', 'still the drawing of 1/12 s');
  assert.equal(mouthAt(tr, held(0.17)), 'open');
});

test('every viseme of the protocol has a mouth', () => {
  for (const v of VISEMES) assert.ok(MOUTHS[v as keyof typeof MOUTHS], v);
});

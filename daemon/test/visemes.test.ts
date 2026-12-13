// Piper's phonemes to mouth shapes, on timings Piper gave for "Beemo is here." and "Your music is…".
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIN_MS, type Phoneme, visemes } from '../src/visemes.ts';

const BEEMO: Phoneme[] = [
  ['^', 0, 0.04],
  ['b', 0.04, 0.0464],
  ['ˈ', 0.0864, 0.0348],
  ['i', 0.1212, 0.0464],
  ['ː', 0.1676, 0.0464],
  ['m', 0.214, 0.0348],
  ['o', 0.2488, 0.0464],
  ['ʊ', 0.2952, 0.0348],
  [' ', 0.33, 0.058],
  ['ɪ', 0.388, 0.0232],
  ['z', 0.4112, 0.0813],
  [' ', 0.4925, 0.0232],
  ['h', 0.5157, 0.0464],
  ['ˈ', 0.5621, 0.058],
  ['ɪ', 0.6201, 0.0697],
  ['ɹ', 0.6898, 0.0697],
  ['.', 0.7595, 0.0464],
  ['$', 0.8059, 0.1],
];

test('a sentence: lips shut on b and on a short m, round on o, rest at both ends', () => {
  const v = visemes(BEEMO);
  assert.deepEqual(v, [
    [0, 'rest'],
    [40, 'closed'],
    [86, 'wide'],
    [214, 'closed'],
    [249, 'round'],
    [388, 'wide'],
    [690, 'round'],
    [760, 'rest'],
  ]);
});

test('shapes go forward in time, none shorter than the minimum, and h or a stress mark take what follows', () => {
  const v = visemes([
    ['^', 0, 0.04],
    ['h', 0.04, 0.06],
    ['ˈ', 0.1, 0.05],
    ['a', 0.15, 0.1],
    ['f', 0.25, 0.02],
    ['ɪ', 0.27, 0.08],
    ['v', 0.35, 0.07],
    [' ', 0.42, 0.2],
    ['p', 0.62, 0.06],
    ['ɑ', 0.68, 0.1],
    ['!', 0.78, 0.05],
  ]);
  assert.deepEqual(
    v.map((x) => x[1]),
    ['rest', 'open', 'wide', 'fv', 'rest', 'closed', 'open', 'rest'],
  );
  assert.equal(v[1][0], 40, 'the h opens the mouth for the a');
  for (let i = 1; i < v.length; i++) assert.ok(v[i][0] > v[i - 1][0]);
  for (let i = 1; i < v.length - 1; i++)
    assert.ok(v[i + 1][0] - v[i][0] >= MIN_MS || v[i][1] === 'closed', JSON.stringify(v[i]));
  // a long word gap closes the mouth, a short one keeps it
  assert.deepEqual(v[4], [420, 'rest']);
});

// CTC letter timings, as the expressive voice gives them for "Beemo fixed"
test('letters: the lips shut on b and m, round on o, f on the teeth, a pause closes the mouth', () => {
  const v = visemes(
    [
      ['b', 0.1, 0.06],
      ['e', 0.16, 0.04],
      ['e', 0.2, 0.06],
      ['m', 0.26, 0.06],
      ['o', 0.32, 0.12],
      [' ', 0.44, 0.2],
      ['f', 0.64, 0.06],
      ['i', 0.7, 0.08],
      ['x', 0.78, 0.06],
      ['e', 0.84, 0.02],
      ['d', 0.86, 0.06],
    ],
    true,
  );
  assert.deepEqual(v, [
    [0, 'rest'],
    [100, 'closed'],
    [160, 'wide'],
    [260, 'closed'],
    [320, 'round'],
    [440, 'rest'],
    [640, 'fv'],
    [700, 'wide'],
    [920, 'rest'],
  ]);
});

test('nothing to say: the mouth stays at rest', () => {
  assert.deepEqual(visemes([]), [[0, 'rest']]);
});

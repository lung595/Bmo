// Piper's phonemes (espeak IPA, each with its start and length) to the mouth shapes the face draws, the way
// cartoon lip sync does it: a handful of shapes, held long enough to read, the lips shut on m, b and p. The
// expressive voice times letters instead (CTC alignment): coarser, but the lips still shut on m, b and p on time.
import type { Viseme } from '../../shared/protocol.ts';

export type Phoneme = [ipa: string, start: number, dur: number];

// A shape per sound; 'next' takes the following sound's shape (h, a stress mark before its vowel), 'prev' keeps
// the one before (a length mark, a word gap inside a phrase)
const TABLE: Record<string, Viseme | 'next' | 'prev'> = {
  p: 'closed',
  b: 'closed',
  m: 'closed',
  f: 'fv',
  v: 'fv',
  a: 'open',
  ɑ: 'open',
  æ: 'open',
  ʌ: 'open',
  ɐ: 'open',
  ɒ: 'open',
  l: 'open',
  o: 'round',
  ɔ: 'round',
  u: 'round',
  ʊ: 'round',
  w: 'round',
  ɹ: 'round',
  r: 'round',
  ɚ: 'round',
  ɝ: 'round',
  ʃ: 'round',
  ʒ: 'round',
  y: 'round',
  ø: 'round',
  œ: 'round',
  h: 'next',
  ʔ: 'next',
  ˈ: 'next',
  ˌ: 'next',
  ː: 'prev',
  ' ': 'prev',
};
// A letter's usual shape (the expressive voice); any other letter is wide, like most consonants
const LETTERS: Record<string, Viseme | 'next' | 'prev'> = {
  m: 'closed',
  b: 'closed',
  p: 'closed',
  f: 'fv',
  v: 'fv',
  a: 'open',
  l: 'open',
  o: 'round',
  u: 'round',
  w: 'round',
  r: 'round',
  q: 'round',
  h: 'next',
  "'": 'prev',
  ' ': 'prev',
};
const REST = /^[\^$_.,!?;:…—–-]+$/;
// a word gap this long is a pause: the mouth closes
const PAUSE = 0.12;
// a shape shorter than this is merged into its neighbour, so the mouth does not flicker; the lips shutting on
// m, b and p are kept however short, they are what makes speech read
export const MIN_MS = 45;

function shapeOf(ipa: string, letters: boolean): Viseme | 'next' | 'prev' {
  if (letters) return LETTERS[ipa.toLowerCase()] ?? 'wide';
  if (REST.test(ipa)) return 'rest';
  return TABLE[ipa] ?? TABLE[ipa.normalize('NFD')[0]] ?? 'wide';
}

// One sentence's shapes: [ms from the start of its sound, shape], starting and ending at rest; letters: the
// marks are letters, not phonemes
export function visemes(phonemes: Phoneme[], letters = false): [number, Viseme][] {
  const raw: [number, Viseme | 'next' | 'prev'][] = phonemes.map(([ipa, start, dur]) => [
    Math.round(start * 1000),
    ipa === ' ' && dur >= PAUSE ? 'rest' : shapeOf(ipa, letters),
  ]);
  for (let i = raw.length - 2; i >= 0; i--) if (raw[i][1] === 'next') raw[i][1] = raw[i + 1][1];
  let last: Viseme = 'rest';
  const out: [number, Viseme][] = [];
  for (const [ms, s] of raw) {
    const v: Viseme = s === 'next' || s === 'prev' ? last : s;
    last = v;
    if (out.length && out[out.length - 1][1] === v) continue;
    out.push([ms, v]);
  }
  // a short shape takes its neighbour's (the one before, else the one after)
  for (let i = 1; i < out.length - 1; ) {
    if (out[i + 1][0] - out[i][0] >= MIN_MS || out[i][1] === 'closed') {
      i++;
      continue;
    }
    out.splice(i, 1);
    if (out[i - 1][1] === out[i]?.[1]) out.splice(i, 1);
  }
  if (!out.length || out[0][0] > 0) out.unshift([0, 'rest']);
  if (out[out.length - 1][1] !== 'rest') {
    const end = phonemes.length ? phonemes[phonemes.length - 1][1] + phonemes[phonemes.length - 1][2] : 0;
    out.push([Math.round(end * 1000), 'rest']);
  }
  return out;
}

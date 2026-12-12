// The tempo estimator on made-up music: click tracks and drum beats at 80, 110, 128 and 150 BPM, a beat not at
// the start, half and double time, a calm song against a wild one, and silence.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimateTempo } from '../src/tempo.ts';

const RATE = 11025;

// a seeded noise, so a test always hears the same thing
function noise(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 2 ** 31 - 1;
  };
}

// six seconds of clicks on each beat, the first one at offset seconds
function clicks(bpm: number, offset: number, seconds = 6) {
  const x = new Float32Array(RATE * seconds),
    p = 60 / bpm;
  for (let t = offset; t < seconds; t += p) {
    const i0 = Math.round(t * RATE);
    for (let i = 0; i < 40 && i0 + i < x.length; i++) x[i0 + i] = 0.6 * Math.exp(-i / 8) * (i % 2 ? 1 : -1);
  }
  return x;
}

// a drum beat: a kick on each beat, a snare on 2 and 4, hi-hats on the eighths, a bass line, some noise
function beat(bpm: number, offset: number, seconds = 6, seed = 1) {
  const x = new Float32Array(RATE * seconds),
    p = 60 / bpm,
    rnd = noise(seed);
  const add = (t: number, len: number, f: (i: number) => number) => {
    const i0 = Math.round(t * RATE);
    for (let i = 0; i < len * RATE && i0 + i < x.length; i++) if (i0 + i >= 0) x[i0 + i] += f(i);
  };
  for (let n = -1, t = offset - p; t < seconds; n++, t += p) {
    add(
      t,
      0.18,
      (i) => 0.7 * Math.exp(-i / (0.05 * RATE)) * Math.sin(2 * Math.PI * (55 + 60 * Math.exp(-i / 300)) * (i / RATE)),
    );
    if (n % 2 === 0) add(t, 0.12, (i) => 0.35 * Math.exp(-i / (0.03 * RATE)) * rnd());
    for (const h of [0, 0.5]) add(t + h * p, 0.04, (i) => 0.3 * Math.exp(-i / 90) * rnd());
    add(t, p, (i) => 0.12 * Math.sin(2 * Math.PI * [55, 65, 73, 49][(n + 4) % 4] * (i / RATE)));
  }
  for (let i = 0; i < x.length; i++) x[i] += 0.01 * rnd();
  return x;
}

// a calm song: soft chords that swell on each bar, a gentle tap on the beat
function calm(bpm: number, seconds = 6) {
  const x = new Float32Array(RATE * seconds),
    p = 60 / bpm;
  for (let i = 0; i < x.length; i++) {
    const t = i / RATE,
      bar = (t % (4 * p)) / (4 * p);
    x[i] =
      (0.15 *
        Math.min(1, bar * 6) *
        (Math.sin(2 * Math.PI * 220 * t) + Math.sin(2 * Math.PI * 277 * t) + 0.7 * Math.sin(2 * Math.PI * 330 * t))) /
      3;
  }
  // a soft low thump on each beat
  for (let b = 0.1; b < seconds; b += p) {
    const i0 = Math.round(b * RATE);
    for (let i = 0; i < 0.12 * RATE && i0 + i < x.length; i++)
      x[i0 + i] += 0.12 * Math.exp(-i / (0.03 * RATE)) * Math.sin(2 * Math.PI * 90 * (i / RATE));
  }
  return x;
}

// the phase error in seconds, the short way round the period
function phaseErr(got: number, want: number, bpm: number) {
  const p = 60 / bpm,
    d = (((got - want) % p) + p) % p;
  return Math.min(d, p - d);
}

for (const bpm of [80, 110, 128, 150]) {
  test(`clicks at ${bpm} BPM: the tempo and the beat`, () => {
    const t = estimateTempo(clicks(bpm, 0.137), RATE);
    assert.ok(t, 'a tempo');
    assert.ok(Math.abs(t.bpm - bpm) < 0.5, `${t.bpm} for ${bpm}`);
    assert.ok(phaseErr(t.offset, 0.137, bpm) < 0.02, `offset ${t.offset} for 0.137`);
    assert.ok(t.offset >= 0 && t.offset < 60 / bpm);
  });
  test(`a drum beat at ${bpm} BPM: neither half nor double time`, () => {
    const off = 0.05 + (bpm % 7) * 0.03;
    const t = estimateTempo(beat(bpm, off, 6, bpm), RATE);
    assert.ok(t, 'a tempo');
    assert.ok(Math.abs(t.bpm - bpm) < 0.6, `${t.bpm} for ${bpm}`);
    assert.ok(phaseErr(t.offset, off, bpm) < 0.025, `offset ${t.offset.toFixed(3)} for ${off.toFixed(3)}`);
  });
}

test('a tempo between whole numbers is kept as it is', () => {
  const t = estimateTempo(clicks(123.5, 0.2), RATE);
  assert.ok(t && Math.abs(t.bpm - 123.5) < 0.3, String(t?.bpm));
});

test('a calm song dances smaller than a wild one', () => {
  const soft = estimateTempo(calm(76), RATE),
    wild = estimateTempo(beat(128, 0.1), RATE);
  assert.ok(soft && wild);
  assert.ok(soft.energy < 0.45, 'calm ' + soft.energy);
  assert.ok(wild.energy > 0.55, 'wild ' + wild.energy);
});

test('silence has no tempo; too short neither', () => {
  assert.equal(estimateTempo(new Float32Array(RATE * 6), RATE), null);
  assert.equal(estimateTempo(clicks(110, 0, 1), RATE), null);
});

test('it is quick: six seconds analysed in well under a second', () => {
  const x = beat(110, 0.1),
    t0 = performance.now();
  estimateTempo(x, RATE);
  assert.ok(performance.now() - t0 < 500);
});

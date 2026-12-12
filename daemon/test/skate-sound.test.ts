import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PEAK } from '../src/fart.ts';
import { cleanEvents, render } from '../src/skate-sound.ts';

test('skate sound: bad events dropped, a ride as long as its events, never louder than PEAK', () => {
  assert.deepEqual(cleanEvents('x'), []);
  assert.deepEqual(
    cleanEvents([
      [0, 'roll', 1, 1],
      [-1, 'pop'],
      [1, 'boom'],
      [2, 'land', 0, 9],
      [99, 'pop'],
      'x',
      [1, 'roll', 50, 0.5],
    ]),
    [
      [0, 'roll', 1, 1],
      [2, 'land', 0, 1],
      [1, 'roll', 4, 0.5],
    ],
  );
  const ev = cleanEvents([
    [0, 'roll', 1.05, 1],
    [1.75, 'pop', 0, 1],
    [2.3, 'land', 0, 1],
    [3, 'clatter', 0, 1],
    [3.3, 'thud', 0, 1],
  ]);
  const a = render(ev, 1),
    b = render(ev, 2);
  assert.notDeepEqual(a, b);
  const secs = (a.length - 44) / 2 / a.readUInt32LE(24);
  assert.ok(secs > 3.3 && secs < 4.2, String(secs));
  let peak = 0;
  for (let i = 44; i < a.length; i += 2) peak = Math.max(peak, Math.abs(a.readInt16LE(i)));
  assert.ok(peak > 0.25 * 32767 && peak <= PEAK * 32767 + 1, String(peak));
});

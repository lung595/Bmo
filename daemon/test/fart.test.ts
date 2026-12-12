import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PEAK, render } from '../src/fart.ts';

test('fart: two renders differ, 0.4-1.2 s, never louder than PEAK', () => {
  const a = render(1),
    b = render(2);
  assert.notDeepEqual(a, b);
  for (const w of [a, b, render(3), render(4)]) {
    const secs = (w.length - 44) / 2 / w.readUInt32LE(24);
    assert.ok(secs >= 0.4 && secs <= 1.2, String(secs));
    let peak = 0;
    for (let i = 44; i < w.length; i += 2) peak = Math.max(peak, Math.abs(w.readInt16LE(i)));
    assert.ok(peak > 0.25 * 32767 && peak <= PEAK * 32767 + 1, String(peak));
  }
});

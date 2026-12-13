// The daemon's own bmo-pc: a server that died is started again at the next call
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { PcTools } from '../src/providers/pc-tools.ts';

test('a bmo-pc that died is started again at the next call', async () => {
  const pc = new PcTools(new URL('./pc-fake.ts', import.meta.url).pathname);
  try {
    assert.deepEqual(await pc.call('ping', {}), { ok: true, text: 'pong' });
    await pc.call('die', {});
    await wait(500);
    assert.deepEqual(await pc.call('ping', {}), { ok: true, text: 'pong' });
  } finally {
    pc.close();
  }
});

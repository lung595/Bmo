// A client's hello: the events it reads and how much history its welcome brings; a client that says nothing gets
// everything, as before hello.
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { startDaemon } from './fakes.ts';

const msg = (role: 'user' | 'bmo', text: string, at: number) => ({ role, text, at, tools: [] });

test('hello: topics filter the welcome and the broadcasts, history is all, the last exchange or none', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-hello-'));
  await writeFile(
    join(dir, 'history.json'),
    JSON.stringify({
      v: 2,
      session: 's',
      history: [msg('user', 'un', 1), msg('bmo', 'one', 2), msg('user', 'deux', 3), msg('bmo', 'two', 4)],
    }),
  );
  const d = await startDaemon({ dir });
  try {
    const all = await d.client();
    const last = await d.client();
    last.send({ type: 'hello', history: 'last' });
    const tool = await d.client();
    tool.send({ type: 'hello', topics: ['override'], history: 'none' });
    const page = await d.client();
    page.send({ type: 'hello', topics: ['config', 'history'], history: 'none' });

    assert.deepEqual(
      (await all.next('history')).messages.map((m: { text: string }) => m.text),
      ['un', 'one', 'deux', 'two'],
    );
    assert.deepEqual(
      (await last.next('history')).messages.map((m: { text: string }) => m.text),
      ['deux', 'two'],
    );
    const h = await page.next('history');
    assert.deepEqual(h.messages, []);
    assert.equal(h.busy, false);
    await page.next('config');
    // a broadcast reaches only the clients that read it
    all.send({ type: 'override', key: 'volume', value: '40' });
    assert.equal((await tool.next('override')).value, '40');
    await last.next('override');
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(
      tool.evs.map((e) => e.type),
      ['override'],
    );
    assert.equal(
      page.evs.some((e) => e.type === 'override' || e.type === 'trust'),
      false,
    );
    for (const c of [all, last, tool, page]) c.end();
  } finally {
    await d.stop();
  }
});

// Self-check of the ask relay: a tool asks through the daemon, the Island answers.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';

test('a tool asks, the Island sees it and answers', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-a-'));
  // dms is called to open the Island: a fake that only notes how
  await writeFile(join(dir, 'dms'), '#!/bin/sh\necho "$@" >> "$(dirname "$0")/dms.log"\n');
  await chmod(join(dir, 'dms'), 0o755);
  const env = {
    ...process.env,
    PATH: dir + ':' + process.env.PATH,
    XDG_RUNTIME_DIR: dir,
    // the brains' settings and caches in the test's folder, and no models.dev fetch
    XDG_CONFIG_HOME: dir,
    XDG_CACHE_HOME: dir,
    BMO_MODELS_DEV_URL: 'http://127.0.0.1:9/none',
    BMO_HISTORY: join(dir, 'history.json'),
  };
  const d = spawn(process.execPath, [join(import.meta.dirname, '../src/main.ts'), '--serve'], {
    env,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  await new Promise((r) => d.stderr!.once('data', r));
  try {
    process.env.XDG_RUNTIME_DIR = dir;
    const { askIsland } = await import('../../mcp/src/island.ts');
    const island = createConnection(join(dir, 'heybmo.sock')).on('error', () => {});
    const seen: any[] = [];
    createInterface({ input: island }).on('line', (l) => {
      const e = JSON.parse(l);
      seen.push(e);
      if (e.type === 'ask') island.write(JSON.stringify({ type: 'answer', id: e.id, yes: e.detail === 'ls' }) + '\n');
    });
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(await askIsland('Bmo wants to run a command', 'ls'), true);
    assert.equal(await askIsland('Bmo wants to run a command', 'rm -rf ~'), false);
    await new Promise((r) => setTimeout(r, 400)); // the last "answered" is still on its way
    assert.equal(seen.filter((e) => e.type === 'answered').length, 2);
    // each ask opens the Island through the plugin's IPC target
    assert.deepEqual((await readFile(join(dir, 'dms.log'), 'utf8')).trim().split('\n'), [
      'ipc call heybmo show',
      'ipc call heybmo show',
    ]);
    // nobody answers: no after the wait
    island.destroy();
    assert.equal(await askIsland('x', 'y', 300), false);
  } finally {
    d.kill();
    await new Promise((r) => d.once('exit', r));
  }
  // no daemon: null, so the caller falls back to a notification
  assert.equal(await (await import('../../mcp/src/island.ts')).askIsland('x', 'y', 300), null);
});

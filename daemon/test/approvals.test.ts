// Self-check of the ask relay: a tool asks through the daemon, the Island answers.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createConnection, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { Approvals } from '../src/approvals.ts';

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
    const { openIsland } = await import('../../mcp/src/island.ts');
    const askIsland = async (title: string, detail: string, ms?: number) => {
      const io = (await openIsland({ title, detail }, ms))!;
      const yes = await io.ask();
      io.close();
      return yes;
    };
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
    // nobody answers: null after the wait, not a no
    island.destroy();
    assert.equal(await askIsland('x', 'y', 300), null);
  } finally {
    d.kill();
    await new Promise((r) => d.once('exit', r));
  }
  // no daemon: null, so the caller falls back to a notification
  assert.equal(await (await import('../../mcp/src/island.ts')).openIsland({ title: 'x', detail: 'y' }, 300), null);
});

test('a failed call BMO makes again in the same turn with success reads fixed; another failed call stays failed', () => {
  const evs: any[] = [];
  const a = new Approvals((e) => evs.push(e));
  const tool = {} as Socket;
  const row = (id: string, detail: string, code: number, failed?: string) => {
    a.run({ id, title: 'Bmo called DMS', detail, kind: 'shell' }, tool);
    a.ran(id, code, tool, failed);
  };
  // Sands off: its start says Target not found; the add the small model tried says No timer
  row('1', "dms ipc call smartTimer start '1 min thé'", 1, 'Target not found');
  row('2', 'dms ipc call smartTimer add 30', 1, 'No timer');
  // Sands on again: the start, with other words, works
  row('3', "dms ipc call smartTimer start '59 s thé'", 0);
  assert.deepEqual(
    a.cmds.map((c) => [c.id, c.failed, c.fixed]),
    [
      ['1', 'Target not found', true],
      ['2', 'No timer', undefined],
      ['3', undefined, undefined],
    ],
  );
  // the chat hears the row again, fixed
  assert.ok(evs.some((e) => e.type === 'cmd' && e.cmd.id === '1' && e.cmd.fixed === true));
  // a command that failed and runs again the same way, then works: fixed too
  row('4', 'ls /nope', 2, 'exit 2');
  row('5', 'ls /nope', 0);
  assert.equal(a.cmds.find((c) => c.id === '4')?.fixed, true);
});

test("a run's Stop reaches its tool, output from another tool is ignored, a gone tool's asks are denied", async () => {
  // dms opens the Island on an ask: a fake that does nothing, never the real one
  const dir = await mkdtemp(join(tmpdir(), 'bmo-a-'));
  await writeFile(join(dir, 'dms'), '#!/bin/sh\n');
  await chmod(join(dir, 'dms'), 0o755);
  const path = process.env.PATH;
  process.env.PATH = dir + ':' + path;
  try {
    const evs: any[] = [];
    const a = new Approvals((e) => evs.push(e));
    const tool = () => {
      const lines: any[] = [];
      return { lines, socket: { write: (l: string) => lines.push(JSON.parse(l)) } as unknown as Socket };
    };
    const A = tool(),
      B = tool();
    a.run({ id: 'r1', title: 'Bmo ran a command', detail: 'journalctl -f', kind: 'shell' }, A.socket);
    a.out('r1', 'x', B.socket);
    assert.equal(a.cmds[0].out, '');
    a.ran('r1', 0, B.socket);
    assert.equal(a.cmds[0].state, 'running');
    a.stop('r1');
    assert.deepEqual(A.lines.at(-1), { type: 'stop', id: 'r1' });
    assert.equal(B.lines.length, 0);
    a.ask({ id: 'a1', title: 'Bmo wants to run a command', detail: 'ls' }, A.socket);
    a.drop(A.socket);
    assert.ok(evs.some((e) => e.type === 'answered' && e.id === 'a1'));
    assert.deepEqual(
      a.cmds.map((c) => [c.id, c.state]),
      [
        ['r1', 'done'],
        ['a1', 'denied'],
      ],
    );
  } finally {
    process.env.PATH = path;
  }
});

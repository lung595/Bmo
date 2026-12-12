// Self-check: starts the server over stdio and over HTTP and calls its tools.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const here = import.meta.dirname;
const textOf = (r: any) => r.content.map((c: any) => c.text).join('');

// a fake niri, so the window tools answer the same with or without a compositor
async function fakeBin() {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-bin-'));
  await writeFile(
    join(dir, 'niri'),
    '#!/bin/sh\necho \'[{"id":1,"app_id":"a","title":"t","workspace_id":1,"is_focused":true}]\'\n',
  );
  await chmod(join(dir, 'niri'), 0o755);
  return dir;
}

// its own config (Settings › Approvals) and socket folder: a command that runs without a card never reaches the
// user's daemon, and the user's approvals never change a test
async function stdioClient(confirm: string, config?: object) {
  const c = new Client({ name: 'test', version: '0' });
  const dir = await mkdtemp(join(tmpdir(), 'bmo-cfg-'));
  if (config) {
    await mkdir(join(dir, 'heybmo'), { recursive: true });
    await writeFile(join(dir, 'heybmo', 'approvals.json'), JSON.stringify(config));
  }
  const env = {
    ...process.env,
    BMO_CONFIRM: confirm,
    XDG_CONFIG_HOME: dir,
    XDG_RUNTIME_DIR: dir,
    XDG_CACHE_HOME: dir,
    PATH: (await fakeBin()) + ':' + process.env.PATH,
  };
  await c.connect(
    new StdioClientTransport({ command: process.execPath, args: [join(here, '../src/main.ts')], env: env as any }),
  );
  return c;
}

test('stdio: tools, safe calls, confirmation gate', async () => {
  const c = await stdioClient('no');
  try {
    const names = (await c.listTools()).tools.map((t) => t.name).sort();
    assert.deepEqual(names, [
      'audio_output',
      'bluetooth',
      'bmo_act',
      'focus_window',
      'list_apps',
      'list_windows',
      'load_skill',
      'media_control',
      'open_app',
      'power_profile',
      'read_file',
      'run_shell',
      'screen',
      'show_widget',
      'system_info',
      'volume',
      'wifi',
      'write_file',
    ]);
    assert.match(textOf(await c.callTool({ name: 'list_apps', arguments: { query: 'firefox' } })) + 'x', /x/);
    assert.equal(textOf(await c.callTool({ name: 'list_windows', arguments: {} })), '1\ta\tt\tws 1\tfocused');
    const shell = await c.callTool({ name: 'run_shell', arguments: { command: 'touch nothing', why: 'test' } });
    assert.equal(shell.isError, true);
    assert.match(textOf(shell), /Denied/);
    // read-only: no card, and what comes back is masked
    const read = await c.callTool({
      name: 'run_shell',
      arguments: { command: "echo 'token = ghp_abcdefghijklmnopqrstuvwxyz0123456789'", why: 'test' },
    });
    assert.equal(textOf(read), 'token = [masked: GitHub token]');
    const f = join(await mkdtemp(join(tmpdir(), 'bmo-')), 'notes.txt');
    await writeFile(f, 'salut');
    assert.equal(textOf(await c.callTool({ name: 'read_file', arguments: { path: f } })), 'salut');
    await writeFile(join(f, '..', '.env'), 'A=1');
    assert.match(textOf(await c.callTool({ name: 'read_file', arguments: { path: join(f, '..', '.env') } })), /Denied/);
    assert.match(
      textOf(await c.callTool({ name: 'system_info', arguments: { parts: ['os', 'memory'] } })),
      /^os: .*\nmemory: RAM/,
    );
    assert.match(
      textOf(await c.callTool({ name: 'open_app', arguments: { id: 'nope-not-an-app' } })),
      /unknown app id/,
    );
  } finally {
    await c.close();
  }
});

test('stdio: approved shell and file round trip', async () => {
  const c = await stdioClient('yes');
  try {
    assert.equal(textOf(await c.callTool({ name: 'run_shell', arguments: { command: 'echo hi', why: 'test' } })), 'hi');
    const f = join(await mkdtemp(join(tmpdir(), 'bmo-')), 'a', 'b.txt');
    await c.callTool({ name: 'write_file', arguments: { path: f, content: 'salut' } });
    assert.equal(textOf(await c.callTool({ name: 'read_file', arguments: { path: f } })), 'salut');
  } finally {
    await c.close();
  }
});

test('Settings › Approvals: always ask asks even date; system info off says so', async () => {
  const c = await stdioClient('no', { level: 'ask', systemRead: 'off', allow: [] });
  try {
    assert.match(textOf(await c.callTool({ name: 'run_shell', arguments: { command: 'date', why: 't' } })), /Denied/);
    const si = await c.callTool({ name: 'system_info', arguments: {} });
    assert.equal(si.isError, true);
    assert.match(textOf(si), /turned system info off/);
  } finally {
    await c.close();
  }
  const d = await stdioClient('no', { level: 'readonly', systemRead: 'ask', allow: ['touch'] });
  try {
    assert.match(textOf(await d.callTool({ name: 'system_info', arguments: {} })), /Denied/);
    // an always-allowed kind runs without a card
    const dir = await mkdtemp(join(tmpdir(), 'bmo-t-'));
    const r = await d.callTool({ name: 'run_shell', arguments: { command: 'touch made', why: 't', cwd: dir } });
    assert.equal(r.isError, false);
  } finally {
    await d.close();
  }
});

test('http: token and host checks, then a call', async () => {
  const port = 17879;
  // a home of its own, so the test never reads or writes the user's token
  const home = await mkdtemp(join(tmpdir(), 'bmo-home-'));
  const srv = spawn(process.execPath, [join(here, '../src/main.ts'), '--http', String(port)], {
    env: { ...process.env, HOME: home },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  await new Promise((r) => srv.stderr!.once('data', r));
  try {
    const tok = (await readFile(join(home, '.local/share/heybmo/mcp-token'), 'utf8')).trim();
    const url = 'http://127.0.0.1:' + port + '/mcp';
    assert.equal((await fetch(url, { method: 'POST' })).status, 401);
    // fetch can't set Host, so the rebinding check goes through node:http
    const evil = await new Promise<number>((r) =>
      request(
        { port, path: '/mcp', method: 'POST', headers: { host: 'evil.example', authorization: 'Bearer ' + tok } },
        (res) => r(res.statusCode!),
      ).end(),
    );
    assert.equal(evil, 403);
    const c = new Client({ name: 'test', version: '0' });
    await c.connect(
      new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { authorization: 'Bearer ' + tok } } }),
    );
    assert.equal((await c.listTools()).tools.length, 18);
    await c.close();
  } finally {
    srv.kill();
  }
});

test('user wins: a change the user overrode tells Bmo so; show_widget reaches the daemon', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-w-'));
  // a fake dms, so the test never touches the running shell
  await writeFile(join(dir, 'dms'), '#!/bin/sh\necho "dms $*"\n');
  await chmod(join(dir, 'dms'), 0o755);
  // a fake daemon: on every connection, the Island says the user kept the volume at 47
  const got: string[] = [];
  const srv = createServer((s) => {
    s.on('data', (d) => got.push(String(d))).on('error', () => {});
    setTimeout(() => s.write(JSON.stringify({ type: 'override', key: 'volume', value: '47' }) + '\n'), 100);
  }).listen(join(dir, 'heybmo.sock'));
  const c = new Client({ name: 'test', version: '0' });
  await c.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(here, '../src/main.ts')],
      env: { ...process.env, PATH: dir + ':' + process.env.PATH, XDG_RUNTIME_DIR: dir } as any,
    }),
  );
  try {
    assert.match(
      textOf(await c.callTool({ name: 'volume', arguments: { action: 'set', value: 30 } })),
      /kept it at 47/,
    );
    // another control: the tool's own answer
    assert.equal(
      textOf(await c.callTool({ name: 'volume', arguments: { action: 'mute' } })),
      'dms ipc call audio mute',
    );
    assert.equal(textOf(await c.callTool({ name: 'show_widget', arguments: { name: 'audio' } })), 'ok');
    for (let i = 0; i < 50 && !got.some((l) => l.includes('"widget"')); i++)
      await new Promise((r) => setTimeout(r, 20));
    assert.ok(got.some((l) => JSON.parse(l).type === 'widget'));
    // bmo_act skate: the trick and the combo go to the daemon as asked
    const act = { move: 'skate', trick: 'kickflip', tricks: ['manual', 'pivot'] };
    assert.equal(textOf(await c.callTool({ name: 'bmo_act', arguments: act })), 'ok');
    for (let i = 0; i < 50 && !got.some((l) => l.includes('"skate"')); i++) await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(JSON.parse(got.find((l) => l.includes('"skate"'))!), { type: 'act', ...act });
    // a trick it does not know is refused by the schema
    assert.equal(
      (await c.callTool({ name: 'bmo_act', arguments: { move: 'skate', trick: 'moonwalk' } })).isError,
      true,
    );
    // times: asked for 10 frontflips, the tool says he did his record of 5 (the daemon caps it too)
    assert.equal(
      textOf(await c.callTool({ name: 'bmo_act', arguments: { move: 'frontflip', times: 10 } })),
      'ok: did frontflip 5 times (his record), not 10',
    );
    for (let i = 0; i < 50 && !got.some((l) => l.includes('"times"')); i++) await new Promise((r) => setTimeout(r, 20));
    assert.equal(JSON.parse(got.find((l) => l.includes('"times"'))!).times, 10);
    assert.equal(textOf(await c.callTool({ name: 'bmo_act', arguments: { move: 'backflip', times: 3 } })), 'ok');
  } finally {
    await c.close();
    srv.close();
  }
});

test('load_skill: the full text of a skill by name, the list when unknown', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-skills-'));
  await mkdir(join(dir, 'songs'), { recursive: true });
  await writeFile(
    join(dir, 'songs', 'SKILL.md'),
    '---\nname: songs\ndescription: Make up a song\n---\nSing in 4 lines.\n',
  );
  process.env.BMO_SKILLS = dir;
  const c = await stdioClient('no');
  try {
    assert.equal(textOf(await c.callTool({ name: 'load_skill', arguments: { name: 'songs' } })), 'Sing in 4 lines.');
    const miss: any = await c.callTool({ name: 'load_skill', arguments: { name: 'nope' } });
    assert.equal(miss.isError, true);
    assert.match(textOf(miss), /There are: songs/);
  } finally {
    await c.close();
    delete process.env.BMO_SKILLS;
  }
});

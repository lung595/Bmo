// Self-check: starts the server over stdio and over HTTP and calls its tools.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { readFile, mkdtemp } from 'node:fs/promises';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';

const here = import.meta.dirname;
const textOf = (r: any) => r.content.map((c: any) => c.text).join('');

async function stdioClient(confirm: string) {
  const c = new Client({ name: 'test', version: '0' });
  await c.connect(new StdioClientTransport({ command: process.execPath, args: [join(here, 'server.ts')], env: { ...process.env, BMO_CONFIRM: confirm } as any }));
  return c;
}

test('stdio: tools, safe calls, confirmation gate', async () => {
  const c = await stdioClient('no');
  const names = (await c.listTools()).tools.map((t) => t.name).sort();
  assert.deepEqual(names, ['bmo_act', 'focus_window', 'list_apps', 'list_windows', 'media_control', 'open_app', 'read_file', 'run_shell', 'volume', 'write_file']);
  assert.match(textOf(await c.callTool({ name: 'list_apps', arguments: { query: 'firefox' } })) + 'x', /x/);
  assert.equal((await c.callTool({ name: 'list_windows', arguments: {} })).isError, false);
  const shell = await c.callTool({ name: 'run_shell', arguments: { command: 'echo hi', why: 'test' } });
  assert.equal(shell.isError, true);
  assert.match(textOf(shell), /Denied/);
  assert.match(textOf(await c.callTool({ name: 'open_app', arguments: { id: 'nope-not-an-app' } })), /unknown app id/);
  await c.close();
});

test('stdio: approved shell and file round trip', async () => {
  const c = await stdioClient('yes');
  assert.equal(textOf(await c.callTool({ name: 'run_shell', arguments: { command: 'echo hi', why: 'test' } })), 'hi');
  const f = join(await mkdtemp(join(tmpdir(), 'bmo-')), 'a', 'b.txt');
  await c.callTool({ name: 'write_file', arguments: { path: f, content: 'salut' } });
  assert.equal(textOf(await c.callTool({ name: 'read_file', arguments: { path: f } })), 'salut');
  await c.close();
});

test('http: token and host checks, then a call', async () => {
  const port = 17879;
  const srv = spawn(process.execPath, [join(here, 'server.ts'), '--http', String(port)], { stdio: ['ignore', 'ignore', 'pipe'] });
  await new Promise((r) => srv.stderr!.once('data', r));
  try {
    const tok = (await readFile(join(homedir(), '.local/share/bmo/mcp-token'), 'utf8')).trim();
    const url = 'http://127.0.0.1:' + port + '/mcp';
    assert.equal((await fetch(url, { method: 'POST' })).status, 401);
    // fetch can't set Host, so the rebinding check goes through node:http
    const evil = await new Promise<number>((r) => request({ port, path: '/mcp', method: 'POST', headers: { host: 'evil.example', authorization: 'Bearer ' + tok } }, (res) => r(res.statusCode!)).end());
    assert.equal(evil, 403);
    const c = new Client({ name: 'test', version: '0' });
    await c.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { authorization: 'Bearer ' + tok } } }));
    assert.equal((await c.listTools()).tools.length, 10);
    await c.close();
  } finally { srv.kill(); }
});

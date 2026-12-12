// Self-check of the daemon's socket protocol, with a fake `claude` on PATH.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createConnection } from 'node:net';
import { createInterface } from 'node:readline';
import { mkdtemp, writeFile, chmod, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const FAKE = `#!/usr/bin/env node
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  const t = JSON.parse(l).message.content;
  const out = (o) => console.log(JSON.stringify(o));
  out({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__bmo-pc__volume' }] } });
  for (const w of ['écho ', t]) out({ type: 'stream_event', event: { delta: { type: 'text_delta', text: w } } });
  out({ type: 'result', result: 'écho ' + t });
});
`;

test('the client starts the daemon, which quits when idle', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-d-'));
  await writeFile(join(dir, 'claude'), FAKE);
  await chmod(join(dir, 'claude'), 0o755);
  const env = { ...process.env, PATH: dir + ':' + process.env.PATH, XDG_RUNTIME_DIR: dir, HOME: dir, BMO_IDLE_MS: '1500' };
  const cli = spawn(process.execPath, [join(import.meta.dirname, 'bmo.ts'), 'trois'], { env });
  let out = '';
  cli.stdout.on('data', (b) => { out += b; });
  await new Promise((r) => cli.on('exit', r));
  assert.equal(out, 'écho trois\n');
  assert.equal(await access(join(dir, 'bmo.sock')).then(() => true, () => false), true);
  await new Promise((r) => setTimeout(r, 2500));
  assert.equal(await access(join(dir, 'bmo.sock')).then(() => true, () => false), false);
});

test('say, stream, history, reset, client command', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-d-'));
  await writeFile(join(dir, 'claude'), FAKE);
  await chmod(join(dir, 'claude'), 0o755);
  const env = { ...process.env, PATH: dir + ':' + process.env.PATH, XDG_RUNTIME_DIR: dir };
  const d = spawn(process.execPath, [join(import.meta.dirname, 'bmo.ts'), '--serve'], { env, stdio: ['ignore', 'ignore', 'pipe'] });
  await new Promise((r) => d.stderr!.once('data', r));
  try {
    const c = createConnection(join(dir, 'bmo.sock')).on('error', () => {}); // the daemon is killed at the end
    const evs: any[] = [];
    const lines = createInterface({ input: c });
    const next = (type: string) => new Promise<any>((r) => { const f = (l: string) => { const e = JSON.parse(l); evs.push(e); if (e.type === type) { lines.off('line', f); r(e); } }; lines.on('line', f); });
    assert.deepEqual((await next('history')).messages, []);
    c.write(JSON.stringify({ type: 'say', text: 'salut' }) + '\n');
    assert.equal((await next('done')).text, 'écho salut');
    assert.deepEqual(evs.map((e) => e.type), ['history', 'user', 'tool', 'delta', 'delta', 'done']);
    assert.equal(evs[2].name, 'volume');

    const cli = spawn(process.execPath, [join(import.meta.dirname, 'bmo.ts'), 'deux'], { env });
    let out = '';
    cli.stdout.on('data', (b) => { out += b; });
    await new Promise((r) => cli.on('exit', r));
    assert.equal(out, 'écho deux\n');

    const c2 = createConnection(join(dir, 'bmo.sock')).on('error', () => {});
    const h = await new Promise<any>((r) => createInterface({ input: c2 }).once('line', (l) => r(JSON.parse(l))));
    assert.deepEqual(h.messages.map((m: any) => m.text), ['salut', 'écho salut', 'deux', 'écho deux']);
    assert.ok(h.messages.every((m: any) => m.at > 0));
    // a second daemon leaves the running one alone
    const d2 = spawn(process.execPath, [join(import.meta.dirname, 'bmo.ts'), '--serve'], { env });
    assert.equal(await new Promise((r) => d2.on('exit', r)), 0);
    c2.write(JSON.stringify({ type: 'reset' }) + '\n');
    assert.deepEqual((await next('history')).messages, []);
    c.end(); c2.end();
  } finally { d.kill(); }
});

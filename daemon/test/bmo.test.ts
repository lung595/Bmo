// Self-check of the daemon's socket protocol, with a fake `claude` on PATH.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createConnection } from 'node:net';
import { createInterface } from 'node:readline';
import { mkdtemp, writeFile, chmod, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanKeys, claudeArgs } from '../src/bmo.ts';

test('reply language: fr and en tip unclear words, auto and junk keep the plain line', () => {
  const prompt = (lang?: string) => { const a = claudeArgs('m', 's', { lang }); return a[a.indexOf('--system-prompt') + 1]; };
  assert.match(prompt('fr'), /French unless they clearly use another/);
  assert.match(prompt('en'), /English unless they clearly use another/);
  for (const l of ['auto', undefined, 'xx', 'toString', '__proto__']) assert.match(prompt(l), /^- Answer in the language the user writes or speaks to you in\.$/m);
});

test('act keys: clamped, out-of-order and bad keys dropped, at most 24', () => {
  assert.equal(cleanKeys('nope'), undefined);
  assert.equal(cleanKeys([{ t: 'x' }, null, { t: NaN }]), undefined);
  assert.deepEqual(cleanKeys([
    { t: 0.5, flip: 99, lift: -3, armL: 'up', mood: 'angry', evil: 1 },
    { t: 0.4, turn: 1 }, // goes back in time
    { t: 9, roll: 1 }, // past 8 s
    { t: 1, lean: -Infinity, roll: -20, mood: 'wink' },
  ]), [{ t: 0.5, flip: 12.6, lift: 0 }, { t: 1, roll: -12.6, mood: 'wink' }]);
  assert.equal(cleanKeys(Array.from({ length: 40 }, (_, i) => ({ t: i / 10 })))!.length, 24);
});

const FAKE = `#!/usr/bin/env node
let n;
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  const t = JSON.parse(l).message.content;
  const out = (o) => console.log(JSON.stringify(o));
  out({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__bmo-pc__volume' }] } });
  for (const w of ['écho ', t]) out({ type: 'stream_event', event: { delta: { type: 'text_delta', text: w } } });
  n = (n || 0) + 1;
  out({ type: 'result', result: 'écho ' + t, total_cost_usd: 0.01 * n, usage: { input_tokens: 100, output_tokens: 20 }, modelUsage: { m: { contextWindow: 1000 } } });
});
`;

test('the client starts the daemon, which quits when idle', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-d-'));
  await writeFile(join(dir, 'claude'), FAKE);
  await chmod(join(dir, 'claude'), 0o755);
  const env = { ...process.env, PATH: dir + ':' + process.env.PATH, XDG_RUNTIME_DIR: dir, HOME: dir, BMO_IDLE_MS: '1500' };
  const cli = spawn(process.execPath, [join(import.meta.dirname, '../src/bmo.ts'), 'trois'], { env });
  let out = '';
  cli.stdout.on('data', (b) => { out += b; });
  await new Promise((r) => cli.on('exit', r));
  assert.equal(out, 'écho trois\n');
  assert.equal(await access(join(dir, 'heybmo.sock')).then(() => true, () => false), true);
  await new Promise((r) => setTimeout(r, 2500));
  assert.equal(await access(join(dir, 'heybmo.sock')).then(() => true, () => false), false);
});

test('say, stream, history, reset, client command', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-d-'));
  await writeFile(join(dir, 'claude'), FAKE);
  await chmod(join(dir, 'claude'), 0o755);
  const env = { ...process.env, PATH: dir + ':' + process.env.PATH, XDG_RUNTIME_DIR: dir, BMO_HISTORY: join(dir, 'history.json') };
  const d = spawn(process.execPath, [join(import.meta.dirname, '../src/bmo.ts'), '--serve'], { env, stdio: ['ignore', 'ignore', 'pipe'] });
  await new Promise((r) => d.stderr!.once('data', r));
  try {
    const c = createConnection(join(dir, 'heybmo.sock')).on('error', () => {}); // the daemon is killed at the end
    const evs: any[] = [];
    const lines = createInterface({ input: c });
    // every event is kept, so one that lands before we wait for it is not lost
    let seen = 0;
    const waiters: (() => void)[] = [];
    lines.on('line', (l) => { evs.push(JSON.parse(l)); waiters.splice(0).forEach((w) => w()); });
    const next = (type: string): Promise<any> => new Promise((r) => {
      const look = () => { while (seen < evs.length) { const e = evs[seen++]; if (e.type === type) return r(e); } waiters.push(look); };
      look();
    });
    assert.deepEqual((await next('history')).messages, []);
    // a line that is JSON but no object is ignored, the daemon goes on
    c.write('null\n42\n');
    c.write(JSON.stringify({ type: 'say', text: 'salut' }) + '\n');
    assert.equal((await next('done')).text, 'écho salut');
    assert.deepEqual(evs.map((e) => e.type), ['history', 'config', 'user', 'tool', 'delta', 'delta', 'done']);
    assert.equal(evs[1].model, 'claude-opus-5-5');
    assert.equal(evs[3].name, 'volume');
    // the cost the CLI reports adds up; each reply gets its own share
    assert.deepEqual(evs[6].stats, { ...evs[6].stats, in: 100, out: 20, cost: 0.01, conv: 0.01, ctx: 120, window: 1000 });
    c.write(JSON.stringify({ type: 'say', text: 'encore' }) + '\n');
    const st2 = (await next('done')).stats;
    assert.equal(+st2.cost.toFixed(4), 0.01);
    assert.equal(+st2.conv.toFixed(4), 0.02);
    // another model: config goes out, the conversation goes on
    c.write(JSON.stringify({ type: 'set', model: 'claude-haiku-5-5', fast: true }) + '\n');
    const cf = await next('config');
    assert.equal(cf.model, 'claude-haiku-5-5');
    assert.equal(cf.fast, true);
    // a picture that is not one is refused, the text still goes
    c.write(JSON.stringify({ type: 'say', text: 'vu', images: ['/etc/passwd'] }) + '\n');
    assert.match((await next('error')).message, /Picture skipped/);
    assert.equal((await next('done')).text, 'écho vu');

    const cli = spawn(process.execPath, [join(import.meta.dirname, '../src/bmo.ts'), 'deux'], { env });
    let out = '';
    cli.stdout.on('data', (b) => { out += b; });
    await new Promise((r) => cli.on('exit', r));
    assert.equal(out, 'écho deux\n');

    const c2 = createConnection(join(dir, 'heybmo.sock')).on('error', () => {});
    const h = await new Promise<any>((r) => createInterface({ input: c2 }).once('line', (l) => r(JSON.parse(l))));
    assert.deepEqual(h.messages.map((m: any) => m.text), ['salut', 'écho salut', 'encore', 'écho encore', 'vu', 'écho vu', 'deux', 'écho deux']);
    assert.ok(h.messages.every((m: any) => m.at > 0));
    // a second daemon leaves the running one alone
    const d2 = spawn(process.execPath, [join(import.meta.dirname, '../src/bmo.ts'), '--serve'], { env });
    assert.equal(await new Promise((r) => d2.on('exit', r)), 0);
    c2.write(JSON.stringify({ type: 'reset' }) + '\n');
    assert.deepEqual((await next('history')).messages, []);
    c.end(); c2.end();
  } finally { d.kill(); }
});

test('widgets: show_widget is kept on the exchange, override and changes relay', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-d-'));
  await writeFile(join(dir, 'claude'), FAKE);
  await chmod(join(dir, 'claude'), 0o755);
  const env = { ...process.env, PATH: dir + ':' + process.env.PATH, XDG_RUNTIME_DIR: dir, BMO_HISTORY: join(dir, 'history.json') };
  const d = spawn(process.execPath, [join(import.meta.dirname, '../src/bmo.ts'), '--serve'], { env, stdio: ['ignore', 'ignore', 'pipe'] });
  await new Promise((r) => d.stderr!.once('data', r));
  try {
    const open = () => {
      const c = createConnection(join(dir, 'heybmo.sock')).on('error', () => {});
      const evs: any[] = [];
      createInterface({ input: c }).on('line', (l) => evs.push(JSON.parse(l)));
      const next = (type: string) => new Promise<any>((r) => { const t = setInterval(() => { const i = evs.findIndex((e) => e.type === type); if (i >= 0) { clearInterval(t); r(evs.splice(i, 1)[0]); } }, 10); });
      return { c, next, say: (o: object) => c.write(JSON.stringify(o) + '\n') };
    };
    const a = open(), b = open();
    a.say({ type: 'say', text: 'son' });
    const at = (await a.next('user')).at;
    await a.next('done');
    // the tool (b) asks for a card: every client sees it, and the exchange keeps it
    b.say({ type: 'widget', name: 'audio' });
    b.say({ type: 'widget', name: 'nope' });
    assert.equal((await a.next('widget')).name, 'audio');
    // the Island says the user kept their value: the tool hears it
    a.say({ type: 'override', key: 'volume', value: 47 });
    assert.deepEqual(await b.next('override'), { type: 'override', key: 'volume', value: '47' });
    a.say({ type: 'changes', at, changes: ['Volume 47% → 30%'] });
    await new Promise((r) => setTimeout(r, 100));
    const c = open();
    const u = (await c.next('history')).messages[0];
    assert.deepEqual([u.widgets, u.changes], [['audio'], ['Volume 47% → 30%']]);
    for (const x of [a, b, c]) x.c.end();
  } finally { d.kill(); }
});

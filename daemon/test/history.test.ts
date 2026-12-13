// The history file: save, load, a bad file set aside, and a surface or a daemon that comes back finds everything.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, mkdtemp, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { lastExchanges, loadHistory, saveHistory } from '../src/history.ts';

test('save then load: 0600, the last 200 exchanges, a bad or newer file is set aside', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-h-'));
  const f = join(dir, 'sub', 'history.json');
  assert.equal(await loadHistory(f), null);
  // 250 exchanges, some with no reply (an error) and one reply in two messages
  const history: any[] = [];
  for (let i = 0; i < 250; i++) {
    history.push({ role: 'user', text: 'q' + i, at: i * 10, session: 's' });
    if (i % 7) history.push({ role: 'bmo', text: 'r' + i, at: i * 10 + 1 });
    if (i === 100) history.push({ role: 'bmo', text: 'r100b', at: i * 10 + 2 });
  }
  history.at(-1).cmds = [
    { id: 'a', title: '', command: 'ls', why: '', admin: false, kind: '', state: 'done', out: 'x'.repeat(9000) },
  ];
  const saved = { session: 's', turns: 3, conv: 0.5, active: 2491, forget: true, history };
  await saveHistory(saved, f);
  assert.equal((await stat(f)).mode & 0o777, 0o600);
  const s = (await loadHistory(f))!;
  assert.deepEqual(
    [s.session, s.turns, s.conv, s.active, s.forget, s.history[0].text],
    ['s', 3, 0.5, 2491, true, 'q50'],
  );
  assert.equal(s.history.filter((m) => m.role === 'user').length, 200);
  assert.deepEqual(s.history.slice(-1)[0].cmds![0].out.length, 4000);
  assert.equal(JSON.parse(await readFile(f, 'utf8')).v, 2);
  assert.deepEqual(
    lastExchanges(history, 2).map((m) => m.text),
    ['q248', 'r248', 'q249', 'r249'],
  );
  await writeFile(f, '{ half a fi');
  assert.equal(await loadHistory(f), null);
  // a file from a newer heyBMO is not ours to rewrite
  await writeFile(f, JSON.stringify({ v: 9, session: 's', history: [] }));
  assert.equal(await loadHistory(f), null);
  assert.deepEqual((await readdir(join(dir, 'sub'))).filter((n) => n.startsWith('history.json.bad-')).length, 2);
});

test('migration: a file of format 1 is copied aside, then split into conversations by the 10-minute gaps', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-h-'));
  const f = join(dir, 'history.json');
  const MIN = 60000;
  const v1 = {
    session: 'saved',
    turns: 4,
    conv: 0.2,
    history: [
      { role: 'user', text: 'a', at: 0, tools: [] },
      { role: 'bmo', text: 'ra', at: 1000 },
      { role: 'user', text: 'b', at: 5 * MIN, images: ['/tmp/x.png'] },
      { role: 'bmo', text: 'rb', at: 5 * MIN + 1000 },
      { role: 'user', text: 'c', at: 30 * MIN },
      { role: 'bmo', text: 'rc', at: 30 * MIN + 1000 },
      { role: 'user', text: 'd', at: 35 * MIN },
      { role: 'bmo', text: 'rd', at: 35 * MIN + 1000 },
    ],
  };
  const raw = JSON.stringify(v1);
  await writeFile(f, raw, { mode: 0o600 });
  const s = (await loadHistory(f))!;
  const users = s.history.filter((m) => m.role === 'user');
  assert.deepEqual([s.session, s.turns, s.conv, s.active, s.forget], ['saved', 4, 0.2, 35 * MIN + 1000, false]);
  assert.equal(users[0].session, users[1].session);
  assert.notEqual(users[1].session, users[2].session);
  assert.deepEqual([users[2].session, users[3].session], ['saved', 'saved']);
  assert.deepEqual(users[1].images, ['/tmp/x.png']);
  // the old file, untouched, beside the new one; both private
  const copies = (await readdir(dir)).filter((n) => n.startsWith('history.json.v1-'));
  assert.equal(copies.length, 1);
  assert.equal(await readFile(join(dir, copies[0]), 'utf8'), raw);
  assert.equal((await stat(join(dir, copies[0]))).mode & 0o777, 0o600);
  const now = JSON.parse(await readFile(f, 'utf8'));
  assert.equal(now.v, 2);
  assert.equal((await stat(f)).mode & 0o777, 0o600);
  // loaded again: nothing to migrate
  assert.deepEqual((await loadHistory(f))!.history, s.history);
  assert.equal((await readdir(dir)).filter((n) => n.startsWith('history.json.v1-')).length, 1);
});

// the history file once it holds what ok wants: the daemon writes it after the event that says so
async function fileUntil(file: string, ok: (s: any) => boolean): Promise<any> {
  for (let i = 0; i < 200; i++) {
    const s = await readFile(file, 'utf8').then(JSON.parse, () => null);
    if (s && ok(s)) return s;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('history.json never matched');
}

// streams 'un ' then waits 400 ms (or for the GO file) before 'deux' and the result; logs its arguments
const FAKE = `#!/usr/bin/env node
require('fs').appendFileSync(process.env.ARGS_LOG, JSON.stringify(process.argv.slice(2)) + '\\n');
const out = (o) => console.log(JSON.stringify(o));
// GONE: claude's own copy of the session was deleted
if (process.env.GONE && process.argv.includes('--resume')) { out({ type: 'result', is_error: true, num_turns: 0, startup_failure_reason: 'resume_target_not_found' }); process.exit(0); }
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  out({ type: 'stream_event', event: { delta: { type: 'text_delta', text: 'un ' } } });
  // HANG: the reply never ends
  if (process.env.HANG) return;
  const finish = () => {
    out({ type: 'stream_event', event: { delta: { type: 'text_delta', text: 'deux' } } });
    out({ type: 'result', result: 'un deux', total_cost_usd: 0.01, usage: { input_tokens: 1, output_tokens: 1 } });
  };
  // GO: the rest waits for that file, else 400 ms
  const go = () => (require('fs').existsSync(process.env.GO) ? finish() : setTimeout(go, 10));
  if (process.env.GO) go();
  else setTimeout(finish, 400);
});
`;

test('a surface that reconnects mid-reply gets it; a restarted daemon reloads and resumes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-h-'));
  await writeFile(join(dir, 'claude'), FAKE);
  await chmod(join(dir, 'claude'), 0o755);
  const env = {
    ...process.env,
    PATH: dir + ':' + process.env.PATH,
    XDG_RUNTIME_DIR: dir,
    // the brains' settings and caches in the test's folder, and no models.dev fetch
    XDG_CONFIG_HOME: dir,
    XDG_CACHE_HOME: dir,
    BMO_MODELS_DEV_URL: 'http://127.0.0.1:9/none',
    BMO_HISTORY: join(dir, 'history.json'),
    ARGS_LOG: join(dir, 'args'),
    GO: join(dir, 'go'),
  };
  const daemon = async () => {
    const d = spawn(process.execPath, [join(import.meta.dirname, '../src/main.ts'), '--serve'], {
      env,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    await new Promise((r) => d.stderr!.once('data', r));
    return d;
  };
  const open = () => {
    const c = createConnection(join(dir, 'heybmo.sock')).on('error', () => {});
    const evs: any[] = [];
    createInterface({ input: c }).on('line', (l) => evs.push(JSON.parse(l)));
    const next = (type: string) =>
      new Promise<any>((r) => {
        const t = setInterval(() => {
          const i = evs.findIndex((e) => e.type === type);
          if (i >= 0) {
            clearInterval(t);
            r(evs.splice(i, 1)[0]);
          }
        }, 10);
      });
    return { c, next };
  };
  let d = await daemon();
  try {
    const island = open();
    await island.next('history');
    island.c.write(JSON.stringify({ type: 'say', text: 'compte' }) + '\n');
    await island.next('delta');
    // the Island closes and the window opens while the reply streams
    island.c.end();
    const win = open();
    const h = await win.next('history');
    assert.deepEqual([h.messages.map((m: any) => m.text), h.busy, h.reply], [['compte'], true, 'un ']);
    await writeFile(join(dir, 'go'), '');
    assert.equal((await win.next('done')).text, 'un deux');
    win.c.end();
    // the daemon quits (idle, a restart, a reboot): the file stays and the next one reloads it
    d.kill();
    await new Promise((r) => d.on('exit', r));
    const saved = JSON.parse(await readFile(join(dir, 'history.json'), 'utf8'));
    assert.equal(saved.turns, 1);
    d = await daemon();
    const back = open();
    assert.deepEqual(
      (await back.next('history')).messages.map((m: any) => m.text),
      ['compte', 'un deux'],
    );
    back.c.write(JSON.stringify({ type: 'say', text: 'encore' }) + '\n');
    await back.next('done');
    const args = (await readFile(join(dir, 'args'), 'utf8'))
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));
    const sess = (a: string[]) =>
      a.slice(
        a.findIndex((x) => x === '--session-id' || x === '--resume'),
        2 + a.findIndex((x) => x === '--session-id' || x === '--resume'),
      );
    assert.deepEqual(
      [sess(args[0]), sess(args[1])],
      [
        ['--session-id', saved.brains.claude.session],
        ['--resume', saved.brains.claude.session],
      ],
    );
    back.c.end();
    // the saved session is gone from claude's files: a new one starts, the message is not lost
    d.kill();
    await new Promise((r) => d.on('exit', r));
    Object.assign(env, { GONE: '1' });
    d = await daemon();
    const gone = open();
    gone.c.write(JSON.stringify({ type: 'say', text: 'toujours' }) + '\n');
    assert.equal((await gone.next('done')).text, 'un deux');
    const last = (await readFile(join(dir, 'args'), 'utf8'))
      .trim()
      .split('\n')
      .map((l) => sess(JSON.parse(l)))
      .slice(-2);
    assert.equal(last[0][0], '--resume');
    assert.equal(last[1][0], '--session-id');
    assert.notEqual(last[1][1], saved.brains.claude.session);
    gone.c.end();
  } finally {
    d.kill();
  }
});

test('a daemon killed mid-reply: what streamed comes back, marked interrupted; delete and clear reach the file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-h-'));
  await writeFile(join(dir, 'claude'), FAKE);
  await chmod(join(dir, 'claude'), 0o755);
  const file = join(dir, 'history.json');
  const env = {
    ...process.env,
    PATH: dir + ':' + process.env.PATH,
    XDG_RUNTIME_DIR: dir,
    BMO_HISTORY: file,
    ARGS_LOG: join(dir, 'args'),
    HANG: '1',
    XDG_CONFIG_HOME: join(dir, 'config'),
    XDG_CACHE_HOME: join(dir, 'cache'),
    XDG_DATA_HOME: join(dir, 'data'),
  };
  const daemon = async () => {
    const d = spawn(process.execPath, [join(import.meta.dirname, '../src/main.ts'), '--serve'], {
      env,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    await new Promise((r) => d.stderr!.once('data', r));
    return d;
  };
  const open = () => {
    const c = createConnection(join(dir, 'heybmo.sock')).on('error', () => {});
    const evs: any[] = [];
    createInterface({ input: c }).on('line', (l) => evs.push(JSON.parse(l)));
    const next = (type: string) =>
      new Promise<any>((r) => {
        const t = setInterval(() => {
          const i = evs.findIndex((e) => e.type === type);
          if (i >= 0) {
            clearInterval(t);
            r(evs.splice(i, 1)[0]);
          }
        }, 10);
      });
    return { c, next, say: (o: object) => c.write(JSON.stringify(o) + '\n') };
  };
  let d = await daemon();
  try {
    const a = open();
    await a.next('history');
    a.say({ type: 'say', text: 'raconte' });
    const at = (await a.next('user')).at;
    await a.next('delta');
    // the reply so far is written (half a second after it changed)
    await fileUntil(file, (s) => s.reply?.text === 'un ');
    // no time to save anything: SIGKILL
    d.kill('SIGKILL');
    await new Promise((r) => d.on('exit', r));
    a.c.end();
    d = await daemon();
    const b = open();
    const h = await b.next('history');
    assert.equal(h.busy, false);
    assert.deepEqual(
      h.messages.map((m: any) => [m.text, !!m.interrupted]),
      [
        ['raconte', false],
        ['un', true],
      ],
    );
    // the exchange goes, from the file at once
    b.say({ type: 'delete', at });
    assert.deepEqual(await b.next('deleted'), { type: 'deleted', at, busy: false });
    const s = await fileUntil(file, (s) => !s.history.length);
    assert.deepEqual([s.history, s.forget], [[], true]);
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    b.say({ type: 'say', text: 'encore' });
    await b.next('delta');
    b.say({ type: 'clear' });
    assert.deepEqual((await b.next('history')).messages, []);
    const s2 = await fileUntil(file, (s) => !s.history.length && !s.reply);
    assert.deepEqual([s2.history, s2.reply, s2.turns], [[], undefined, 0]);
    b.c.end();
  } finally {
    d.kill();
  }
});

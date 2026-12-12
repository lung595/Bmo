// The history file: save, load, a bad file set aside, and a surface or a daemon that comes back finds everything.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, mkdtemp, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { loadHistory, saveHistory } from '../src/history.ts';

test('save then load: 0600, bounded, a bad file is set aside', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-h-'));
  const f = join(dir, 'sub', 'history.json');
  assert.equal(await loadHistory(f), null);
  const history = Array.from(
    { length: 250 },
    (_, i) => ({ role: i % 2 ? 'bmo' : 'user', text: 't' + i, at: i }) as any,
  );
  history[249].cmds = [
    { id: 'a', title: '', command: 'ls', why: '', admin: false, kind: '', state: 'done', out: 'x'.repeat(9000) },
  ];
  await saveHistory({ session: 's', turns: 3, conv: 0.5, history }, f);
  assert.equal((await stat(f)).mode & 0o777, 0o600);
  const s = (await loadHistory(f))!;
  assert.deepEqual([s.session, s.turns, s.conv, s.history.length, s.history[0].text], ['s', 3, 0.5, 200, 't50']);
  assert.equal(s.history[199].cmds![0].out.length, 4000);
  await writeFile(f, '{ half a fi');
  assert.equal(await loadHistory(f), null);
  assert.deepEqual((await readdir(join(dir, 'sub'))).filter((n) => n.startsWith('history.json.bad-')).length, 1);
});

// streams 'un ' then waits 400 ms before 'deux' and the result; logs its arguments
const FAKE = `#!/usr/bin/env node
require('fs').appendFileSync(process.env.ARGS_LOG, JSON.stringify(process.argv.slice(2)) + '\\n');
const out = (o) => console.log(JSON.stringify(o));
// GONE: claude's own copy of the session was deleted
if (process.env.GONE && process.argv.includes('--resume')) { out({ type: 'result', is_error: true, num_turns: 0, startup_failure_reason: 'resume_target_not_found' }); process.exit(0); }
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  out({ type: 'stream_event', event: { delta: { type: 'text_delta', text: 'un ' } } });
  setTimeout(() => {
    out({ type: 'stream_event', event: { delta: { type: 'text_delta', text: 'deux' } } });
    out({ type: 'result', result: 'un deux', total_cost_usd: 0.01, usage: { input_tokens: 1, output_tokens: 1 } });
  }, 400);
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
        ['--session-id', saved.session],
        ['--resume', saved.session],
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
    assert.notEqual(last[1][1], saved.session);
    gone.c.end();
  } finally {
    d.kill();
  }
});

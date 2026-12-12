// The conversation with a fake claude and a fake clock: the 10-minute rule (across restarts too), clear, delete
// and what it makes the model forget, a reply cut short.

import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ServerEvent } from '../../shared/protocol.ts';
import { Approvals } from '../src/approvals.ts';
import { Conversation } from '../src/conversation.ts';
import { loadHistory } from '../src/history.ts';
import type { SessionHandlers } from '../src/session.ts';

const MIN = 60 * 1000;

// a voice that says nothing
const silent = { warm() {}, begin: () => 'u', add() {}, end() {}, line() {}, stop() {}, close() {} };

// a conversation on `file`, its clock at `clock.t`; each claude start is kept with its session arguments
function open(file: string, clock: { t: number }, saved: Awaited<ReturnType<typeof loadHistory>> = null) {
  const evs: ServerEvent[] = [];
  const starts: string[][] = [];
  let on!: SessionHandlers;
  let running = false;
  const conv = new Conversation(saved, {
    broadcast: (e) => evs.push(e),
    approvals: new Approvals(() => {}),
    speaker: silent,
    touch: () => {},
    historyFile: file,
    now: () => clock.t,
    claude: (args, h) => {
      on = h;
      return {
        write: () => {
          if (running) return;
          running = true;
          const a = args();
          const i = a.findIndex((x) => x === '--session-id' || x === '--resume');
          starts.push(a.slice(i, i + 2));
        },
        stop: () => {
          running = false;
        },
      };
    },
  });
  const reply = (text: string) => {
    on.delta(text);
    on.result({ isError: false, error: '', result: text, cost: 0.01, tokensIn: 1, tokensOut: 1, contextWindow: 0 });
  };
  const say = async (text: string) => {
    await conv.say(text);
    clock.t += 1000;
  };
  const saved_ = async () => {
    await conv.flush();
    return JSON.parse(await readFile(file, 'utf8'));
  };
  return { conv, evs, starts, reply, say, saved: saved_, on: () => on };
}

const tmp = async () => join(await mkdtemp(join(tmpdir(), 'bmo-c-')), 'history.json');

test('within 10 minutes BMO resumes; later a new conversation starts, the old exchanges stay', async () => {
  const f = await tmp();
  const clock = { t: 1_000_000 };
  let c = open(f, clock);
  await c.say('un');
  c.reply('r1');
  clock.t += 9 * MIN;
  await c.say('deux');
  c.reply('r2');
  // the same session: claude ran once
  assert.equal(c.starts.length, 1);
  assert.equal(c.starts[0][0], '--session-id');
  const first = c.starts[0][1];
  // 10 minutes idle while the daemon runs: a new session
  clock.t += 10 * MIN;
  await c.say('trois');
  c.reply('r3');
  assert.equal(c.starts.length, 2);
  assert.equal(c.starts[1][0], '--session-id');
  assert.notEqual(c.starts[1][1], first);
  const users = (await c.saved()).history.filter((m: { role: string }) => m.role === 'user');
  assert.deepEqual(
    users.map((m: { text: string }) => m.text),
    ['un', 'deux', 'trois'],
  );
  assert.equal(users[0].session, first);
  assert.equal(users[1].session, first);
  assert.equal(users[2].session, c.starts[1][1]);
  const second = c.starts[1][1];

  // a restart (daemon, DMS, reboot) 9 minutes later: the file's clock says resume
  await c.conv.close();
  clock.t += 9 * MIN;
  c = open(f, clock, await loadHistory(f));
  assert.equal((c.conv.welcome()[0] as { messages: unknown[] }).messages.length, 6);
  await c.say('quatre');
  assert.deepEqual(c.starts[0], ['--resume', second]);
  c.reply('r4');
  // a restart 10 minutes later: a new conversation
  await c.conv.close();
  clock.t += 10 * MIN;
  c = open(f, clock, await loadHistory(f));
  await c.say('cinq');
  assert.equal(c.starts[0][0], '--session-id');
  assert.notEqual(c.starts[0][1], second);
  const u = c.evs.find((e) => e.type === 'user') as { session: string };
  assert.equal(u.session, c.starts[0][1]);
});

test('clear: everything goes, from the file at once, and the next message starts a new session', async () => {
  const f = await tmp();
  const clock = { t: 1_000_000 };
  const c = open(f, clock);
  await c.say('un');
  c.reply('r1');
  await c.conv.clear();
  const s = await c.saved();
  assert.deepEqual([s.history, s.turns], [[], 0]);
  assert.deepEqual(c.evs.at(-1), { type: 'history', messages: [] });
  await c.say('deux');
  assert.equal(c.starts.length, 2);
  assert.equal(c.starts[1][0], '--session-id');
  assert.notEqual(c.starts[1][1], c.starts[0][1]);
});

test('delete: one exchange from the file at once; one of the current session makes the next message start anew', async () => {
  const f = await tmp();
  const clock = { t: 1_000_000 };
  const c = open(f, clock);
  await c.say('old');
  c.reply('r-old');
  clock.t += 20 * MIN;
  await c.say('a');
  c.reply('ra');
  await c.say('b');
  c.reply('rb');
  const ats = (await c.saved()).history
    .filter((m: { role: string }) => m.role === 'user')
    .map((m: { at: number }) => m.at);
  const current = c.starts[1][1];
  // an exchange of an older conversation: the session BMO resumes never had it
  await c.conv.delete(ats[0]);
  assert.deepEqual(c.evs.at(-1), { type: 'deleted', at: ats[0], busy: false });
  assert.deepEqual(
    (await c.saved()).history.map((m: { text: string }) => m.text),
    ['a', 'ra', 'b', 'rb'],
  );
  await c.say('c');
  c.reply('rc');
  assert.equal(c.starts.length, 2);
  // an exchange of the current one: claude cannot forget it, so the next message starts a new session
  await c.conv.delete(ats[1]);
  assert.deepEqual(
    (await c.saved()).history.map((m: { text: string }) => m.text),
    ['b', 'rb', 'c', 'rc'],
  );
  assert.equal((await c.saved()).forget, true);
  await c.conv.delete(12345); // nothing there: nothing happens
  await c.say('d');
  assert.equal(c.starts.length, 3);
  assert.equal(c.starts[2][0], '--session-id');
  assert.notEqual(c.starts[2][1], current);
  // the reply still streaming for the exchange deleted: it stops
  c.on().delta('so ');
  const at = (c.evs.findLast((e) => e.type === 'user') as { at: number }).at;
  await c.conv.delete(at);
  assert.deepEqual(c.evs.at(-1), { type: 'deleted', at, busy: false });
  const s = await c.saved();
  assert.equal(s.reply, undefined);
  assert.equal(s.forget, true);
  assert.deepEqual(
    s.history.map((m: { text: string }) => m.text),
    ['b', 'rb', 'c', 'rc'],
  );
});

test('a reply cut short is kept: the daemon stopped mid-reply, or claude died', async () => {
  const f = await tmp();
  const clock = { t: 1_000_000 };
  let c = open(f, clock);
  await c.say('raconte');
  c.on().delta('il était ');
  // the daemon quits mid-reply (SIGTERM, idle): the words so far are written
  await c.conv.close();
  const back = (await loadHistory(f))!;
  assert.deepEqual(back.history.at(-1), {
    role: 'bmo',
    text: 'il était',
    at: back.history.at(-1)!.at,
    cmds: [],
    interrupted: true,
  });
  // claude may have kept the question: the next message tries to resume it
  assert.equal(back.turns, 1);
  c = open(f, clock, back);
  await c.say('encore');
  assert.equal(c.starts[0][0], '--resume');
  c.on().delta('une ');
  c.on().exit('claude quit (1)');
  // written within half a second
  await new Promise((r) => setTimeout(r, 700));
  const h2 = (await loadHistory(f))!.history;
  assert.deepEqual([h2.at(-1)!.text, h2.at(-1)!.interrupted], ['une', true]);
  assert.deepEqual(c.evs.at(-1), { type: 'error', message: 'claude quit (1)' });
});

test('a set during a reply waits for its end; one that changes nothing is ignored', async () => {
  const f = await tmp();
  const clock = { t: 1_000_000 };
  const c = open(f, clock);
  c.conv.set({ model: 'claude-opus-5-5', fast: false, chatLang: 'fr' });
  assert.equal(c.evs.filter((e) => e.type === 'config').length, 0);
  await c.say('un');
  c.on().delta('mot ');
  c.conv.set({ model: 'claude-haiku-5-5' });
  assert.deepEqual(
    c.evs.filter((e) => e.type === 'error' || e.type === 'config'),
    [],
  );
  c.reply('fin');
  const cf = c.evs.at(-1) as { type: string; model: string };
  assert.deepEqual([cf.type, cf.model], ['config', 'claude-haiku-5-5']);
});

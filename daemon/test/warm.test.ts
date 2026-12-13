// The Island opens: the claude process of the next turn starts before the first message (the small model's when
// Automatic model is on), and that turn finds it running; the Island closes: it stops, not during a turn.
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Approvals } from '../src/approvals.ts';
import { Conversation } from '../src/conversation.ts';
import { ClaudeCliBrain, type CliFactory } from '../src/providers/claude-cli.ts';
import type { Brains } from '../src/providers/hub.ts';
import type { SessionHandlers } from '../src/session.ts';

const silent = { warm() {}, begin: () => 'u', add() {}, end() {}, line() {}, stop() {}, close() {}, setEngine() {} };
const tick = () => new Promise((r) => setTimeout(r, 5));

async function open(saved: { session: string; turns: number } | null = null) {
  // the fake process: what it was started with, its lines, its stops
  const log: string[] = [];
  let args!: () => string[];
  let on!: SessionHandlers;
  let alive = false;
  const cli: CliFactory = (a, h) => {
    args = a;
    on = h;
    return {
      warm: () => {
        if (!alive) log.push(`start ${args().join(' ')}`);
        alive = true;
      },
      write: (l: string) => {
        if (!alive) log.push(`start ${args().join(' ')}`);
        alive = true;
        log.push(`write ${JSON.parse(l).message.content.split('\n').pop()}`);
      },
      stop: () => {
        if (alive) log.push('stop');
        alive = false;
      },
    };
  };
  const brain = new ClaudeCliBrain(saved, 'mcp', cli);
  const settings = {
    provider: 'claude',
    model: 'claude-sonnet-5-5',
    pins: [],
    failover: { on: false, chain: [] },
    speed: {
      quick: false,
      profile: false,
      warm: true,
      routing: { on: true, small: { provider: 'claude', model: 'claude-haiku-5-5' } },
    },
  };
  const brains = {
    settings,
    current: () => ({ provider: settings.provider, model: settings.model }),
    ready: () => true,
    info: () => ({ tools: true, vision: true, window: 0 }),
    tools: async () => false,
    vision: () => true,
    price: () => null,
    window: () => 0,
    brain: () => brain,
    snapshot: () => ({ claude: brain.snapshot() }),
    reset: () => brain.reset(),
    close: () => {},
    warm: (_p: string, t: { model: string; instructions: string; fast: boolean }) => brain.warm(t),
    cool: () => brain.cool(),
  } as unknown as Brains;
  const file = join(await mkdtemp(join(tmpdir(), 'bmo-w-')), 'history.json');
  const conv = new Conversation(null, {
    broadcast: () => {},
    approvals: new Approvals(() => {}),
    speaker: silent,
    touch: () => {},
    historyFile: file,
    now: () => Date.now(),
    brains,
  });
  const answer = () =>
    on.result({
      isError: false,
      status: 0,
      error: '',
      result: 'ok',
      cost: 0,
      tokensIn: 1,
      tokensOut: 1,
      contextWindow: 0,
    });
  // claude finds no copy of the session to resume: it says so and quits (session.ts)
  const lose = () => {
    alive = false;
    on.resumeLost();
  };
  return { conv, log, answer, settings, file, brain, lose };
}

test('the Island opens: the next turn finds its claude process running; closed: it stops', async () => {
  const { conv, log, answer } = await open();
  await conv.warm(true);
  assert.equal(log.length, 1);
  assert.match(log[0], /^start [\s\S]*--model claude-haiku-5-5/);
  // a plain request goes to the small model: the same process, no restart
  conv.say('quelle heure est-il');
  await tick();
  assert.deepEqual(log.slice(1), ['write quelle heure est-il']);
  // closed during the turn: nothing stops
  await conv.warm(false);
  assert.equal(log.includes('stop'), false);
  // ...it stops once the turn is over
  answer();
  await tick();
  assert.equal(log.at(-1), 'stop');
  // open again: it starts again, resuming the session
  await conv.warm(true);
  assert.match(log.at(-1) ?? '', /^start [\s\S]*--resume/);
});

test('Ready when open off: the Island opening starts nothing', async () => {
  const { conv, log, settings } = await open();
  settings.speed.warm = false;
  await conv.warm(true);
  assert.deepEqual(log, []);
});

test('warming never replaces the saved session, even when claude has lost it; the next message starts anew', async () => {
  const { conv, log, file, brain, lose, answer } = await open({ session: 'saved-s', turns: 12 });
  await conv.warm(true);
  assert.match(log[0], /--resume saved-s/);
  lose();
  assert.deepEqual(brain.snapshot(), { session: 'saved-s', turns: 12 });
  // the daemon quits before any message: the file keeps the session it resumed
  await conv.close();
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).brains.claude, { session: 'saved-s', turns: 12 });
  // a real message: claude's copy is gone, so a new session starts at once, with the message
  conv.say('quelle heure est-il');
  await tick();
  const start = log.findLast((l) => l.startsWith('start')) ?? '';
  assert.doesNotMatch(start, /--resume|saved-s/);
  assert.match(start, /--session-id /);
  assert.equal(log.at(-1), 'write quelle heure est-il');
  answer();
  await tick();
  assert.notEqual(brain.snapshot().session, 'saved-s');
  assert.equal(brain.snapshot().turns, 1);
});

// A quick command inside the conversation: done through bmo-pc without the model, kept and shown like a reply
// (by "quick command", no tokens), and the next model turn is told what it did.
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ServerEvent } from '../../shared/protocol.ts';
import { Approvals } from '../src/approvals.ts';
import { Conversation } from '../src/conversation.ts';
import { ClaudeCliBrain, type CliFactory } from '../src/providers/claude-cli.ts';
import type { Brains } from '../src/providers/hub.ts';
import type { SessionHandlers } from '../src/session.ts';

const silent = {
  warm() {},
  begin: () => 'u',
  add(_id: string, _s: string, _mood?: string) {},
  end() {},
  line() {},
  stop() {},
  close() {},
  setEngine() {},
};
const tick = () => new Promise((r) => setTimeout(r, 5));

async function open(quick: boolean, speaker = silent) {
  const evs: ServerEvent[] = [];
  const lines: string[] = [];
  const calls: [string, Record<string, unknown>][] = [];
  let on!: SessionHandlers;
  const cli: CliFactory = (_args, h) => {
    on = h;
    return { write: (l: string) => lines.push(l), stop: () => {} };
  };
  const brain = new ClaudeCliBrain(null, 'mcp', cli);
  const settings = {
    provider: 'claude',
    model: 'claude-opus-5-5',
    pins: [],
    failover: { on: false, chain: [] },
    speed: { quick, profile: false, routing: { on: false, small: { provider: 'claude', model: 'claude-haiku-5-5' } } },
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
    call: async (tool: string, args: Record<string, unknown>) => {
      calls.push([tool, args]);
      return { ok: true, text: 'Bluetooth off' };
    },
  } as unknown as Brains;
  const file = join(await mkdtemp(join(tmpdir(), 'bmo-q-')), 'history.json');
  const conv = new Conversation(null, {
    broadcast: (e) => evs.push(e),
    approvals: new Approvals(() => {}),
    speaker,
    // the first of a reply's lines, never an opener (BMO_RIZZ=off)
    rand: () => 1,
    touch: () => {},
    historyFile: file,
    now: () => Date.now(),
    brains,
  });
  const say = async (text: string, cwd = '') => {
    conv.say(text, [], undefined, false, false, cwd);
    await tick();
  };
  const reply = async (text: string) => {
    on.delta(text);
    on.result({
      isError: false,
      status: 0,
      error: '',
      result: text,
      cost: 0.01,
      tokensIn: 1,
      tokensOut: 1,
      contextWindow: 0,
    });
    await tick();
  };
  const fail = async () => {
    on.result({
      isError: true,
      status: 0,
      error: 'server down',
      result: '',
      cost: 0,
      tokensIn: 0,
      tokensOut: 0,
      contextWindow: 0,
    });
    await tick();
  };
  return { conv, evs, lines, calls, say, reply, fail };
}

test('a plain order is done without the model; the next model turn reads what it did', async () => {
  const c = await open(true);
  await c.say('coupe le bluetooth');
  assert.deepEqual(c.calls, [['bluetooth', { action: 'off' }]]);
  assert.equal(c.lines.length, 0, 'claude was not asked');
  const done = c.evs.find((e) => e.type === 'done') as Extract<ServerEvent, { type: 'done' }>;
  assert.equal(done.text, 'Bluetooth coupé.');
  assert.equal(done.by, 'quick command');
  assert.equal(done.stats?.in, 0);
  assert.equal(done.stats?.cost, 0);
  const tool = c.evs.find((e) => e.type === 'tool') as Extract<ServerEvent, { type: 'tool' }>;
  assert.equal(tool.name, 'bluetooth');
  // the terminal's card: what the tool was given, and its outcome under the same id
  assert.equal(tool.input, '{"action":"off"}');
  assert.deepEqual(
    c.evs.find((e) => e.type === 'toolDone'),
    { type: 'toolDone', id: tool.id, ok: true },
  );
  // the model's turn: its message starts with the quick command and its outcome
  await c.say('merci, et quelle heure est-il ?');
  assert.equal(c.lines.length, 1);
  const sent = JSON.parse(c.lines[0]).message.content as string;
  assert.match(
    sent,
    /^\(Meanwhile BMO did these quick commands himself, without you:\nUser: coupe le bluetooth\nBMO: Bluetooth coupé\.\n\[BMO did: bluetooth \{"action":"off"\} → ok: Bluetooth off\]\)/,
  );
  await c.reply('Il est 14 h.');
  // seen once: the turn after does not repeat it
  await c.say('merci');
  assert.doesNotMatch(JSON.parse(c.lines[1]).message.content, /Meanwhile/);
  await c.reply('De rien !');
});

test('a quick reply is said with its mood', async () => {
  const said: [string, string | undefined][] = [];
  const c = await open(true, { ...silent, add: (_id: string, s: string, mood?: string) => void said.push([s, mood]) });
  // dictated: said aloud (Settings › Voice, dictation)
  c.conv.say('coupe le bluetooth', [], undefined, true);
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(said, [['Bluetooth is off!', 'neutral']]);
  c.conv.say('mets le son à 30', [], undefined, true);
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(said[1], ['Volume at thirty percent!', 'happy']);
});

test('quick commands off in Settings: the model gets the order', async () => {
  const c = await open(false);
  await c.say('coupe le bluetooth');
  assert.deepEqual(c.calls, []);
  assert.equal(c.lines.length, 1);
  await c.reply('ok');
});

test('a quick command that only looked hands over untouched: a brain that then fails leaves no new session', async () => {
  const c = await open(true);
  // no app fits: list_apps only read, the model takes the message
  await c.say('ouvre musique');
  assert.deepEqual(c.calls, [['list_apps', { query: 'musique' }]]);
  assert.equal(c.lines.length, 1);
  c.lines.length = 0;
  // ...and fails before its first word
  await c.fail();
  assert.ok(c.evs.some((e) => e.type === 'error'));
  assert.equal((c.conv as unknown as { acted: boolean; behind: boolean }).behind, false, 'nothing on the PC changed');
});

test("a song asked for before the reply's <say> block waits for the reply to be said, and a hush drops it", async () => {
  const log: string[] = [];
  const c = await open(false, {
    ...silent,
    begin: () => {
      log.push('begin');
      return 'u';
    },
    end: () => void log.push('end'),
    stop: () => void log.push('stop'),
    sing: (file: string) => void log.push(`sing ${file.split('/').pop()}`),
  } as typeof silent);
  Object.assign(c.conv, { voice: 'always' });
  await c.say('chante-moi une chanson de Noël stp');
  log.length = 0;
  // the model calls bmo_sing first, then writes its words
  assert.ok(c.conv.sing('jingle-bells'));
  assert.equal(log.length, 0, 'not sung yet');
  await c.reply('<say>Ho ho ho! Here we go!</say> Et voilà !');
  assert.deepEqual(log, ['begin', 'end', 'sing jingle-bells.flac']);
  // asked during a turn the user then stops: never sung
  await c.say('chante encore');
  c.conv.sing('jingle-bells');
  c.conv.abort();
  await c.reply('<say>Okay!</say>');
  assert.ok(!log.slice(3).some((l) => l.startsWith('sing')));
  // no turn running: at once
  c.conv.sing('we-wish-you');
  assert.equal(log.at(-1), 'sing we-wish-you.flac');
});

test('a reply to the bmo terminal is never said aloud, whatever Settings › Voice says', async () => {
  const said: string[] = [];
  const c = await open(false, {
    ...silent,
    warm: () => {
      said.push('warm');
    },
    begin: () => {
      said.push('begin');
      return 'u';
    },
  });
  // Settings › Voice: Always (set() also sends the settings, which this test's brains do not list)
  Object.assign(c.conv, { voice: 'always' });
  await c.say('quelle heure est-il ?', '/home/me');
  await c.reply('<say>Il est 14 h.</say> Il est 14 h.');
  c.conv.speakLine('Ouch!');
  assert.deepEqual(said, [] as string[]);
  // the Island's next message is said again
  await c.say('et demain ?');
  assert.ok(said.includes('begin') || said.includes('warm'));
});

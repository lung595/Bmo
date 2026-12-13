// A PC call that fails under the small model: the big one takes the same turn (decision 7). It reads what failed,
// its reply replaces the small model's words (screen, history, voice), the reply says who answered; a call the user
// refused or a category off is no reason.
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

// his voice: what each utterance says, and each stop
const spoken: string[] = [];
const silent = {
  warm() {},
  begin: () => 'u',
  add: (_u: string, s: string) => spoken.push(s),
  end() {},
  line() {},
  stop: () => spoken.push('<stop>'),
  close() {},
  setEngine() {},
};
const tick = () => new Promise((r) => setTimeout(r, 5));
// the next turn's prompt is made from files: a moment
async function until(ok: () => boolean) {
  for (let i = 0; i < 200 && !ok(); i++) await tick();
}
const result = {
  isError: false,
  status: 0,
  error: '',
  result: 'ok',
  cost: 0,
  tokensIn: 1,
  tokensOut: 1,
  contextWindow: 0,
};

async function open() {
  const evs: ServerEvent[] = [];
  const sent: { model: string; text: string }[] = [];
  let on!: SessionHandlers;
  const cli: CliFactory = (args, h) => {
    on = h;
    return {
      write: (line: string) => {
        const a = args();
        sent.push({ model: a[a.indexOf('--model') + 1], text: JSON.parse(line).message.content });
      },
      stop: () => {},
    };
  };
  const brain = new ClaudeCliBrain(null, 'mcp', cli);
  const settings = {
    provider: 'claude',
    model: 'claude-opus-5-5',
    pins: [],
    failover: { on: false, chain: [] },
    // no quick commands: the model gets the order
    speed: {
      quick: false,
      profile: false,
      routing: { on: true, small: { provider: 'claude', model: 'claude-haiku-5-5' }, local: null },
    },
  };
  const brains = {
    settings,
    current: () => ({ provider: settings.provider, model: settings.model }),
    ready: () => true,
    info: () => ({ tools: true, vision: true, window: 0 }),
    tools: async () => true,
    vision: () => true,
    price: () => null,
    window: () => 0,
    brain: () => brain,
    snapshot: () => ({ claude: brain.snapshot() }),
    reset: () => brain.reset(),
    close: () => {},
    call: async () => ({ ok: true, text: 'ok' }),
  } as unknown as Brains;
  const conv = new Conversation(null, {
    broadcast: (e) => evs.push(e),
    approvals: new Approvals(() => {}),
    speaker: silent,
    touch: () => {},
    historyFile: join(await mkdtemp(join(tmpdir(), 'bmo-t-')), 'history.json'),
    now: () => Date.now(),
    brains,
  });
  const done = () => evs.findLast((e) => e.type === 'done') as Extract<ServerEvent, { type: 'done' }> | undefined;
  return { conv, sent, evs, done, on: () => on };
}

test("the small model's call fails: the big one's reply replaces the small one's, told what failed", async () => {
  const c = await open();
  // dictated: his reply is said aloud
  c.conv.say('mets un minuteur de 30 minutes pour les lasagnes', [], undefined, true, false);
  spoken.length = 0;
  await until(() => c.sent.length === 1);
  // Haiku: a few words, then the wrong call
  c.on().delta('<say>Okay!</say>Je lance le minuteur.');
  c.on().tool('mcp__bmo-pc__dms_ipc', { target: 'smartTimer', function: 'add', args: [30] }, 't1');
  c.on().toolEnd('t1', false, 'FAILED: No timer. Nothing was done. Read the guide below, retry once…');
  await until(() => c.sent.length === 2);
  assert.deepEqual(
    c.sent.map((s) => s.model),
    ['claude-haiku-5-5', 'claude-opus-5-5'],
  );
  assert.match(
    c.sent[1].text,
    /^\(The quick model started on this message and a PC call failed: dms_ipc .*add.* → FAILED: No timer\. Nothing was done\./,
  );
  assert.match(c.sent[1].text, /mets un minuteur de 30 minutes pour les lasagnes$/);
  // the big model: the right call, read back, done
  c.on().tool('mcp__bmo-pc__dms_ipc', { target: 'smartTimer', function: 'start', args: ['30 min lasagnes'] }, 't2');
  c.on().toolEnd('t2', true, 'Started: 30 min - Lasagnes\n\nRead back with status: {"count":1}');
  c.on().delta("<say>Done!</say>C'est parti : 30 min pour les lasagnes.");
  c.on().result(result);
  await until(() => !!c.done());
  const d = c.done();
  assert.equal(d?.by, 'claude-opus-5-5 · after claude-haiku-5-5 failed');
  // Haiku's words go at the hand-over: one clean reply, the big model's, on the screen and in the history
  assert.deepEqual(
    c.evs.filter((e) => e.type === 'delta' || e.type === 'replace'),
    [
      { type: 'delta', text: 'Je lance le minuteur.' },
      { type: 'replace', text: '' },
      { type: 'delta', text: "C'est parti : 30 min pour les lasagnes." },
    ],
  );
  assert.equal(d?.text, "C'est parti : 30 min pour les lasagnes.");
  // his voice: the small one's line stops, the big one's is said
  assert.deepEqual(spoken, ['Okay!', '<stop>', 'Done!']);
});

test('a refused call, or a category the user turned off, stays with the small model', async () => {
  for (const why of [
    'Denied by the user.',
    'The user turned windows off (Settings › Approvals). Say so; do not try another way, such as run_shell.',
  ]) {
    const c = await open();
    c.conv.say('mets un minuteur de 30 minutes pour les lasagnes', [], undefined, false, false);
    await until(() => c.sent.length === 1);
    c.on().tool('mcp__bmo-pc__dms_ipc', { target: 'smartTimer', function: 'start', args: ['30 min lasagnes'] }, 't1');
    c.on().toolEnd('t1', false, why);
    c.on().delta("D'accord, je n'y touche pas.");
    c.on().result(result);
    await until(() => !!c.done());
    assert.deepEqual(
      c.sent.map((s) => s.model),
      ['claude-haiku-5-5'],
      why,
    );
    assert.equal(c.done()?.by, 'claude-haiku-5-5 · auto', why);
  }
});

test("the big model's own failed call is its own to handle: no second take-over", async () => {
  const c = await open();
  c.conv.say('pourquoi mon minuteur ne marche pas ?', [], undefined, false, false);
  await until(() => c.sent.length === 1);
  c.on().tool('mcp__bmo-pc__dms_ipc', { target: 'smartTimer', function: 'add', args: [30] }, 't1');
  c.on().toolEnd('t1', false, 'FAILED: No timer');
  c.on().delta('Aucun minuteur ne tourne.');
  c.on().result(result);
  await until(() => !!c.done());
  assert.deepEqual(
    c.sent.map((s) => s.model),
    ['claude-opus-5-5'],
  );
  assert.equal(c.done()?.by, undefined);
});

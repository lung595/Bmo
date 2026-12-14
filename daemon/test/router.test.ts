// The automatic model: which messages the small model takes, and the conversation that follows it (the model the
// CLI runs, the reply's "· auto", the big model on demand).
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ModelRef, ServerEvent } from '../../shared/protocol.ts';
import { Approvals } from '../src/approvals.ts';
import { Conversation } from '../src/conversation.ts';
import { ClaudeCliBrain, type CliFactory } from '../src/providers/claude-cli.ts';
import type { Brains } from '../src/providers/hub.ts';
import { route } from '../src/router.ts';
import type { SessionHandlers } from '../src/session.ts';

test('the small model takes plain requests; why, fixing, installing, pictures, long or multi-step go big', () => {
  for (const t of [
    'il reste combien de batterie ?',
    'quelle heure est-il ?',
    'raconte-moi une blague',
    "c'est quoi mon IP ?",
  ])
    assert.equal(route(t, 0, null).small, true, t);
  for (const t of [
    'pourquoi mon wifi est lent ?',
    'mon imprimante ne marche plus',
    'installe vlc',
    'mets à jour le système',
    'fais une sauvegarde de Documents',
    'écris un script qui renomme mes photos',
    'ouvre firefox puis va sur le bureau 2',
    'how do I share my screen?',
    'x'.repeat(200),
  ])
    assert.equal(route(t, 0, null).small, false, t);
  assert.deepEqual(route('quelle heure est-il ?', 1, null), { small: false, why: 'a picture' });
  // "IP fixe" is not "fix"
  assert.equal(route('connecte-moi en IP fixe sur Maison', 0, null).small, true);
  // a follow-up stays with the model of the turn before
  assert.deepEqual(route('oui vas-y', 0, false), { small: false, why: 'a follow-up' });
  assert.deepEqual(route('ok', 0, true), { small: true, why: 'a follow-up' });
  // a yes or a thanks that asks for more is not a follow-up
  for (const t of [
    'ok, pourquoi le wifi plante après la mise en veille ?',
    'non, écris plutôt une lettre de motivation pour ce poste',
    'merci, now explain why my GPU crashes when I play games',
  ])
    assert.equal(route(t, 0, true).small, false, t);
  // a word that starts with an accent still counts
  assert.deepEqual(route('écris un poème sur la mer', 0, true), { small: false, why: 'ecris' });
});

const silent = { warm() {}, begin: () => 'u', add() {}, end() {}, line() {}, stop() {}, close() {}, setEngine() {} };
const tick = () => new Promise((r) => setTimeout(r, 5));

async function open(routing: boolean, local?: { model: string; small: ModelRef | null }) {
  const evs: ServerEvent[] = [];
  const models: string[] = [];
  let on!: SessionHandlers;
  const cli: CliFactory = (args, h) => {
    on = h;
    return {
      write: () => {
        const a = args();
        models.push(a[a.indexOf('--model') + 1]);
      },
      stop: () => {},
    };
  };
  const brain = new ClaudeCliBrain(null, 'mcp', cli);
  const settings = {
    provider: local ? 'ollama' : 'claude',
    model: local?.model ?? 'claude-opus-5-5',
    pins: [],
    failover: { on: false, chain: [] },
    speed: {
      quick: true,
      profile: false,
      routing: { on: routing, small: { provider: 'claude', model: 'claude-haiku-5-5' }, local: local?.small ?? null },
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
    call: async () => ({ ok: true, text: 'ok' }),
  } as unknown as Brains;
  const conv = new Conversation(null, {
    broadcast: (e) => evs.push(e),
    approvals: new Approvals(() => {}),
    speaker: silent,
    touch: () => {},
    historyFile: join(await mkdtemp(join(tmpdir(), 'bmo-r-')), 'history.json'),
    now: () => Date.now(),
    brains,
  });
  const ask = async (text: string, big = false) => {
    conv.say(text, [], undefined, false, big);
    await tick();
    on.delta('ok');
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
    await tick();
    return (evs.findLast((e) => e.type === 'done') as Extract<ServerEvent, { type: 'done' }>).by;
  };
  return { models, ask };
}

test('routing on: the small model answers a plain request and says so; why goes to the big one; big on demand', async () => {
  const c = await open(true);
  assert.equal(await c.ask('il reste combien de batterie ?'), 'claude-haiku-5-5 · auto');
  assert.equal(await c.ask('pourquoi elle baisse si vite ?'), undefined);
  // the follow-up stays big
  assert.equal(await c.ask('ok'), undefined);
  // the reply's "ask the big model": the same question, the model the user picked
  assert.equal(await c.ask('il reste combien de batterie ?', true), undefined);
  assert.deepEqual(c.models, ['claude-haiku-5-5', 'claude-opus-5-5', 'claude-opus-5-5', 'claude-opus-5-5']);
});

test('routing off: the model the user picked answers everything', async () => {
  const c = await open(false);
  assert.equal(await c.ask('il reste combien de batterie ?'), undefined);
  assert.deepEqual(c.models, ['claude-opus-5-5']);
});

test('a local brain stays local: no small model unless one is picked, never the cloud one by default', async () => {
  const alone = await open(true, { model: 'qwen3:14b', small: null });
  assert.equal(await alone.ask('il reste combien de batterie ?'), undefined);
  assert.deepEqual(alone.models, ['qwen3:14b']);
  const routed = await open(true, { model: 'qwen3:14b', small: { provider: 'ollama', model: 'qwen3:1.7b' } });
  assert.equal(await routed.ask('il reste combien de batterie ?'), 'qwen3:1.7b · auto');
  assert.equal(await routed.ask('pourquoi elle baisse si vite ?'), undefined);
  assert.deepEqual(routed.models, ['qwen3:1.7b', 'qwen3:14b']);
});

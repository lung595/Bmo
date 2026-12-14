// The brains' small parts: errors in words with no key in them, prices, the text a new brain starts from, the
// settings file read defensively, the prompt without hands.
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { actionLog, DidFilter, dropDid, withActions } from '../src/action-log.ts';
import { systemPrompt } from '../src/prompt.ts';
import { AiSdkBrain, plainMessages } from '../src/providers/ai-sdk.ts';
import { Catalog } from '../src/providers/catalog.ts';
import { transcript } from '../src/providers/claude-cli.ts';
import { explain, scrub } from '../src/providers/errors.ts';
import { type ModelsDev, priceOf } from '../src/providers/models-dev.ts';
import { PROVIDER_DEFS } from '../src/providers/registry.ts';
import { defaults, loadSettings } from '../src/providers/settings.ts';
import { BrainError } from '../src/providers/types.ts';

const o = { url: 'http://localhost:11434/v1', model: 'm', key: 'sk-secret-key-123456' };

test('errors: in words, by cause, never with the key', () => {
  const api = (statusCode: number, responseBody = '') =>
    Object.assign(new Error('API call failed'), { statusCode, responseBody });
  assert.match(explain(api(401), PROVIDER_DEFS.openai, o).message, /^OpenAI refused the key \(401\)/);
  assert.equal(explain(api(401), PROVIDER_DEFS.openai, o).kind, 'auth');
  assert.match(explain(api(401), PROVIDER_DEFS.ollama, o).message, /may need a key/);
  // listing the models (no model yet) at a wrong URL points at the URL
  assert.match(explain(api(404), PROVIDER_DEFS.openai, { ...o, model: '' }).message, /^Nothing answers at /);
  const leak = explain(
    api(400, JSON.stringify({ error: { message: `bad key sk-secret-key-123456` } })),
    PROVIDER_DEFS.openai,
    o,
  );
  assert.doesNotMatch(leak.message, /secret/);
  // through retries and causes, to the network's code
  const refused = { lastError: { cause: { cause: Object.assign(new Error('connect'), { code: 'ECONNREFUSED' }) } } };
  assert.equal(
    explain(refused, PROVIDER_DEFS.lmstudio, o).message,
    'LM Studio is not running at http://localhost:11434/v1.',
  );
  assert.match(explain(refused, PROVIDER_DEFS.anthropic, o).message, /Cannot reach Anthropic/);
  assert.equal(explain(new BrainError('quota', 'x'), PROVIDER_DEFS.openai, o).kind, 'quota');
  assert.equal(scrub('Bearer abc.def and sk-proj-AAAAAAAAAAAA', ''), 'Bearer •••• and ••••');
});

test('prices: per million tokens, cache reads at their own price', () => {
  assert.equal(priceOf({ in: 2, out: 8 }, { in: 1_000_000, out: 500_000 }), 6);
  assert.equal(
    +priceOf(
      { in: 3, out: 15, cacheRead: 0.3, cacheWrite: 3.75 },
      { in: 1000, out: 0, cacheRead: 800, cacheWrite: 100 },
    ).toFixed(6),
    +((100 * 3 + 800 * 0.3 + 100 * 3.75) / 1e6).toFixed(6),
  );
});

test('another brain starts from the text: messages for the AI SDK, a block for the CLI', () => {
  const carry = [
    { role: 'user' as const, text: 'hi', at: 1 },
    { role: 'bmo' as const, text: 'beep', at: 2 },
    { role: 'bmo' as const, text: '', at: 3 },
  ];
  assert.deepEqual(plainMessages(carry), [
    { role: 'user', content: 'hi' },
    { role: 'assistant', content: 'beep' },
  ]);
  assert.equal(transcript(carry), '(Our conversation so far:\nUser: hi\nBMO: beep)\n\n');
  assert.equal(transcript([]), '');
});

test("a tool's picture (a screenshot) is saved as a word, never as its data", () => {
  const output = {
    type: 'content',
    value: [
      { type: 'file', mediaType: 'image/jpeg', data: { type: 'data', data: 'AAAA'.repeat(5000) } },
      { type: 'text', text: 'Screenshot of the screen DP-2.' },
    ],
  };
  const shot = { role: 'tool', content: [{ type: 'tool-result', toolCallId: 't1', toolName: 'screenshot', output }] };
  const brain = new AiSdkBrain(
    PROVIDER_DEFS.openai,
    { endpoint: async () => ({ key: '', url: '' }), tools: async () => ({}) },
    { exchanges: [{ at: 1, messages: [shot as any] }] },
  );
  const saved = brain.snapshot().exchanges[0].messages[0] as any;
  assert.deepEqual(saved.content[0].output, {
    type: 'content',
    value: [
      { type: 'text', text: '[picture]' },
      { type: 'text', text: 'Screenshot of the screen DP-2.' },
    ],
  });
});

test('the action log: each tool with its outcome, each command with its state', () => {
  const cmd = (state: any, code?: number) => ({
    id: 'a',
    title: 't',
    command: 'dnf upgrade',
    why: '',
    admin: true,
    kind: 'shell',
    state,
    out: '',
    ...(code === undefined ? {} : { code }),
  });
  const user = {
    role: 'user' as const,
    text: 'next song, then update',
    at: 1,
    tools: ['media_control', 'run_shell', 'volume'],
    did: [
      { name: 'media_control', input: '{"action":"next"}', ok: true, result: 'ok' },
      { name: 'run_shell', input: '{"command":"dnf upgrade"}', ok: false, result: 'Denied by the user.' },
      { name: 'volume', input: '{"level":300}', ok: false, result: 'out of range' },
    ],
    changes: ['Volume 30%'],
  };
  assert.equal(
    actionLog(user, { role: 'bmo', text: '', at: 2, cmds: [cmd('denied')] }),
    '[BMO did: media_control {"action":"next"} → ok; volume {"level":300} → FAILED: out of range; ' +
      'run_shell `dnf upgrade` → refused by the user, not run; changed: Volume 30%]',
  );
  assert.match(actionLog(user, { role: 'bmo', text: '', at: 2, cmds: [cmd('done', 1)] }), /ran, FAILED with exit 1/);
  // a call whose answer meant nothing was done (exit 0, "No timer"): failed, with its reason
  assert.match(
    actionLog(user, { role: 'bmo', text: '', at: 2, cmds: [{ ...cmd('done', 1), failed: 'No timer' }] }),
    /`dnf upgrade` → ran, FAILED: No timer;/,
  );
  // no command kept: the call's own outcome
  assert.match(actionLog(user), /run_shell \{"command":"dnf upgrade"\} → FAILED: Denied by the user\./);
  // an old exchange: names only; nothing done: no log
  assert.equal(
    actionLog({ role: 'user', text: 'x', at: 1, tools: ['wifi'], widgets: ['network'] }),
    '[BMO did: wifi (outcome not recorded); showed the network card]',
  );
  assert.equal(actionLog({ role: 'user', text: 'hi', at: 1, tools: [] }), '');
  // in the carried conversation: after the reply, or alone when the reply never came
  const carried = withActions([
    { role: 'user', text: 'flip', at: 1, did: [{ name: 'bmo_act', input: '{"move":"frontflip"}', ok: true }] },
    { role: 'bmo', text: 'Flip!', at: 2 },
    { role: 'user', text: 'hi', at: 3 },
    { role: 'bmo', text: 'Hi.', at: 4 },
    { role: 'user', text: 'update', at: 5, did: [{ name: 'run_shell' }] },
  ]);
  assert.deepEqual(
    carried.map((m) => m.text),
    [
      'flip',
      'Flip!\n[BMO did: bmo_act {"move":"frontflip"} → ok]',
      'hi',
      'Hi.',
      'update',
      '[BMO did: run_shell → no result (cut short)]',
    ],
  );
});

test('settings: a broken or odd file gives safe values', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-s-'));
  const f = join(dir, 'providers.json');
  assert.equal((await loadSettings(f)).provider, 'claude');
  await writeFile(
    f,
    JSON.stringify({
      provider: 'nope',
      model: 'has space',
      urls: { ollama: 'http://x', bogus: 'y' },
      pins: [{ provider: 'openai', model: 'gpt-x' }, { provider: 'zz', model: 'a' }, null],
      overrides: { 'openai/gpt-x': 'off', 'a/b': 'maybe' },
      failover: { on: 'yes', chain: [{ provider: 'ollama', model: 'q' }] },
      speed: { quick: 'no', routing: { on: false, small: { provider: 'zz', model: 'a' } } },
      masks: { openai: '•••• 1a2b', anthropic: 'sk-full-key-leaked' },
      local: { keep: 'forever', idleMin: 0.5 },
    }),
  );
  const s = await loadSettings(f);
  assert.deepEqual(s, {
    provider: 'claude',
    model: defaults().model,
    urls: { ollama: 'http://x' },
    pins: [{ provider: 'openai', model: 'gpt-x' }],
    overrides: { 'openai/gpt-x': 'off' },
    failover: { on: false, chain: [{ provider: 'ollama', model: 'q' }] },
    speed: {
      quick: true,
      profile: true,
      warm: true,
      routing: { on: false, small: { provider: 'claude', model: 'claude-haiku-5-5' }, local: null },
    },
    masks: { openai: '•••• 1a2b' },
    local: { keep: 'island', idleMin: 5 },
  });
  await writeFile(f, '{ broken');
  assert.equal((await loadSettings(f)).pins.length, 4);
});

test('the prompt: hands asleep without tools, the skills index with them', () => {
  const skills = [{ name: 'songs', description: 'Make up songs', body: '...' }];
  const off = systemPrompt('fr', { tools: false, skills });
  assert.match(off, /your hands are asleep/);
  assert.doesNotMatch(off, /bmo_act|load_skill/);
  const on = systemPrompt('fr', { skills });
  assert.match(on, /- songs: Make up songs$/);
  assert.match(on, /French unless they clearly use another/);
  // every brain, hands or not: no action claimed without its tool, and the record trusted
  for (const p of [on, off]) {
    assert.match(p, /Never say an action is done unless you called its tool in this very turn and it succeeded/);
    assert.match(p, /\[BMO did: \.\.\.\]/);
    assert.match(p, /<say mood=/);
    // numbers as a chart or a table: the fences reach the model as written
    assert.match(p, /```bars then lines like "niri: 1241 MB"/);
    assert.match(p, /```gauge then lines like "Disk \/: 120\/500 GB"/);
  }
});

test("two fetches of one provider's list at once both keep it on disk, neither fails on the other's file", async () => {
  const dev = { all: () => [], find: () => undefined } as unknown as ModelsDev;
  const c = new Catalog(dev);
  const got = await Promise.all(Array.from({ length: 6 }, () => c.list('claude', '', '', true)));
  assert.deepEqual(
    got.map((g) => g.error),
    got.map(() => undefined),
  );
});

test('the [BMO did: …] filter drops only whole lines of that shape, and holds a line only while it may be one', () => {
  assert.equal(dropDid('[BMO did: rizz]\n\nVoilà'), 'Voilà');
  assert.equal(dropDid('Flip!\n[BMO did: bmo_act {"move":"frontflip"} → ok]'), 'Flip!\n');
  assert.equal(dropDid('[BMO did: x] puis du texte'), '[BMO did: x] puis du texte');
  assert.equal(dropDid('[lien](x)\n[BMO a dit]'), '[lien](x)\n[BMO a dit]');
  const f = new DidFilter();
  // held while it may become one, let through the moment it cannot
  assert.equal(f.push('[BMO'), '');
  assert.equal(f.push(' a'), '[BMO a');
  assert.equal(f.push(' fini\nok'), ' fini\nok');
  assert.equal(f.end(), '');
});

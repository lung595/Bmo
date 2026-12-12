// The brains' small parts: errors in words with no key in them, prices, the text a new brain starts from, the
// settings file read defensively, the prompt without hands.
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { systemPrompt } from '../src/prompt.ts';
import { plainMessages } from '../src/providers/ai-sdk.ts';
import { transcript } from '../src/providers/claude-cli.ts';
import { explain, scrub } from '../src/providers/errors.ts';
import { priceOf } from '../src/providers/models-dev.ts';
import { PROVIDER_DEFS } from '../src/providers/registry.ts';
import { loadSettings } from '../src/providers/settings.ts';
import { BrainError } from '../src/providers/types.ts';

const o = { url: 'http://localhost:11434/v1', model: 'm', key: 'sk-secret-key-123456' };

test('errors: in words, by cause, never with the key', () => {
  const api = (statusCode: number, responseBody = '') =>
    Object.assign(new Error('API call failed'), { statusCode, responseBody });
  assert.match(explain(api(401), PROVIDER_DEFS.openai, o).message, /^OpenAI refused the key \(401\)/);
  assert.equal(explain(api(401), PROVIDER_DEFS.openai, o).kind, 'auth');
  assert.match(explain(api(401), PROVIDER_DEFS.ollama, o).message, /may need a key/);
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
      masks: { openai: '•••• 1a2b', anthropic: 'sk-full-key-leaked' },
    }),
  );
  const s = await loadSettings(f);
  assert.deepEqual(s, {
    provider: 'claude',
    model: s.model,
    urls: { ollama: 'http://x' },
    pins: [{ provider: 'openai', model: 'gpt-x' }],
    overrides: { 'openai/gpt-x': 'off' },
    failover: { on: false, chain: [{ provider: 'ollama', model: 'q' }] },
    masks: { openai: '•••• 1a2b' },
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
});

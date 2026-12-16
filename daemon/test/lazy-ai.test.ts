// An AI SDK brain made at its first use (providers/lazy-ai.ts): before it, its saved exchanges are kept, forgotten
// and reset as the brain itself would; its first turn loads it with what is left.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LazyAiBrain } from '../src/providers/lazy-ai.ts';
import { PROVIDER_DEFS } from '../src/providers/registry.ts';

const deps = { endpoint: async () => ({ key: '', url: '' }), tools: async () => ({}) };
const saved = () => ({
  exchanges: [
    { at: 1, messages: [{ role: 'user' as const, content: 'un' }] },
    { at: 2, messages: [{ role: 'user' as const, content: 'deux' }] },
  ],
});

test('a lazy AI brain keeps, forgets and resets its saved exchanges before it loads', () => {
  const b = new LazyAiBrain(PROVIDER_DEFS.openai, deps, saved());
  assert.deepEqual(b.snapshot(), saved());
  assert.equal(b.forget(1), true);
  assert.deepEqual(
    (b.snapshot() as { exchanges: { at: number }[] }).exchanges.map((x) => x.at),
    [2],
  );
  b.reset();
  assert.deepEqual(b.snapshot(), { exchanges: [] });
  // an older file's plain messages: nothing to drop one from
  assert.equal(new LazyAiBrain(PROVIDER_DEFS.openai, deps, { messages: [] } as never).forget(1), false);
});

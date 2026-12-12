// The brains as the menu and the settings show them (qml/common/models.mjs).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { facts, groups, isPinned, search, tokens } from '../../qml/common/models.mjs';

const m = (provider: string, id: string, extra = {}) => ({
  provider,
  id,
  name: id,
  about: '',
  window: 0,
  price: null,
  ...extra,
});

test('groups: by provider in the daemon order, empty ones left out', () => {
  const providers = [
    { id: 'claude', name: 'Claude subscription', kind: 'cli', ready: true },
    { id: 'openai', name: 'OpenAI', kind: 'api', ready: false },
    { id: 'ollama', name: 'Ollama', kind: 'local', ready: true },
  ];
  const g = groups([m('ollama', 'q'), m('claude', 'a'), m('ollama', 'r')], providers);
  assert.deepEqual(
    g.map((x: any) => [x.id, x.models.map((y: any) => y.id)]),
    [
      ['claude', ['a']],
      ['ollama', ['q', 'r']],
    ],
  );
});

test('facts: context, price per million, free when local', () => {
  assert.equal(tokens(128000), '128k');
  assert.equal(tokens(1048576), '1M');
  assert.equal(tokens(0), '');
  assert.equal(facts(m('openai', 'x', { window: 400000, price: { in: 1.25, out: 10 } })), '400k context · $1.25 / $10');
  assert.equal(facts(m('ollama', 'x', { price: { in: 0, out: 0 } })), 'free');
  assert.equal(facts(m('claude', 'x', { about: 'strongest', window: 1e6 })), 'strongest · 1M context');
});

test('search: every word, pinned first, capped', () => {
  const list = Array.from({ length: 3000 }, (_, i) => m('openrouter', `vendor/model-${i}`, { name: `Model ${i}` }));
  const pins = [{ provider: 'openrouter', model: 'vendor/model-2999' }];
  const r = search(list, 'model 99', pins, 5);
  assert.equal(r.length, 5);
  assert.equal(r[0].id, 'vendor/model-2999');
  assert.ok(r.every((x: any) => /99/.test(x.id)));
  assert.equal(search(list, '', [], 0).length, 3000);
  assert.equal(isPinned(pins, 'openrouter', 'vendor/model-2999'), true);
  assert.equal(isPinned(pins, 'openai', 'vendor/model-2999'), false);
});

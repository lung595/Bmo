// The chat's dictionary panel: its field adds a word, or a replacement written with an arrow.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { entryOf } from '../../qml/chat/dictionary.mjs';

test('the field: a word, or heard → written; an empty side adds nothing', () => {
  assert.deepEqual(entryOf('  Quickshell '), { addWord: 'Quickshell' });
  assert.deepEqual(entryOf('Adventure Time'), { addWord: 'Adventure Time' });
  for (const t of ['bimo → BMO', 'bimo->BMO', 'bimo  =>  BMO'])
    assert.deepEqual(entryOf(t), { addRule: { heard: 'bimo', written: 'BMO' } }, t);
  assert.deepEqual(entryOf('quick shell -> Quickshell'), { addRule: { heard: 'quick shell', written: 'Quickshell' } });
  for (const t of ['', '   ', 'bimo ->', '-> BMO', 'a -> b -> c']) assert.equal(entryOf(t), null, t);
});

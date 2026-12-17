import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exportChat } from '../../shared/export.ts';

test('a chat exports as Claude Code writes it', () => {
  const text = exportChat([
    {
      role: 'user',
      text: 'play something\nloud',
      at: 1,
      did: [{ name: 'music', input: 'play  x', ok: true, result: 'a\nb\nc\nd' }],
    },
    { role: 'bmo', text: 'Done.', at: 2 },
    { role: 'user', text: 'again', at: 3, did: [{ name: 'music', ok: false }] },
    { role: 'bmo', text: 'Cut', at: 4, interrupted: true },
  ]);
  assert.equal(
    text,
    '❯ play something\n  loud\n\n● music(play x)\n  ⎿  a\n     b\n     c\n     … +1 lines\n\n● Done.\n\n❯ again\n\n● music()\n  ⎿  failed\n\n● Cut […interrupted]\n',
  );
  assert.equal(exportChat([]), '');
});

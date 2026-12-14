// `heybmo "…"` in a terminal: it ends when the turn does, a brain that dies mid-reply included
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { startDaemon } from './fakes.ts';

// claude says its first words, then quits
const CLAUDE = `#!/usr/bin/env node
require('readline').createInterface({ input: process.stdin }).on('line', () => {
  console.log(JSON.stringify({ type: 'stream_event', event: { delta: { type: 'text_delta', text: 'une ' } } }));
  setTimeout(() => process.exit(1), 100);
});
`;

test('the brain quits after its first words: the command ends, with code 1', async () => {
  const d = await startDaemon({ claude: CLAUDE });
  try {
    const p = spawn(process.execPath, [join(import.meta.dirname, '../src/main.ts'), 'hi'], { env: d.env });
    let out = '';
    p.stdout.on('data', (b) => {
      out += b;
    });
    const t = setTimeout(() => p.kill(), 20000);
    const code = await new Promise((r) => p.on('exit', (c) => r(c)));
    clearTimeout(t);
    assert.equal(code, 1, `it hung; it printed: ${out}`);
    assert.match(out, /une/);
  } finally {
    await d.stop();
  }
});

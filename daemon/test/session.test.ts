// The arguments claude runs with, and the reply language they carry.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { claudeArgs } from '../src/session.ts';

test('reply language: fr and en tip unclear words, auto and junk keep the plain line', () => {
  const prompt = (lang?: string) => {
    const a = claudeArgs('m', 's', { lang });
    return a[a.indexOf('--system-prompt') + 1];
  };
  assert.match(prompt('fr'), /French unless they clearly use another/);
  assert.match(prompt('en'), /English unless they clearly use another/);
  for (const l of ['auto', undefined, 'xx', 'toString', '__proto__'])
    assert.match(prompt(l), /^- Answer in the language the user writes or speaks to you in\.$/m);
});

test('every reply starts with the spoken English block, and the reply language rules stay', () => {
  const a = claudeArgs('m', 's', { lang: 'fr' });
  const p = a[a.indexOf('--system-prompt') + 1];
  assert.match(p, /always starts with a <say mood="\.\.\.">\.\.\.<\/say> block/);
  assert.match(p, /The block is always in English/);
  assert.match(p, /French unless they clearly use another/);
  assert.match(p, /You are BMO/);
});

test('a saved session is resumed, a new one gets its id, fast lowers the effort', () => {
  const a = claudeArgs('m', '/srv.ts', { session: 's1', resume: true, fast: true });
  assert.deepEqual(a.slice(a.indexOf('--resume'), a.indexOf('--resume') + 2), ['--resume', 's1']);
  assert.deepEqual(a.slice(a.indexOf('--effort'), a.indexOf('--effort') + 2), ['--effort', 'low']);
  const b = claudeArgs('m', '/srv.ts', { session: 's2' });
  assert.equal(b[b.indexOf('--session-id') + 1], 's2');
  assert.equal(b.includes('--effort'), false);
  assert.ok(claudeArgs('m', '/srv.ts').includes('--no-session-persistence'));
  assert.match(b[b.indexOf('--mcp-config') + 1], /"args":\["\/srv.ts"\]/);
});

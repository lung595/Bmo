// The keys: the keyring through a fake `secret-tool`, the 0600 file without one, and what a key may look like.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { cleanKey, Keys, maskKey } from '../src/keys.ts';
import { fakeSecretTool } from './fakes.ts';

test('a key: whitespace and line breaks go, junk is refused, the mask shows the end', () => {
  assert.equal(cleanKey('  sk-abc 123\n456\r\n'), 'sk-abc123456');
  assert.equal(cleanKey(''), null);
  assert.equal(cleanKey('short'), null);
  assert.equal(cleanKey('sk-é-not-ascii-key'), null);
  assert.equal(maskKey('sk-0123456789ab1a2b'), '•••• 1a2b');
  assert.equal(maskKey(''), '');
});

test('keyring: stored, looked up, cleared; nothing in the file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-k-'));
  const restore = await fakeSecretTool(dir);
  try {
    const file = join(dir, 'keys.json');
    const keys = new Keys(file);
    assert.equal(await keys.where(), 'keyring');
    assert.equal(await keys.get('openai'), '');
    assert.equal(await keys.set('openai', ' sk-test-0000 1a2b\n'), true);
    // a fresh reader finds it in the keyring, with the attributes the user can search
    const ring = JSON.parse(await readFile(join(dir, 'keyring.json'), 'utf8'));
    assert.equal(ring['service=heybmo provider=openai'], 'sk-test-00001a2b');
    assert.equal(await new Keys(file).get('openai'), 'sk-test-00001a2b');
    await assert.rejects(stat(file));
    await keys.clear('openai');
    assert.equal(await new Keys(file).get('openai'), '');
  } finally {
    restore();
  }
});

test('no secret service: the keys go to a 0600 file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-k-'));
  const restore = await fakeSecretTool(dir, { down: true });
  try {
    const file = join(dir, 'conf', 'keys.json');
    const keys = new Keys(file);
    assert.equal(await keys.where(), 'file');
    assert.equal(await keys.set('anthropic', 'sk-ant-xxxxxxxx'), true);
    assert.equal(await keys.set('openai', 'nope'), false);
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    assert.equal((await stat(join(dir, 'conf'))).mode & 0o777, 0o700);
    assert.equal(await new Keys(file).get('anthropic'), 'sk-ant-xxxxxxxx');
    await keys.clear('anthropic');
    await assert.rejects(stat(file));
  } finally {
    restore();
  }
});

test('no secret-tool at all: the file too', async () => {
  const path = process.env.PATH;
  process.env.PATH = '/nonexistent';
  try {
    const dir = await mkdtemp(join(tmpdir(), 'bmo-k-'));
    const keys = new Keys(join(dir, 'keys.json'));
    assert.equal(await keys.where(), 'file');
    assert.equal(await keys.set('openrouter', 'sk-or-v1-abcdef'), true);
    assert.equal(await new Keys(join(dir, 'keys.json')).get('openrouter'), 'sk-or-v1-abcdef');
  } finally {
    process.env.PATH = path;
  }
});

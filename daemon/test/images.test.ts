// Pictures sent with a message: only absolute paths of known types under the API's limit are read.
import assert from 'node:assert/strict';
import { chmod, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readImages } from '../src/images.ts';

test('pictures: read in base64, the rest skipped', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-i-'));
  await writeFile(join(dir, 'a.PNG'), 'png!');
  await writeFile(join(dir, 'big.jpg'), Buffer.alloc((5 << 20) + 1));
  const { blocks, skipped } = await readImages([
    join(dir, 'a.PNG'),
    'rel.png',
    '/etc/passwd',
    join(dir, 'big.jpg'),
    join(dir, 'none.gif'),
    7,
  ]);
  assert.deepEqual(blocks, [
    {
      type: 'image',
      source: { type: 'base64', media_type: 'image/png', data: Buffer.from('png!').toString('base64') },
    },
  ]);
  assert.deepEqual(skipped, ['rel.png', '/etc/passwd', join(dir, 'big.jpg'), join(dir, 'none.gif'), '7']);
  assert.deepEqual(await readImages('nope'), { blocks: [], skipped: [] });
});

test('pictures: one that cannot be read is skipped, not thrown', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-i-'));
  const f = join(dir, 'locked.png');
  await writeFile(f, 'png!');
  await chmod(f, 0);
  assert.deepEqual(await readImages([f]), { blocks: [], skipped: [f] });
});

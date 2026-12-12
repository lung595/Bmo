// BMO's skills: the folder read, the frontmatter parsed, the bad ones left out.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadSkills, parseSkill } from '../../shared/skills.ts';

test('a skill: name and description from the frontmatter, the folder name without one', () => {
  assert.deepEqual(parseSkill('---\nname: "music"\ndescription: Play songs\n---\n\nDo it.\n', 'x'), {
    name: 'music',
    description: 'Play songs',
    body: 'Do it.',
  });
  assert.deepEqual(parseSkill('Just text', 'plain'), { name: 'plain', description: '', body: 'Just text' });
  assert.equal(parseSkill('---\nname: bad name!\n---\nx', 'f'), null);
  assert.equal(parseSkill('---\nname: empty\n---\n', 'f'), null);
});

test('the folder: each SKILL.md, sorted; none when the folder is missing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-sk-'));
  assert.deepEqual(await loadSkills(join(dir, 'nothing')), []);
  for (const [n, body] of [
    ['b', '---\nname: beta\ndescription: B\n---\nbb'],
    ['a', '---\nname: alpha\ndescription: A\n---\naa'],
    ['broken', ''],
  ]) {
    await mkdir(join(dir, n));
    await writeFile(join(dir, n, 'SKILL.md'), body);
  }
  await mkdir(join(dir, 'nofile'));
  assert.deepEqual(
    (await loadSkills(dir)).map((s) => s.name),
    ['alpha', 'beta'],
  );
});

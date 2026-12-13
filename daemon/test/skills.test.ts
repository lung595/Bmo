// BMO's skills: the folder read, the frontmatter parsed, the bad ones left out; only three sources (his folder,
// caveman and ponytail from Claude Code's plugins), the same index for every brain, his folder seeded once.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { borrowedDirs, loadSkills, parseSkill, SEED_DIR, seedSkills } from '../../shared/skills.ts';
import { systemPrompt } from '../src/prompt.ts';
import { claudeArgs } from '../src/session.ts';

const skill = async (dir: string, name: string, more = '') => {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'SKILL.md'), `---\nname: ${name}\ndescription: ${name} things${more}\n---\nDo ${name}.\n`);
};

test('a skill: name and description from the frontmatter, the folder name without one', () => {
  assert.deepEqual(parseSkill('---\nname: "music"\ndescription: Play songs\n---\n\nDo it.\n', 'x'), {
    name: 'music',
    description: 'Play songs',
    body: 'Do it.',
  });
  assert.deepEqual(parseSkill('Just text', 'plain'), { name: 'plain', description: '', body: 'Just text' });
  assert.equal(parseSkill('---\nname: bad name!\n---\nx', 'f'), null);
  assert.equal(parseSkill('---\nname: empty\n---\n', 'f'), null);
  // a block description (> or |), as caveman's and ponytail's are written
  assert.equal(
    parseSkill('---\nname: cave\ndescription: >\n  Terse voice.\n  Use for less tokens.\nlicense: MIT\n---\nx', 'f')
      ?.description,
    'Terse voice. Use for less tokens.',
  );
});

test('the sources: his folder, then caveman and ponytail where Claude Code installed them; nothing else', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bmo-cc-'));
  const claude = join(root, 'claude');
  const plug = (p: string) => join(claude, 'plugins/cache', p);
  // caveman and ponytail carry other skills too; another plugin and the user's own skills must stay out
  await skill(join(plug('caveman/4.1.0'), 'skills/caveman'), 'caveman');
  await skill(join(plug('caveman/4.1.0'), 'skills/caveman-commit'), 'caveman-commit');
  await skill(join(plug('ponytail/5.3.3'), 'skills/ponytail'), 'ponytail');
  await skill(join(plug('ponytail/5.3.3'), 'skills/ponytail-audit'), 'ponytail-audit');
  await skill(join(plug('other/1.0.0'), 'skills/other'), 'other');
  await skill(join(claude, 'skills/mine'), 'mine');
  await writeFile(
    join(claude, 'plugins/installed_plugins.json'),
    JSON.stringify({
      version: 2,
      plugins: {
        'ponytail@ponytail': [{ scope: 'user', installPath: plug('ponytail/5.3.3') }],
        'other@market': [{ scope: 'user', installPath: plug('other/1.0.0') }],
        'caveman@caveman': [{ scope: 'user', installPath: plug('caveman/4.1.0') }],
      },
    }),
  );
  const own = join(root, 'bmo');
  await skill(join(own, 'niri'), 'niri');
  await skill(join(own, 'dms'), 'dms');
  const was = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = claude;
  try {
    assert.deepEqual(await borrowedDirs(), [
      join(plug('caveman/4.1.0'), 'skills/caveman'),
      join(plug('ponytail/5.3.3'), 'skills/ponytail'),
    ]);
    const skills = await loadSkills(own);
    assert.deepEqual(
      skills.map((s) => s.name),
      ['dms', 'niri', 'caveman', 'ponytail'],
    );
    // every brain gets the same index; caveman is for his thinking and tool talk only
    const prompt = systemPrompt('fr', { skills });
    for (const n of ['dms', 'niri', 'caveman', 'ponytail']) assert.match(prompt, new RegExp(`\\n- ${n}: ${n} things`));
    assert.doesNotMatch(prompt, /caveman-commit|ponytail-audit|- other:|- mine:/);
    assert.match(
      prompt,
      /Think the caveman way[^\n]*never load caveman before acting[^\n]*Never in your replies or your <say> block/,
    );
    assert.doesNotMatch(systemPrompt('fr', { skills: skills.filter((s) => s.name !== 'caveman') }), /load caveman/);
    // a skill of his own may stand in for a borrowed one
    await skill(join(own, 'caveman'), 'caveman', ' (his)');
    assert.equal((await loadSkills(own)).find((s) => s.name === 'caveman')?.description, 'caveman things (his)');
    // no Claude Code at all: his own skills only
    process.env.CLAUDE_CONFIG_DIR = join(root, 'nothing');
    assert.deepEqual(await borrowedDirs(), []);
  } finally {
    process.env.CLAUDE_CONFIG_DIR = was;
  }
  // the claude brain stays isolated: no settings, no plugins, no tools of its own, only bmo-pc
  const args = claudeArgs('m', 'mcp.ts');
  assert.equal(args[args.indexOf('--setting-sources') + 1], '');
  assert.equal(args[args.indexOf('--tools') + 1], '');
  assert.ok(args.includes('--strict-mcp-config') && args.includes('--disable-slash-commands'));
});

test("his folder is seeded from the repo once per skill: the user's changes and deletions stay", async () => {
  const dir = join(await mkdtemp(join(tmpdir(), 'bmo-seed-')), 'skills');
  const repo = (await readdir(SEED_DIR)).sort();
  assert.deepEqual(repo, ['backup', 'dms', 'fedora-updates', 'moves', 'network', 'niri', 'pc-care', 'printer']);
  assert.deepEqual((await seedSkills(dir)).sort(), repo);
  assert.deepEqual(
    (await loadSkills(dir, [])).map((s) => s.name),
    repo,
  );
  // every seeded skill has a description for the index
  for (const s of await loadSkills(dir, [])) assert.ok(s.description.length > 20, s.name);
  await writeFile(join(dir, 'niri', 'SKILL.md'), '---\nname: niri\ndescription: mine\n---\nmine');
  await rm(join(dir, 'dms'), { recursive: true });
  assert.deepEqual(await seedSkills(dir), []);
  assert.equal(await readFile(join(dir, 'niri', 'SKILL.md'), 'utf8'), '---\nname: niri\ndescription: mine\n---\nmine');
  assert.deepEqual(
    (await loadSkills(dir, [])).map((s) => s.name),
    ['backup', 'fedora-updates', 'moves', 'network', 'niri', 'pc-care', 'printer'],
  );
  // a skill new in the repo arrives
  const from = await mkdtemp(join(tmpdir(), 'bmo-repo-'));
  await skill(join(from, 'fresh'), 'fresh');
  assert.deepEqual(await seedSkills(dir, from), ['fresh']);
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

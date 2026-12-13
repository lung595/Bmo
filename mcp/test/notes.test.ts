// The notes tool against a fake Obsidian vault in the test's temp folder: reads follow the Notes category of
// Settings › Approvals, every write, move or merge shows a card first (Allowed too), nothing is ever deleted (a
// merge sends the old note to the vault's .trash), .obsidian is never touched, and undo puts everything back.

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const here = import.meta.dirname;
const textOf = (r: any) => r.content.map((c: any) => c.text).join('');

const NOTES: Record<string, string> = {
  'Inbox/Pasta.md': '# Pasta\nBoil the water, salt it, cook the pasta 9 minutes.\n',
  'Inbox/Tomato sauce.md': '---\ntags: [food]\n---\nTomatoes, garlic, olive oil. Simmer slowly.\n',
  'Work/Meeting.md': '---\naliases: [standup]\ntags:\n  - work\n---\nStandup at nine with the team.\n',
  'Work/Meeting copy.md': '---\ntags:\n  - work\n---\nStandup at nine with the team!\n',
  'Long.md': `${'A long note about the garden and the vegetables we grow there. '.repeat(40)}\n`,
  '.obsidian/workspace.md': 'Pasta inside the settings folder',
};

// A vault, Obsidian's config naming it (and an older one), and the approvals; the user's never reach a test
async function desk(confirm: string, notes: string) {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-notes-'));
  const vault = join(dir, 'My vault');
  for (const [p, t] of Object.entries(NOTES)) {
    await mkdir(join(vault, p, '..'), { recursive: true });
    await writeFile(join(vault, p), t);
  }
  await mkdir(join(dir, 'obsidian'), { recursive: true });
  await writeFile(
    join(dir, 'obsidian', 'obsidian.json'),
    JSON.stringify({ vaults: { a: { path: join(dir, 'old'), ts: 1 }, b: { path: vault, ts: 2, open: true } } }),
  );
  await mkdir(join(dir, 'heybmo'), { recursive: true });
  await writeFile(join(dir, 'heybmo', 'approvals.json'), JSON.stringify({ level: 'readonly', notes, allow: [] }));
  const c = new Client({ name: 'test', version: '0' });
  const env = {
    ...process.env,
    BMO_CONFIRM: confirm,
    XDG_CONFIG_HOME: dir,
    XDG_RUNTIME_DIR: dir,
    XDG_CACHE_HOME: dir,
    XDG_DATA_HOME: dir,
    CLAUDE_CONFIG_DIR: dir,
  };
  await c.connect(
    new StdioClientTransport({ command: process.execPath, args: [join(here, '../src/main.ts')], env: env as any }),
  );
  const call = async (args: Record<string, unknown>) => {
    const r: any = await c.callTool({ name: 'notes', arguments: args });
    return { text: textOf(r), error: r.isError === true };
  };
  const note = (p: string) => readFile(join(vault, p), 'utf8');
  return { c, dir, vault, call, note };
}

// A fake daemon that keeps every card and answers each with yes
function daemon(dir: string) {
  const cards: any[] = [];
  const srv = createServer((s) => {
    s.on('error', () => {});
    createInterface({ input: s }).on('line', (l) => {
      const m = JSON.parse(l);
      if (m.type === 'ask') {
        cards.push(m);
        s.write(JSON.stringify({ type: 'answer', id: m.id, yes: true }) + '\n');
      }
    });
  }).listen(join(dir, 'heybmo.sock'));
  return { cards, close: () => srv.close() };
}

test('allowed: search and read run without a card; .obsidian and paths out of the vault are never reached', async () => {
  // BMO_CONFIRM=no: a card would say no, so an answer proves there was none
  const { c, call } = await desk('no', 'allowed');
  try {
    const s = await call({ action: 'search', query: 'pasta' });
    assert.match(s.text, /Inbox\/Pasta\.md/);
    assert.doesNotMatch(s.text, /\.obsidian/);
    assert.match((await call({ action: 'search', query: 'simmer garlic' })).text, /Inbox\/Tomato sauce\.md/);
    assert.match((await call({ action: 'search', query: 'nothing-like-this' })).text, /No note/);
    // by title or by path
    assert.match((await call({ action: 'read', note: 'Pasta' })).text, /Boil the water/);
    assert.match((await call({ action: 'read', note: 'Work/Meeting.md' })).text, /Standup at nine/);
    for (const bad of ['../secret', '/etc/passwd', '.obsidian/workspace', 'Nope'])
      assert.equal((await call({ action: 'read', note: bad })).error, true, bad);
    const list = (await call({ action: 'list' })).text;
    assert.match(list, /Inbox \(2\)/);
    assert.match(list, /work \(2\)/);
    // writes still ask, Allowed or not: the card said no, nothing changed
    assert.match((await call({ action: 'append', note: 'Pasta', text: 'more' })).text, /Denied/);
  } finally {
    await c.close();
  }
});

test('off refuses everything; ask shows a card for a search too', async () => {
  const off = await desk('yes', 'off');
  try {
    for (const args of [
      { action: 'search', query: 'pasta' },
      { action: 'create', note: 'X', text: 'x' },
    ]) {
      const r = await off.call(args);
      assert.equal(r.error, true);
      assert.match(r.text, /turned the Obsidian notes off/);
    }
    await assert.rejects(off.note('X.md'));
  } finally {
    await off.c.close();
  }
  const ask = await desk('no', 'ask');
  try {
    assert.match((await ask.call({ action: 'search', query: 'pasta' })).text, /Denied/);
  } finally {
    await ask.c.close();
  }
});

test('no vault: says so', async () => {
  const { c, dir, call } = await desk('yes', 'allowed');
  try {
    await writeFile(join(dir, 'obsidian', 'obsidian.json'), JSON.stringify({ vaults: {} }));
    const r = await call({ action: 'search', query: 'x' });
    assert.equal(r.error, true);
    assert.match(r.text, /No Obsidian vault/);
  } finally {
    await c.close();
  }
});

test('create and append: the card shows the lines added, then undo puts the vault back', async () => {
  const { c, dir, vault, call, note } = await desk('', 'allowed');
  const d = daemon(dir);
  try {
    assert.match(
      (await call({ action: 'create', note: 'Ideas/Garden', text: 'Plant tomatoes' })).text,
      /Ideas\/Garden\.md/,
    );
    assert.equal(await note('Ideas/Garden.md'), 'Plant tomatoes\n');
    assert.equal((await call({ action: 'create', note: 'Inbox/Pasta', text: 'x' })).error, true);
    await call({ action: 'append', note: 'Pasta', text: 'Add parmesan.' });
    assert.equal(await note('Inbox/Pasta.md'), NOTES['Inbox/Pasta.md'] + '\nAdd parmesan.\n');
    assert.deepEqual(
      d.cards.map((m) => [m.title, m.kind]),
      [
        ['Bmo wants to create a note', 'notes'],
        ['Bmo wants to add to a note', 'notes'],
      ],
    );
    assert.match(d.cards[0].detail, /Ideas\/Garden\.md\n\+ Plant tomatoes/);
    assert.match(d.cards[1].detail, /Inbox\/Pasta\.md\n[^+]*cook the pasta.*\n\+ Add parmesan\./);
    // undo the append, then the create: the created note goes to .trash, never deleted
    await call({ action: 'undo' });
    assert.equal(await note('Inbox/Pasta.md'), NOTES['Inbox/Pasta.md']);
    await call({ action: 'undo' });
    await assert.rejects(note('Ideas/Garden.md'));
    assert.deepEqual(await readdir(join(vault, '.trash')), ['Garden.md']);
    assert.match((await call({ action: 'undo' })).text, /Nothing to undo/);
    // the undo log lives outside the vault
    assert.ok((await readFile(join(dir, 'heybmo', 'notes-undo.json'), 'utf8')).length > 0);
    assert.equal(await note('.obsidian/workspace.md'), NOTES['.obsidian/workspace.md']);
  } finally {
    await c.close();
    d.close();
  }
});

test('sort: one card with the plan as a table, moves, tags and links; undo puts it all back', async () => {
  const { c, dir, call, note } = await desk('', 'ask');
  const d = daemon(dir);
  try {
    const plan = [
      { note: 'Pasta', to: 'Cooking', tags: ['food', '#recipe'], links: ['Tomato sauce'] },
      { note: 'Tomato sauce', to: 'Cooking', tags: ['food', 'sauce'] },
      { note: 'Work/Meeting', tags: ['team'] },
    ];
    const r = await call({ action: 'sort', plan });
    assert.equal(r.error, false, r.text);
    assert.equal(d.cards.length, 1);
    assert.equal(d.cards[0].title, 'Bmo wants to sort 3 notes');
    assert.equal(
      d.cards[0].detail,
      [
        'note | from | to | tags | links',
        'Pasta | Inbox | Cooking | +food +recipe | +[[Tomato sauce]]',
        'Tomato sauce | Inbox | Cooking | +sauce | ',
        'Meeting | Work | Work | +team | ',
      ].join('\n'),
    );
    assert.equal(
      await note('Cooking/Pasta.md'),
      '---\ntags:\n  - food\n  - recipe\n---\n# Pasta\nBoil the water, salt it, cook the pasta 9 minutes.\n\nRelated: [[Tomato sauce]]\n',
    );
    assert.equal(
      await note('Cooking/Tomato sauce.md'),
      '---\ntags: [food, sauce]\n---\nTomatoes, garlic, olive oil. Simmer slowly.\n',
    );
    assert.equal(
      await note('Work/Meeting.md'),
      '---\naliases: [standup]\ntags:\n  - work\n  - team\n---\nStandup at nine with the team.\n',
    );
    await assert.rejects(note('Inbox/Pasta.md'));
    await call({ action: 'undo' });
    for (const p of ['Inbox/Pasta.md', 'Inbox/Tomato sauce.md', 'Work/Meeting.md'])
      assert.equal(await note(p), NOTES[p]);
    await assert.rejects(note('Cooking/Pasta.md'));
    // a plan into .obsidian or out of the vault is refused before any card
    for (const to of ['.obsidian', '../out'])
      assert.equal((await call({ action: 'sort', plan: [{ note: 'Pasta', to }] })).error, true, to);
    assert.equal(d.cards.length, 2);
  } finally {
    await c.close();
    d.close();
  }
});

test('undo refuses when a note changed since', async () => {
  const { c, vault, call, note } = await desk('yes', 'allowed');
  try {
    await call({ action: 'append', note: 'Pasta', text: 'Add parmesan.' });
    await writeFile(join(vault, 'Inbox/Pasta.md'), 'edited by hand');
    const r = await call({ action: 'undo' });
    assert.equal(r.error, true);
    assert.match(r.text, /changed since/);
    assert.equal(await note('Inbox/Pasta.md'), 'edited by hand');
  } finally {
    await c.close();
  }
});

test('duplicates, merge to .trash, summary', async () => {
  const { c, vault, call, note } = await desk('yes', 'allowed');
  try {
    const dup = (await call({ action: 'duplicates' })).text;
    assert.match(dup, /Work\/Meeting copy\.md ≈ Work\/Meeting\.md|Work\/Meeting\.md ≈ Work\/Meeting copy\.md/);
    assert.doesNotMatch(dup, /Pasta/);
    await call({ action: 'merge', keep: 'Work/Meeting', from: 'Work/Meeting copy' });
    assert.equal(
      await note('Work/Meeting.md'),
      NOTES['Work/Meeting.md'] + '\n## From Meeting copy\n\nStandup at nine with the team!\n',
    );
    await assert.rejects(note('Work/Meeting copy.md'));
    assert.equal(await note('.trash/Meeting copy.md'), NOTES['Work/Meeting copy.md']);
    await call({ action: 'undo' });
    assert.equal(await note('Work/Meeting copy.md'), NOTES['Work/Meeting copy.md']);
    assert.equal(await note('Work/Meeting.md'), NOTES['Work/Meeting.md']);
    assert.deepEqual(await readdir(join(vault, '.trash')), []);
    await call({ action: 'summarize', note: 'Long', text: 'About the garden.' });
    assert.equal(await note('Long.md'), `> [!summary]\n> About the garden.\n\n${NOTES['Long.md']}`);
    assert.match((await call({ action: 'summarize', note: 'Long', text: 'Again' })).text, /already has a summary/);
  } finally {
    await c.close();
  }
});

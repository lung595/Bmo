// The user's Obsidian vault: search its notes (titles and text), read one, list its folders and tags, find
// duplicates; create a note, add to one, sort notes (a plan of moves, tags and [[links]] approved on one card), merge
// two, put a summary at the top of a long one, undo the last change. All of it belongs to the Obsidian notes access
// category of Settings › Approvals: reads follow it (off, ask by default, allowed), every change shows its card
// whatever it says. A note is never deleted (a merge, or undoing a create, moves it to the vault's .trash), nothing
// under a dot folder (.obsidian, .trash, .git) is read or changed, and the undo log lives outside the vault.
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, normalize } from 'node:path';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { type Answer, accessOff, withAccess } from '../island.ts';
import { type Run, text } from '../run.ts';
import { obsidianVault, real } from '../safety/sensitive.ts';

// what a card shows (openIsland cuts the rest): a longer change is refused rather than approved half-seen
const CARD_MAX = 4000;
// the changes undo remembers
const UNDO_KEEP = 30;

type Op =
  { kind: 'move'; from: string; to: string } | { kind: 'edit'; path: string; before: string | null; after: string };
type Batch = { at: string; vault: string; what: string; ops: Op[] };

class Refused extends Error {}
const fail = (why: string): never => {
  throw new Refused(why);
};

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const exists = (p: string) =>
  stat(p).then(
    () => true,
    () => false,
  );
const title = (rel: string) => basename(rel, '.md');
const folder = (rel: string) => (dirname(rel) === '.' ? '/' : dirname(rel));
const plus = (s: string) =>
  s
    .split('\n')
    .map((l) => `+ ${l}`)
    .join('\n');

// A path in the vault, checked: relative, inside it once its links are resolved, no dot folder on the way
function inVault(root: string, rel: string): string {
  const n = normalize(rel.trim()).replace(/\/+$/, '');
  if (!n || isAbsolute(n) || (n !== '.' && n.split('/').some((s) => s.startsWith('.'))))
    fail(`"${rel}" is not a place in the vault (no absolute path, .., or dot folder such as .obsidian)`);
  const abs = join(root, n);
  if (!(real(abs) + '/').startsWith(real(root) + '/')) fail(`"${rel}" leads out of the vault`);
  return n === '.' ? '' : n;
}

// Every note of the vault, as paths relative to it, dot folders left out
async function notesOf(root: string): Promise<string[]> {
  const all = (await readdir(root, { recursive: true })) as string[];
  return all.filter((p) => p.endsWith('.md') && !p.split('/').some((s) => s.startsWith('.'))).sort();
}

// A note by its path (with or without .md) or its title
function find(all: string[], name: string): string {
  const rel = normalize(name.trim().replace(/\.md$/, '') + '.md');
  if (all.includes(rel)) return rel;
  const hits = all.filter((p) => title(p).toLowerCase() === title(rel).toLowerCase());
  if (hits.length === 1) return hits[0];
  return fail(hits.length ? `Several notes are called "${name}": ${hits.join(', ')}` : `No note "${name}"`);
}

// The front matter: its lines ([] when there is none) and the body after it
const FM = /^---\n(?:([\s\S]*?)\n)?---[ \t]*(?:\n|$)/;
function split(c: string): { fm: string[] | null; body: string } {
  const m = FM.exec(c);
  return m ? { fm: m[1] ? m[1].split('\n') : [], body: c.slice(m[0].length) } : { fm: null, body: c };
}
const unquote = (t: string) =>
  t
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/^#/, '');
function tagsOf(c: string): string[] {
  const { fm } = split(c);
  const i = fm?.findIndex((l) => /^tags:/.test(l)) ?? -1;
  if (!fm || i < 0) return [];
  const rest = fm[i].slice(5).trim();
  if (rest)
    return rest
      .replace(/^\[|\]$/g, '')
      .split(',')
      .map(unquote)
      .filter(Boolean);
  const out: string[] = [];
  for (let j = i + 1; j < fm.length && /^\s*-\s/.test(fm[j]); j++) out.push(unquote(fm[j].replace(/^\s*-\s*/, '')));
  return out.filter(Boolean);
}
const tagLines = (tags: string[]) => tags.map((t) => `  - ${t}`);
// The note with these tags in its front matter, in the form it already uses
function withTags(c: string, tags: string[]): string {
  const have = new Set(tagsOf(c).map((t) => t.toLowerCase()));
  const add = tags.filter((t) => !have.has(t.toLowerCase()));
  if (!add.length) return c;
  const { fm, body } = split(c);
  if (!fm) return `---\ntags:\n${tagLines(add).join('\n')}\n---\n${c}`;
  const i = fm.findIndex((l) => /^tags:/.test(l));
  if (i < 0) fm.push('tags:', ...tagLines(add));
  else if (fm[i].slice(5).trim()) fm[i] = `tags: [${[...tagsOf(c), ...add].join(', ')}]`;
  else {
    let j = i + 1;
    while (j < fm.length && /^\s*-\s/.test(fm[j])) j++;
    fm.splice(j, 0, ...tagLines(add));
  }
  return `---\n${fm.join('\n')}\n---\n${body}`;
}
const tagOk = (t: string) => {
  const n = t.trim().replace(/^#/, '').replace(/\s+/g, '-');
  return /^[\p{L}\p{N}_\-/]+$/u.test(n) && !/^\d+$/.test(n) ? n : fail(`"${t}" is not a tag`);
};
const linked = (c: string, l: string) => c.includes(`[[${l}]]`) || c.includes(`[[${l}|`) || c.includes(`[[${l}#`);
const withLinks = (c: string, links: string[]) => {
  const add = links.filter((l) => !linked(c, l));
  return add.length ? `${c.replace(/\n*$/, '')}\n\nRelated: ${add.map((l) => `[[${l}]]`).join(' ')}\n` : c;
};
const appended = (c: string, t: string) => `${c ? c.replace(/\n*$/, '\n') + '\n' : ''}${t.trim()}\n`;

// The undo log: the last changes, with what each note held before, in BMO's data folder (0600), never in the vault
const undoFile = () => join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'heybmo', 'notes-undo.json');
async function loadLog(): Promise<Batch[]> {
  try {
    const j = JSON.parse(await readFile(undoFile(), 'utf8'));
    return Array.isArray(j) ? j : [];
  } catch {
    return [];
  }
}
async function saveLog(log: Batch[]) {
  await mkdir(dirname(undoFile()), { recursive: true });
  const tmp = `${undoFile()}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(log.slice(-UNDO_KEEP)), { mode: 0o600 });
  await rename(tmp, undoFile());
}

// The vault's changes, each one logged as it is made, so a failure half-way can still be undone
function changer(root: string) {
  const ops: Op[] = [];
  return {
    ops,
    async edit(rel: string, next: string, create = false) {
      const abs = join(root, rel);
      const before = create ? null : await readFile(abs, 'utf8');
      await mkdir(dirname(abs), { recursive: true });
      if (create) await writeFile(abs, next, { flag: 'wx' });
      else {
        const tmp = join(dirname(abs), `.${basename(abs)}.bmo-tmp`);
        await writeFile(tmp, next);
        await rename(tmp, abs);
      }
      ops.push({ kind: 'edit', path: rel, before, after: hash(next) });
    },
    async move(from: string, to: string) {
      if (await exists(join(root, to))) fail(`${to} already exists`);
      await mkdir(dirname(join(root, to)), { recursive: true });
      await rename(join(root, from), join(root, to));
      ops.push({ kind: 'move', from, to });
    },
  };
}
type Changer = ReturnType<typeof changer>;

// A free name in the vault's .trash for a note
async function trashName(root: string, rel: string): Promise<string> {
  for (let i = 1; ; i++) {
    const t = `.trash/${title(rel)}${i > 1 ? ` ${i}` : ''}.md`;
    if (!(await exists(join(root, t)))) return t;
  }
}

// A change on its card (shown whatever the category says, refused when it is off), made and logged for undo
async function change(
  root: string,
  title: string,
  detail: string,
  what: string,
  act: (ch: Changer) => Promise<string>,
) {
  if (detail.length > CARD_MAX) return text('Too much for one card: split it into smaller changes.', true);
  return withAccess(
    'notes',
    { ask: title, ran: title, detail },
    async (): Promise<Run> => {
      const ch = changer(root);
      try {
        const out = await act(ch);
        if (ch.ops.length)
          await saveLog([...(await loadLog()), { at: new Date().toISOString(), vault: root, what, ops: ch.ops }]);
        return { code: 0, out };
      } catch (e) {
        if (ch.ops.length)
          await saveLog([...(await loadLog()), { at: new Date().toISOString(), vault: root, what, ops: ch.ops }]);
        return {
          code: 1,
          out: `${(e as Error).message}${ch.ops.length ? ' (what was done before can be undone)' : ''}`,
        };
      }
    },
    true,
  );
}

// Notes that look the same: one title (a copy's " copy", " 1" or "(2)" aside), or nine words in ten shared
// shortcut: compares every pair (2000 notes ~0.2 s), fine for several thousand notes; index the words when vaults get bigger
async function duplicates(root: string, all: string[]): Promise<string[]> {
  const key = (p: string) =>
    title(p)
      .toLowerCase()
      .replace(/(\s+copy|\s+\d+|\s*\(\d+\))+$/, '');
  const words = new Map<string, Set<string>>();
  for (const p of all.slice(0, 3000))
    words.set(
      p,
      new Set(
        split(await readFile(join(root, p), 'utf8'))
          .body.toLowerCase()
          .match(/[\p{L}\p{N}]{3,}/gu) ?? [],
      ),
    );
  const keys = all.map(key);
  const out: string[] = [];
  for (let i = 0; i < all.length && out.length < 30; i++)
    for (let j = i + 1; j < all.length && out.length < 30; j++) {
      const [a, b] = [words.get(all[i]), words.get(all[j])];
      let why = keys[i] === keys[j] ? 'same title' : '';
      // the smaller set all shared is the best case: when even that is under 0.9, or falls under it, stop counting
      const [s, l] = a && b && a.size > b.size ? [b, a] : [a, b];
      if (s && l && s.size >= 5 && s.size / l.size >= 0.9) {
        let shared = 0;
        let miss = 0;
        for (const w of s)
          if (l.has(w)) shared++;
          else if ((s.size - ++miss) / (l.size + miss) < 0.9) break;
        const same = shared / (s.size + l.size - shared);
        if (same >= 0.9) why = `${why ? `${why}, ` : ''}${Math.round(same * 100)}% same words`;
      }
      if (why) out.push(`${all[i]} ≈ ${all[j]} (${why})`);
    }
  return out;
}

const Row = z.object({
  note: z.string().describe('The note, by path or title'),
  to: z.string().optional().describe('The folder it goes to, relative to the vault ("" for its root); none: it stays'),
  tags: z.array(z.string()).optional().describe('Tags to add, without #'),
  links: z.array(z.string()).optional().describe('Notes to link from it, by title'),
});

export function registerNotes(s: McpServer): void {
  s.registerTool(
    'notes',
    {
      description:
        "The user's Obsidian vault. search (titles and text), read, list (folders, tags and notes, to plan a sort), duplicates (notes that look the same): reads. " +
        'create, append, summarize (a short summary at the top of a long note, which you write), sort (a plan: rows of note, folder to move it to, tags and [[links]] to add, one card for all), merge (keep one note, add the other to it, the other goes to the trash), undo (the last change): each shows the user a card first. ' +
        'Read before you change; sort by subject into the folders the vault already has when they fit. Never delete. The user may have turned it off or asked for a card each time (Settings › Approvals).',
      inputSchema: {
        action: z.enum([
          'search',
          'read',
          'list',
          'duplicates',
          'create',
          'append',
          'summarize',
          'sort',
          'merge',
          'undo',
        ]),
        query: z.string().optional().describe('search: words to find'),
        note: z
          .string()
          .optional()
          .describe('read, append, summarize: the note, by path or title; create: its path in the vault'),
        text: z.string().optional().describe('create, append: the markdown; summarize: the summary'),
        plan: z.array(Row).max(60).optional().describe('sort: the rows'),
        keep: z.string().optional().describe('merge: the note kept'),
        from: z.string().optional().describe('merge: the note added to it, then moved to the trash'),
      },
    },
    async (a): Promise<Answer> => {
      const off = accessOff('notes');
      if (off) return off;
      const root = obsidianVault();
      if (!root)
        return text(
          "No Obsidian vault found: Obsidian's obsidian.json lists none. Is Obsidian installed and a vault open?",
          true,
        );
      try {
        return await act(root, a);
      } catch (e) {
        if (e instanceof Refused) return text(e.message, true);
        throw e;
      }
    },
  );
}

type Args = {
  action: string;
  query?: string;
  note?: string;
  text?: string;
  plan?: z.infer<typeof Row>[];
  keep?: string;
  from?: string;
};
const need = <T>(v: T | undefined, what: string): T => v || fail(`${what} is missing`);

async function act(root: string, a: Args): Promise<Answer> {
  const all = await notesOf(root);
  const read = (rel: string) => readFile(join(root, rel), 'utf8');
  const look = (ask: string, ran: string, detail: string, f: () => Promise<string>) =>
    withAccess('notes', { ask, ran, detail }, () =>
      f().then(
        (out) => ({ code: 0, out }),
        (e: Error) => ({ code: 1, out: e.message }),
      ),
    );

  switch (a.action) {
    case 'search': {
      const words = need(a.query, 'query').toLowerCase().split(/\s+/).filter(Boolean);
      return look('Bmo wants to search your notes', 'Bmo searched your notes', `search notes: ${a.query}`, async () => {
        const hits: string[] = [];
        for (const p of all) {
          const c = await read(p);
          const inTitle = words.every((w) => p.toLowerCase().includes(w));
          if (!inTitle && !words.every((w) => c.toLowerCase().includes(w))) continue;
          const line =
            c
              .split('\n')
              .find((l) => l.toLowerCase().includes(words[0]))
              ?.trim()
              .slice(0, 160) ?? '';
          hits[inTitle ? 'unshift' : 'push'](`${p}${line ? `: ${line}` : ''}`);
        }
        return hits.length
          ? `${hits.length} notes match\n${hits.slice(0, 25).join('\n')}`
          : `No note matches "${a.query}".`;
      });
    }
    case 'read': {
      const name = need(a.note, 'note');
      // found after the card: on Ask, not even its path reaches the model before the user says yes
      return look('Bmo wants to read a note', 'Bmo read a note', `read note: ${name}`, async () => {
        const rel = find(all, name);
        return `${rel}\n\n${await read(rel)}`;
      });
    }
    case 'list':
      return look(
        'Bmo wants to list your notes',
        'Bmo listed your notes',
        'list the notes, folders and tags',
        async () => {
          const folders = new Map<string, number>();
          const tags = new Map<string, number>();
          const lines: string[] = [];
          for (const p of all) {
            folders.set(folder(p), (folders.get(folder(p)) ?? 0) + 1);
            const t = tagsOf(await read(p));
            for (const x of t) tags.set(x.toLowerCase(), (tags.get(x.toLowerCase()) ?? 0) + 1);
            lines.push(t.length ? `${p} [${t.join(', ')}]` : p);
          }
          const count = (m: Map<string, number>) => [...m].map(([k, n]) => `${k} (${n})`).join(', ');
          return `${all.length} notes\nfolders: ${count(folders)}\ntags: ${count(tags) || 'none'}\n\n${lines.join('\n')}`;
        },
      );
    case 'duplicates':
      return look(
        'Bmo wants to look for duplicate notes',
        'Bmo looked for duplicate notes',
        'find duplicate notes',
        async () => {
          const d = await duplicates(root, all);
          return d.length ? d.join('\n') : 'No duplicates.';
        },
      );
    case 'create': {
      const rel = inVault(root, need(a.note, 'note').replace(/\.md$/, '') + '.md');
      if (await exists(join(root, rel))) fail(`${rel} already exists: append to it instead`);
      const body = `${need(a.text, 'text').trim()}\n`;
      return change(
        root,
        'Bmo wants to create a note',
        `${rel}\n${plus(body.trimEnd())}`,
        `create ${rel}`,
        async (ch) => {
          await ch.edit(rel, body, true);
          return `Created ${rel}`;
        },
      );
    }
    case 'append': {
      const rel = find(all, need(a.note, 'note'));
      const t = need(a.text, 'text');
      const c = await read(rel);
      const tail = c
        .trimEnd()
        .split('\n')
        .slice(-3)
        .map((l) => `  ${l}`)
        .join('\n');
      return change(
        root,
        'Bmo wants to add to a note',
        `${rel}\n${tail}\n${plus(t.trim())}`,
        `append to ${rel}`,
        async (ch) => {
          await ch.edit(rel, appended(c, t));
          return `Added to ${rel}`;
        },
      );
    }
    case 'summarize': {
      const rel = find(all, need(a.note, 'note'));
      const c = await read(rel);
      const { fm, body } = split(c);
      if (/^> \[!summary\]/i.test(body)) fail(`${rel} already has a summary`);
      const box = `> [!summary]\n${need(a.text, 'text')
        .trim()
        .split('\n')
        .map((l) => `> ${l}`)
        .join('\n')}\n\n`;
      const next = `${fm ? c.slice(0, c.length - body.length) : ''}${box}${body}`;
      const first = body
        .split('\n')
        .slice(0, 2)
        .map((l) => `  ${l}`)
        .join('\n');
      return change(
        root,
        'Bmo wants to add a summary',
        `${rel}\n${plus(box.trimEnd())}\n${first}`,
        `summarize ${rel}`,
        async (ch) => {
          await ch.edit(rel, next);
          return `Summary added to ${rel}`;
        },
      );
    }
    case 'sort': {
      const rows = need(a.plan?.length ? a.plan : undefined, 'plan');
      const seen = new Set<string>();
      const targets = new Set<string>();
      // the link a title makes: its title, its path when two notes share it
      const linkOf = (name: string) => {
        const r = find(all, name);
        return all.filter((p) => title(p) === title(r)).length > 1 ? r.replace(/\.md$/, '') : title(r);
      };
      const steps: { rel: string; to: string; next: string | null; row: string }[] = [];
      for (const r of rows) {
        const rel = find(all, r.note);
        if (seen.has(rel)) fail(`${rel} is twice in the plan`);
        seen.add(rel);
        const dir = r.to === undefined ? dirname(rel).replace(/^\.$/, '') : inVault(root, r.to || '.');
        const to = dir ? `${dir}/${basename(rel)}` : basename(rel);
        if (to !== rel && ((await exists(join(root, to))) || targets.has(to))) fail(`${to} already exists`);
        targets.add(to);
        const c = await read(rel);
        const tags = (r.tags ?? []).map(tagOk);
        const have = new Set(tagsOf(c).map((t) => t.toLowerCase()));
        const newTags = [...new Set(tags)].filter((t) => !have.has(t.toLowerCase()));
        const newLinks = (r.links ?? []).map(linkOf).filter((l) => l !== title(rel) && !linked(c, l));
        const next = withLinks(withTags(c, newTags), newLinks);
        if (to === rel && next === c) continue;
        steps.push({
          rel,
          to,
          next: next === c ? null : next,
          row: [
            title(rel),
            folder(rel),
            folder(to),
            newTags.map((t) => `+${t}`).join(' '),
            newLinks.map((l) => `+[[${l}]]`).join(' '),
          ].join(' | '),
        });
      }
      if (!steps.length)
        return text('Nothing to change: every note is already where the plan puts it, with its tags and links.');
      const table = ['note | from | to | tags | links', ...steps.map((x) => x.row)].join('\n');
      return change(
        root,
        `Bmo wants to sort ${steps.length} notes`,
        table,
        `sort ${steps.length} notes`,
        async (ch) => {
          for (const x of steps) {
            if (x.next !== null) await ch.edit(x.rel, x.next);
            if (x.to !== x.rel) await ch.move(x.rel, x.to);
          }
          return `Sorted ${steps.length} notes:\n${table}`;
        },
      );
    }
    case 'merge': {
      const keep = find(all, need(a.keep, 'keep'));
      const from = find(all, need(a.from, 'from'));
      if (keep === from) fail('keep and from are the same note');
      const [k, f] = [await read(keep), await read(from)];
      const added = `## From ${title(from)}\n\n${split(f).body.trim()}`;
      const next = appended(withTags(k, tagsOf(f)), added);
      const trash = await trashName(root, from);
      return change(
        root,
        'Bmo wants to merge two notes',
        `${keep}\n${plus(added)}\n\n${from} → ${trash} (the vault's trash)`,
        `merge ${from} into ${keep}`,
        async (ch) => {
          await ch.edit(keep, next);
          await ch.move(from, trash);
          return `Merged ${from} into ${keep}; ${from} is in the vault's trash (${trash})`;
        },
      );
    }
    case 'undo':
      return undo(root);
  }
  return fail(`Unknown action ${a.action}`);
}

// The last change undone, after its card, when every note it touched is still as it left it
async function undo(root: string): Promise<Answer> {
  const log = await loadLog();
  const i = log.findLastIndex((b) => b.vault === root);
  if (i < 0) return text('Nothing to undo.');
  const b = log[i];
  const where = new Map<string, string>();
  const lines: string[] = [];
  for (const op of [...b.ops].reverse()) {
    if (op.kind === 'move') {
      const now = where.get(op.to) ?? op.to;
      if (!(await exists(join(root, now))) || (await exists(join(root, op.from))))
        fail(`${op.to} moved or changed since: undo it by hand`);
      where.set(op.from, now);
      lines.push(`${op.to} → ${op.from}`);
    } else {
      const now = where.get(op.path) ?? op.path;
      const c = await readFile(join(root, now), 'utf8').catch(() => null);
      if (c === null || hash(c) !== op.after) fail(`${op.path} changed since: undo it by hand`);
      lines.push(op.before === null ? `${op.path} → the vault's trash (it was created)` : `${op.path} back as it was`);
    }
  }
  return change(root, `Bmo wants to undo: ${b.what}`, lines.join('\n'), '', async () => {
    for (const op of [...b.ops].reverse()) {
      if (op.kind === 'move') {
        await mkdir(dirname(join(root, op.from)), { recursive: true });
        await rename(join(root, op.to), join(root, op.from));
      } else if (op.before === null) {
        const t = await trashName(root, op.path);
        await mkdir(join(root, '.trash'), { recursive: true });
        await rename(join(root, op.path), join(root, t));
      } else {
        const tmp = join(root, dirname(op.path), `.${basename(op.path)}.bmo-tmp`);
        await writeFile(tmp, op.before);
        await rename(tmp, join(root, op.path));
      }
    }
    await saveLog(log.filter((_, j) => j !== i));
    return `Undone: ${b.what}`;
  });
}

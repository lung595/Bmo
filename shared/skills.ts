// BMO's skills, the same for every brain: the daemon puts their index (names and descriptions) in the prompt, the
// load_skill tool of the MCP server gives one's full text when the model wants it. They come from three places only:
// his own folder ~/.local/share/heybmo/skills/<name>/SKILL.md (seeded from the repo's skills/), then caveman and
// ponytail, borrowed from the user's Claude Code plugins where Claude Code installed them. No other skill or plugin
// of the user's reaches him: the claude CLI brain runs without settings or tools of its own (session.ts).
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';

export const skillsDir = (): string =>
  process.env.BMO_SKILLS || join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'heybmo/skills');

// His knowledge files (the daemon's knowledge.ts): the PC profile it writes, the memories the user accepted
export const knowledgeDir = (): string =>
  join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'heybmo/knowledge');

// The repo's skills, copied into his folder (seedSkills)
export const SEED_DIR = join(import.meta.dirname, '../skills');

// The plugins he borrows a skill from: each one's main skill, the one named like the plugin
export const BORROWED = ['caveman', 'ponytail'];

export type Skill = { name: string; description: string; body: string };

// The frontmatter's `key: value` lines (a block, > or |, is its indented lines joined); quotes around a value go
export function parseSkill(text: string, folder: string): Skill | null {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  const meta: Record<string, string> = {};
  const lines = (m?.[1] ?? '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = lines[i].match(/^([A-Za-z_-]+):\s*(.*)$/);
    if (!kv) continue;
    let value = kv[2].trim();
    if (/^[>|][+-]?$/.test(value)) {
      const block: string[] = [];
      while (/^\s+\S/.test(lines[i + 1] ?? '')) block.push(lines[++i].trim());
      value = block.join(' ');
    }
    meta[kv[1].toLowerCase()] = value.replace(/^(["'])(.*)\1$/, '$2');
  }
  const body = (m ? m[2] : text).trim();
  const name = (meta.name || folder).trim();
  if (!body || !/^[\w.-]{1,64}$/.test(name)) return null;
  return { name, description: (meta.description || '').slice(0, 300), body };
}

// Where Claude Code installed each borrowed plugin's skill (its plugins/installed_plugins.json); a plugin that is
// not installed is left out
export async function borrowedDirs(): Promise<string[]> {
  const root = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
  let plugins: Record<string, { installPath?: unknown }[]> = {};
  try {
    plugins = JSON.parse(await readFile(join(root, 'plugins/installed_plugins.json'), 'utf8')).plugins ?? {};
  } catch {}
  return BORROWED.flatMap((name) => {
    const key = Object.keys(plugins).find((k) => k.startsWith(`${name}@`));
    const at = key ? plugins[key]?.[0]?.installPath : undefined;
    return typeof at === 'string' ? [join(at, 'skills', name)] : [];
  });
}

// Every skill that reads well: his own folder's, sorted, then the borrowed ones; the first of a name wins, so a
// skill of his own can stand in for a borrowed one. A missing folder is no skill.
export async function loadSkills(dir = skillsDir(), borrowed?: string[]): Promise<Skill[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const own = entries
    .filter((e) => e.isDirectory() || e.isSymbolicLink())
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b))
    .map((n) => join(dir, n));
  const out: Skill[] = [];
  for (const folder of [...own, ...(borrowed ?? (await borrowedDirs()))]) {
    const text = await readFile(join(folder, 'SKILL.md'), 'utf8').catch(() => null);
    const s = text === null ? null : parseSkill(text, basename(folder));
    if (s && !out.some((x) => x.name === s.name)) out.push(s);
  }
  return out;
}

// His folder gets each of the repo's skills once (the names given are kept in .seeded): a skill the user changed
// or deleted stays so, and a skill new in the repo arrives at the daemon's next start
export async function seedSkills(dir = skillsDir(), from = SEED_DIR): Promise<string[]> {
  const list = join(dir, '.seeded');
  const given = new Set((await readFile(list, 'utf8').catch(() => '')).split('\n').filter(Boolean));
  const fresh = (await readdir(from, { withFileTypes: true }).catch(() => []))
    .filter((e) => e.isDirectory() && !given.has(e.name))
    .map((e) => e.name);
  if (!fresh.length) return [];
  await mkdir(dir, { recursive: true });
  for (const name of fresh) await cp(join(from, name), join(dir, name), { recursive: true, force: false });
  await writeFile(list, [...given, ...fresh].join('\n') + '\n');
  return fresh;
}

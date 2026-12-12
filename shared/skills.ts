// BMO's skills: ~/.local/share/heybmo/skills/<name>/SKILL.md, a frontmatter with name and description, then
// the instructions. The daemon puts the index (names and descriptions) in the prompt; the load_skill tool of the
// MCP server gives the full text when the model wants it, so every brain gets them the same way.
import { readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const skillsDir = (): string =>
  process.env.BMO_SKILLS || join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'heybmo/skills');

export type Skill = { name: string; description: string; body: string };

// The frontmatter's simple `key: value` lines; quotes around a value go
export function parseSkill(text: string, folder: string): Skill | null {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  const meta: Record<string, string> = {};
  for (const line of (m?.[1] ?? '').split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_-]+):\s*(.*)$/);
    if (kv) meta[kv[1].toLowerCase()] = kv[2].trim().replace(/^(["'])(.*)\1$/, '$2');
  }
  const body = (m ? m[2] : text).trim();
  const name = (meta.name || folder).trim();
  if (!body || !/^[\w.-]{1,64}$/.test(name)) return null;
  return { name, description: (meta.description || '').slice(0, 300), body };
}

// Every skill that reads well, by name; a missing folder is no skill
export async function loadSkills(dir = skillsDir()): Promise<Skill[]> {
  const out: Skill[] = [];
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!e.isDirectory() && !e.isSymbolicLink()) continue;
    const text = await readFile(join(dir, e.name, 'SKILL.md'), 'utf8').catch(() => null);
    const s = text === null ? null : parseSkill(text, e.name);
    if (s && !out.some((x) => x.name === s.name)) out.push(s);
  }
  return out;
}

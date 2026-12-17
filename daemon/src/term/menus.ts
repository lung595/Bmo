// The input bar's menus (SPEC §4.7), as data: the / commands and their choices, the files under the folder bmo
// started in (@), the messages sent before (Ctrl+R) and the models (/model, Alt+P). Each filters on what is typed.
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { CHOICES as ISLAND } from '../../../qml/chat/slash.mjs';
import { facts, groups } from '../../../qml/common/models.mjs';
import { FALL_KINDS } from '../../../qml/face/acts.mjs';
import { MOVES, type ModelInfo, type ProviderInfo } from '../../../shared/protocol.ts';

export type Command = { name: string; desc: string; danger?: boolean };
export type Choice = { value: string; label: string; desc?: string; setting?: string; group?: string; arg?: string };

// The commands in the menu's order (the one that erases last)
export const COMMANDS: Command[] = [
  { name: 'new', desc: 'Start a new conversation' },
  { name: 'model', desc: 'Pick the model BMO thinks with' },
  { name: 'lang', desc: 'Reply and dictation languages' },
  { name: 'voice', desc: 'When BMO speaks aloud' },
  { name: 'act', desc: 'A move: backflip, wave, skate, rizz, hey…' },
  { name: 'dance', desc: 'Dance to the music, or stop' },
  { name: 'stop', desc: 'Stop the reply' },
  { name: 'settings', desc: "BMO's settings, in his window" },
  { name: 'fast', desc: 'Fast on or off' },
  { name: 'fall', desc: 'He falls: back, belly, side, roll, head, dizzy, sit' },
  { name: 'swap', desc: 'The battery swap' },
  { name: 'poke', desc: 'Poke one of his buttons' },
  { name: 'export', desc: 'Copy this chat to the clipboard' },
  { name: 'help', desc: 'Keys and commands' },
  { name: 'exit', desc: 'Leave; the conversation stays here' },
  { name: 'clear', desc: 'Erase the whole history', danger: true },
];
export const BUTTONS = ['dpad', 'tri', 'green', 'red', 'blue', 'pillL', 'pillR', 'body'];
const named = (list: readonly string[]): Choice[] => list.map((v) => ({ value: v, label: v }));
export const CHOICES: Record<string, Choice[]> = {
  lang: ISLAND.lang as Choice[],
  voice: ISLAND.voice as Choice[],
  act: named([...MOVES, 'hey', 'rizz']),
  fall: named(FALL_KINDS),
  poke: named(BUTTONS),
};

export type SlashMenu = { command: string; items: (Command | Choice)[]; unknown?: string };

// The menu for the field's text (as the Island's slash.mjs): null, the commands that start with the word typed,
// a command's choices after its name and a space, or for a /word no command has: unknown
export function slashMenu(text: string): SlashMenu | null {
  const m = /^\/(\w*)(?: (.*))?$/.exec(text);
  if (!m) return null;
  const word = m[1].toLowerCase();
  const arg = m[2];
  const known = COMMANDS.some((c) => c.name === word);
  if (arg !== undefined && known && CHOICES[word]) {
    const typed = arg.toLowerCase().split(/\s+/).filter(Boolean);
    const items = CHOICES[word].filter((c) => {
      const words = `${c.value} ${c.label} ${c.group ?? ''}`.toLowerCase().split(' ');
      return typed.every((t) => words.some((w) => w.startsWith(t)));
    });
    return items.length ? { command: word, items } : null;
  }
  const items = COMMANDS.filter((c) => (arg === undefined ? c.name.startsWith(word) : c.name === word && !arg.trim()));
  if (items.length) return { command: '', items };
  return word && !known ? { command: '', items: [], unknown: `/${word}` } : null;
}

// Tab: the field's new text
export function slashTab(menu: SlashMenu, item: Command | Choice): string {
  if (!menu.command) return `/${(item as Command).name} `;
  const c = item as Choice;
  return `/${menu.command} ${c.arg ?? c.value}`;
}

// The files under a folder, folders first (with a /), at most `most`, four levels down, never inside a
// dependency or a hidden folder
export function listFiles(root: string, most = 4000): string[] {
  const dirs: string[] = [];
  const files: string[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 4 || dirs.length + files.length >= most) return;
    let list: import('node:fs').Dirent[];
    try {
      list = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    list.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of list) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const p = relative(root, join(dir, e.name));
      if (e.isDirectory()) {
        dirs.push(`${p}/`);
        walk(join(dir, e.name), depth + 1);
      } else files.push(p);
      if (dirs.length + files.length >= most) return;
    }
  };
  walk(root, 1);
  return [...dirs, ...files];
}

// The paths where every part typed starts a part of the path (`term/ch` finds daemon/src/term/chat.ts)
export function matchFiles(list: string[], query: string): string[] {
  const typed = query
    .toLowerCase()
    .split(/[/\s]+/)
    .filter(Boolean);
  if (!typed.length) return list.filter((p) => !p.slice(0, -1).includes('/'));
  return list.filter((p) => {
    const parts = p.toLowerCase().split(/[/._-]/);
    return typed.every((t) => parts.some((x) => x.startsWith(t)) || p.toLowerCase().includes(t));
  });
}

// The messages sent before that hold the text, newest last
export function searchSent(list: string[], query: string): string[] {
  const q = query.toLowerCase();
  return list.filter((m, i) => m.toLowerCase().includes(q) && list.lastIndexOf(m) === i);
}

export type ModelRow =
  | { provider: string; id: string; name: string; facts: string; tools: boolean; current: boolean }
  | { heading: string; ready: boolean }
  | { more: true };

// The pinned models grouped by provider, filtered by what is typed, then "More models and providers…"
export function modelRows(
  models: ModelInfo[],
  providers: ProviderInfo[],
  current: { provider: string; model: string },
  query = '',
): ModelRow[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const out: ModelRow[] = [];
  for (const g of groups(models, providers) as { id: string; name: string; ready: boolean; models: ModelInfo[] }[]) {
    const list = g.models.filter((m) => words.every((w) => `${m.id} ${m.name} ${g.name}`.toLowerCase().includes(w)));
    if (!list.length) continue;
    out.push({ heading: g.name, ready: g.ready });
    for (const m of list)
      out.push({
        provider: m.provider,
        id: m.id,
        name: m.name,
        facts: facts(m),
        tools: m.tools !== false,
        current: m.provider === current.provider && m.id === current.model,
      });
  }
  out.push({ more: true });
  return out;
}

export const HELP = [
  'Enter send · Shift+Enter, Alt+Enter or Ctrl+J new line · ↑ ↓ history · Ctrl+R search',
  '/ commands · @ file · Ctrl+V paste a picture · Alt+P model · Shift+Tab approvals',
  'Tab the cards · Ctrl+O every card · PgUp PgDn End the panel · ← → older, newer exchange',
  'Esc stops him (twice: empties the field) · Ctrl+C stops, empties, leaves · Ctrl+D leaves',
  'Ctrl+Space dictation on and off · Ctrl+L redraws',
].join('\n');

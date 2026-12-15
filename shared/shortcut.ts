// heyBMO's shortcut in niri (Settings › General › Shortcuts, bmo_settings, the installer's first run): one bind in
// ~/.config/niri/heybmo.kdl, a file BMO owns, which the user's config.kdl includes (include optional=true
// "heybmo.kdl"), and, with Hold to talk on, Super+Space for talk mode. That one takes DMS's launcher key (its tap still
// opens the launcher): niri's includes are positional and a later bind overrides an earlier one spelled the same, so BMO's include line goes after the file that binds it and its talk bind takes that bind's spelling (Mod+Space). Every bind of the config and its includes is read to name what a new combo would take from niri,
// and a short list of the apps' own shortcuts to say what it takes from them. A file is written atomically, checked
// with niri validate and put back as it was when niri refuses it: niri's config is never left broken. config.kdl is
// only ever changed to add the include line, after the user says yes on a card.
import { execFile } from 'node:child_process';
import { readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';

export const DEFAULT_COMBO = 'Super+Shift+B';
export const FILE_NAME = 'heybmo.kdl';
export const INCLUDE_LINE = `include optional=true "${FILE_NAME}"`;
// talk mode's push-to-talk: held, BMO listens; tapped, DMS's launcher opens as its own bind did
export const TALK_COMBO = 'Super+Space';

export type Run = (args: string[]) => Promise<{ code: number; out: string }>;
// niri's config (config.kdl) and how niri is run
export type Niri = { config: string; run: Run };
export type Bind = { combo: string; action: string; file: string };
export type Check = { combo: string; error?: string; clash?: { action: string; file: string }; apps: string[] };
export type ShortcutState = { combo: string | null; talk: boolean; included: boolean; def: string; file: string };

const runNiri: Run = (args) =>
  new Promise((done) =>
    execFile('niri', args, { timeout: 10000, env: { ...process.env, NO_COLOR: '1' } }, (e, stdout, stderr) =>
      done({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out: `${stdout}${stderr}` }),
    ),
  );

// niri's own default: -c, else NIRI_CONFIG, else $XDG_CONFIG_HOME/niri/config.kdl
export function niri(): Niri {
  const config =
    process.env.NIRI_CONFIG || join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'niri', 'config.kdl');
  return { config, run: runNiri };
}
export const fileOf = (n: Niri) => join(dirname(n.config), FILE_NAME);

// ── KDL, as much as niri's binds and includes need ──

type Node = { name: string; args: string[]; props: Record<string, string>; children: Node[] };
type Tok = { t: 'v' | '{' | '}' | ';' | 'nl' | '=' | '/-'; v?: string };

function tokens(s: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const stop = (c: string) => /[\s;{}="()]/.test(c);
  while (i < s.length) {
    const c = s[i];
    if (c === '\n') {
      out.push({ t: 'nl' });
      i++;
    } else if (c === '\\' && /^\\[ \t]*(\/\/[^\n]*)?\r?\n/.test(s.slice(i))) i = s.indexOf('\n', i) + 1;
    else if (/\s/.test(c)) i++;
    else if (s.startsWith('//', i)) i = s.indexOf('\n', i) < 0 ? s.length : s.indexOf('\n', i);
    else if (s.startsWith('/*', i)) {
      let depth = 0;
      do {
        const step = s.startsWith('/*', i) ? 1 : s.startsWith('*/', i) ? -1 : 0;
        depth += step;
        i += step ? 2 : 1;
      } while (depth > 0 && i < s.length);
    } else if (s.startsWith('/-', i)) {
      out.push({ t: '/-' });
      i += 2;
    } else if ('{};='.includes(c)) {
      out.push({ t: c as Tok['t'] });
      i++;
    } else if (c === '(') i = s.indexOf(')', i) + 1 || s.length;
    else if (c === '"' || /^r?#+"/.test(s.slice(i, i + 40))) {
      // "…" with escapes, """…""", or a raw string (r#"…"# in KDL 1, #"…"# in KDL 2)
      const raw = /^r?(#+)"/.exec(s.slice(i, i + 40));
      if (raw) {
        const end = `"${raw[1]}`;
        const from = i + raw[0].length;
        const to = s.indexOf(end, from);
        out.push({ t: 'v', v: s.slice(from, to < 0 ? s.length : to) });
        i = to < 0 ? s.length : to + end.length;
      } else if (s.startsWith('"""', i)) {
        const to = s.indexOf('"""', i + 3);
        out.push({ t: 'v', v: s.slice(i + 3, to < 0 ? s.length : to) });
        i = to < 0 ? s.length : to + 3;
      } else {
        let v = '';
        for (i++; i < s.length && s[i] !== '"'; i++)
          if (s[i] === '\\') v += { n: '\n', t: '\t', r: '\r' }[s[++i]] ?? s[i];
          else v += s[i];
        out.push({ t: 'v', v });
        i++;
      }
    } else {
      const from = i;
      while (i < s.length && !stop(s[i])) i++;
      out.push({ t: 'v', v: s.slice(from, i) });
    }
  }
  return out;
}

export function parseKdl(src: string): Node[] {
  const t = tokens(src);
  let i = 0;
  const nodes = (): Node[] => {
    const list: Node[] = [];
    while (i < t.length && t[i].t !== '}') {
      if (t[i].t === 'nl' || t[i].t === ';') {
        i++;
        continue;
      }
      const dropped = t[i].t === '/-';
      if (dropped) while (t[++i]?.t === 'nl');
      if (t[i]?.t !== 'v') {
        i++;
        continue;
      }
      const node: Node = { name: t[i++].v ?? '', args: [], props: {}, children: [] };
      while (i < t.length && !['nl', ';', '}'].includes(t[i].t)) {
        const skip = t[i].t === '/-';
        if (skip) i++;
        if (t[i]?.t === '{') {
          i++;
          const kids = nodes();
          i++;
          if (!skip) node.children = kids;
        } else if (t[i]?.t === 'v' && t[i + 1]?.t === '=') {
          if (!skip) node.props[t[i].v ?? ''] = t[i + 2]?.v ?? '';
          i += 3;
        } else {
          if (!skip && t[i]?.t === 'v') node.args.push(t[i].v ?? '');
          i++;
        }
      }
      if (!dropped) list.push(node);
    }
    return list;
  };
  const all: Node[] = [];
  // a stray } at the top is skipped, not the end of the file
  while (i < t.length) {
    all.push(...nodes());
    i++;
  }
  return all;
}

// ── Combos ──

const MODS: Record<string, string> = {
  super: 'Super',
  win: 'Super',
  // Mod is Super in a session (Alt only when niri runs in a window)
  mod: 'Super',
  mod4: 'Super',
  ctrl: 'Ctrl',
  control: 'Ctrl',
  alt: 'Alt',
  mod1: 'Alt',
  shift: 'Shift',
  iso_level3_shift: 'AltGr',
  mod5: 'AltGr',
};
const ORDER = ['Super', 'Ctrl', 'Alt', 'AltGr', 'Shift'];

// one spelling per combo, to compare them: the modifiers in one order, the key in lower case; null: not a combo
export function keyOf(combo: string): string | null {
  const parts = combo.split('+');
  const key = parts.pop();
  if (!key) return null;
  const mods = parts.map((p) => MODS[p.toLowerCase()]);
  if (mods.some((m) => !m)) return null;
  return [...ORDER.filter((m) => mods.includes(m)), key.toLowerCase()].join('+');
}

// what niri would do with it: its hotkey overlay title, else its action
function actionOf(n: Node): string {
  const title = n.props['hotkey-overlay-title'];
  if (title && title !== 'null') return title;
  const a = n.children[0];
  return a ? [a.name, ...a.args].join(' ') : 'nothing';
}

// every bind of the config and of what it includes (included files read once), and the files it includes
export async function binds(n: Niri): Promise<{ binds: Bind[]; includes: string[] }> {
  const out: Bind[] = [];
  const includes: string[] = [];
  const seen = new Set<string>();
  const walk = async (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const src = await readFile(file, 'utf8').catch(() => null);
    if (src === null) return;
    for (const node of parseKdl(src)) {
      if (node.name === 'binds') for (const b of node.children) out.push({ combo: b.name, action: actionOf(b), file });
      else if (node.name === 'include' && node.args[0]) {
        const inc = resolve(dirname(file), node.args[0]);
        includes.push(inc);
        await walk(inc);
      }
    }
  };
  await walk(resolve(n.config));
  return { binds: out, includes };
}

// The apps' own shortcuts a niri bind takes from them (niri keeps the keys, the app never sees them)
const APPS: Record<string, string[]> = {
  'Ctrl+Shift+B': ["Firefox and LibreWolf's bookmarks toolbar", "Chrome's bookmarks bar", "VS Code's build task"],
  'Ctrl+Shift+T': ["the browsers' reopen closed tab", "the terminals' new tab"],
  'Ctrl+Shift+N': ["Chrome's incognito window", "VS Code's new window"],
  'Ctrl+Shift+P': ["Firefox's private window", "VS Code's command palette"],
  'Ctrl+Shift+C': ["the terminals' copy", "the browsers' element picker"],
  'Ctrl+Shift+V': ["the terminals' paste", 'paste without formatting'],
  'Ctrl+Shift+I': ["the browsers' developer tools"],
  'Ctrl+Shift+K': ["Firefox's web console", "VS Code's delete line"],
  'Ctrl+Shift+F': ["VS Code's search in files"],
  'Ctrl+Shift+E': ["VS Code's explorer"],
  'Ctrl+Shift+Z': ["the apps' redo"],
  'Ctrl+Shift+W': ["the browsers' close window", "the terminals' close tab"],
  'Ctrl+Shift+R': ["the browsers' reload without the cache"],
  'Ctrl+Shift+O': ["the browsers' bookmarks manager"],
  'Ctrl+Shift+H': ["Firefox's history"],
  'Ctrl+Shift+A': ["Firefox's add-ons"],
  'Ctrl+Shift+Delete': ["the browsers' clear browsing data"],
};
const APP_KEYS: Record<string, string[]> = {};
for (const [k, v] of Object.entries(APPS)) APP_KEYS[keyOf(k) ?? k] = v;

// what a combo would take: niri's own bind (then it is refused), the apps' shortcuts (a note, kept if the user wants)
export async function check(combo: string, n: Niri): Promise<Check> {
  const key = /^([A-Za-z]+\+){0,4}[A-Za-z0-9_]{1,30}$/.test(combo) ? keyOf(combo) : null;
  if (!key) return { combo, error: 'That is not a shortcut niri takes.', apps: [] };
  const mods = key.split('+').slice(0, -1);
  const last = key.split('+').pop() ?? '';
  if (!mods.some((m) => m !== 'Shift') && !/^(f\d+|xf86\w+)$/.test(last))
    return { combo, error: 'It needs Ctrl, Alt or Super: alone, the key would stop typing it.', apps: [] };
  const mine = fileOf(n);
  const other = (await binds(n)).binds.find((b) => b.file !== mine && keyOf(b.combo) === key);
  const apps = [...(APP_KEYS[key] ?? [])];
  if (mods.length === 1 && mods[0] === 'Ctrl' && /^[a-z0-9]$/.test(last))
    apps.push('most apps, with Ctrl and one letter (copy, paste, save…)');
  return {
    combo,
    ...(other && { clash: { action: other.action, file: relative(dirname(n.config), other.file) || other.file } }),
    apps,
  };
}

// repeat=false: niri fires a bind on press only, and a held key must not start talk mode again and again. talk: the
// talk bind's spelling (talkSpelling), null: none
const textOf = (combo: string | null, talk: string | null) =>
  [
    '// heyBMO: the shortcut that opens and closes BMO. Settings › General › Shortcuts writes this file.',
    'binds {',
    ...(combo
      ? [`    ${combo} hotkey-overlay-title="heyBMO: Toggle" { spawn "dms" "ipc" "call" "heybmo" "toggle"; }`]
      : []),
    ...(talk
      ? [`    ${talk} repeat=false hotkey-overlay-title="heyBMO: Talk" { spawn "dms" "ipc" "call" "heybmo" "talk"; }`]
      : []),
    '}',
    '',
  ].join('\n');

// config.kdl's text with BMO's include line just after the last include of a file in `after` (absolute paths),
// added there if it was missing; null when it is already so. Only config.kdl's own include lines are looked at.
export function includeAfter(src: string, dir: string, after: string[]): string | null {
  const lines = src.split('\n');
  const target = (l: string) => /^\s*include\b[^\n]*?"([^"]+)"/.exec(l)?.[1];
  const mine = lines.findIndex((l) => target(l) === FILE_NAME);
  const last = lines.findLastIndex((l) => {
    const t = target(l);
    return !!t && after.includes(resolve(dir, t));
  });
  if (last < 0 || mine > last) return null;
  const rest = lines.filter((_, i) => i !== mine);
  rest.splice(rest.indexOf(lines[last]) + 1, 0, INCLUDE_LINE);
  return rest.join('\n');
}

// what niri's refusal says, in one line: its most precise message (the deepest cause, else the error itself) and
// the file it is in, without the generic lines, the box drawing and the colours
const GENERIC = /^(error loading config|error parsing( KDL)?|failed to parse included config)$/i;
function reason(out: string): string {
  const lines = out
    .replaceAll(String.fromCharCode(27), '')
    .replace(/\[[0-9;]*m/g, '')
    .split('\n');
  const said = (mark: RegExp) => lines.map((l) => mark.exec(l)?.[1]?.trim() ?? '').filter((l) => l && !GENERIC.test(l));
  const why = said(/─▶\s*(.*)$/).at(-1) ?? said(/×\s*(.*)$/).at(-1) ?? 'niri refused it';
  const where = said(/╭─\[([^:\]]+)/).at(-1);
  return where ? `${why} (${where})` : why;
}

async function valid(n: Niri, also?: string): Promise<string | null> {
  for (const file of also ? [n.config, also] : [n.config]) {
    const r = await n.run(['validate', '-c', file]).catch((e) => ({ code: 1, out: String(e?.message) }));
    if (r.code !== 0) return reason(r.out);
  }
  return null;
}

// write, check, and put back what was there on a refusal; null: done, else why not
async function writeChecked(file: string, content: string, n: Niri, alone?: string): Promise<string | null> {
  const before = await valid(n);
  if (before) return `niri's config has an error already, BMO left it alone: ${before}`;
  // a symlinked file (dotfiles) is written where it points
  const target = await realpath(file).catch(() => file);
  const old = await readFile(target, 'utf8').catch(() => null);
  const put = async (text: string) => {
    const tmp = `${target}.heybmo-${process.pid}.tmp`;
    await writeFile(tmp, text);
    await rename(tmp, target);
  };
  await put(content);
  const after = await valid(n, alone);
  if (after) {
    if (old === null) await rm(target, { force: true });
    else await put(old);
    return `niri refused it, put back as it was: ${after}`;
  }
  // niri reloads its config when a file changes; asked too, so the new keys work at once
  await n.run(['msg', 'action', 'load-config-file']).catch(() => {});
  return null;
}

// heybmo.kdl's bind that calls fn (toggle, talk)
async function mineOf(n: Niri, fn: string): Promise<Node | undefined> {
  const src = await readFile(fileOf(n), 'utf8').catch(() => '');
  return parseKdl(src)
    .filter((x) => x.name === 'binds')
    .flatMap((x) => x.children)
    .find((b) => b.children.some((a) => a.args.includes('heybmo') && a.args.includes(fn)));
}

export async function state(n: Niri): Promise<ShortcutState> {
  const file = fileOf(n);
  const bind = (fn: string) => mineOf(n, fn);
  const [toggle, talk] = await Promise.all([bind('toggle'), bind('talk')]);
  const { includes } = await binds(n);
  return {
    combo: toggle?.name ?? null,
    talk: !!talk,
    included: includes.includes(resolve(file)),
    def: DEFAULT_COMBO,
    file,
  };
}

// a new combo for BMO: refused when it is not one or niri already has it
export async function setCombo(combo: string, n: Niri): Promise<string | null> {
  const c = await check(combo, n);
  if (c.error) return c.error;
  if (c.clash) return `niri already has ${combo}: ${c.clash.action} (${c.clash.file}).`;
  return writeChecked(fileOf(n), textOf(combo, (await state(n)).talk ? await talkSpelling(n) : null), n, fileOf(n));
}

// the binds other than BMO's of Super+Space (DMS's launcher)
async function talkClashes(n: Niri): Promise<Bind[]> {
  const mine = resolve(fileOf(n));
  const key = keyOf(TALK_COMBO);
  return (await binds(n)).binds.filter((b) => b.file !== mine && keyOf(b.combo) === key);
}
// Super+Space as the last bind of it spells it (DMS writes Mod+Space): niri overrides a bind only with the same
// spelling, and with another one the first in its list wins (measured on niri 26.04)
async function talkSpelling(n: Niri): Promise<string> {
  return (await talkClashes(n)).at(-1)?.combo ?? TALK_COMBO;
}

// Hold to talk on or off. On, BMO's include line moves after the file that binds Super+Space (else that later bind
// overrides BMO's), config.kdl checked and put back like heybmo.kdl; off, the line stays where it is (harmless).
export async function setTalk(on: boolean, n: Niri): Promise<string | null> {
  const s = await state(n);
  if (on && s.included) {
    const clashes = (await talkClashes(n)).map((b) => b.file);
    if (clashes.includes(resolve(n.config)))
      return `niri's config.kdl binds ${TALK_COMBO} itself: remove that bind first, the launcher stays on a tap.`;
    const src = await readFile(n.config, 'utf8');
    // shortcut: only config.kdl's own include lines move; a launcher bind included from a nested file still wins
    // until the user moves the line by hand, upgrade if a setup like that shows up
    const next = includeAfter(src, dirname(n.config), clashes);
    const error = next === null ? null : await writeChecked(n.config, next, n);
    if (error) return error;
  }
  return writeChecked(fileOf(n), textOf(s.combo, on ? await talkSpelling(n) : null), n, fileOf(n));
}

// Hold to talk as setTalk(true) leaves it, when it is on: the include line after the launcher's and the same
// spelling. heyBMO 0.5.0 put the line before it, and DMS can change its binds; run at each DMS start (`heybmo
// --shortcut`). Nothing is written when it is so already
export async function repairTalk(n: Niri): Promise<string | null> {
  const s = await state(n);
  if (!s.talk || !s.included) return null;
  const clashes = (await talkClashes(n)).map((b) => b.file);
  const src = await readFile(n.config, 'utf8').catch(() => '');
  const placed = includeAfter(src, dirname(n.config), clashes) === null;
  const spelled = (await mineOf(n, 'talk'))?.name === (await talkSpelling(n));
  return placed && spelled ? null : setTalk(true, n);
}

// the include line at the end of config.kdl, once the user said yes to it
export async function addInclude(n: Niri): Promise<string | null> {
  if ((await state(n)).included) return null;
  const src = await readFile(n.config, 'utf8').catch(() => null);
  if (src === null) return `There is no niri config at ${n.config}.`;
  const end = `${src}${src.endsWith('\n') || !src ? '' : '\n'}${INCLUDE_LINE}\n`;
  // last of all, so after the launcher's bind too
  return writeChecked(n.config, end, n);
}

// the installer's first run: the default, unless the user has a heybmo.kdl already
export async function setDefault(n: Niri): Promise<string | null> {
  const there = await readFile(fileOf(n), 'utf8').then(
    () => true,
    () => false,
  );
  return there ? null : setCombo(DEFAULT_COMBO, n);
}

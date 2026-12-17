// Finding music by name: a forgiving match (accents, case, a missing word, one typo, a word cut short), and the
// local library (the XDG music folder: Artist/Album/NN Title.ext, playlists as .m3u files).
import { readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, extname, join } from 'node:path';

export const KINDS = ['album', 'playlist', 'artist', 'song'] as const;
export type Kind = (typeof KINDS)[number];
export type Item = { kind: Kind; name: string; artist: string; id: string };

const STOP = new Set([
  'the',
  'a',
  'le',
  'la',
  'les',
  'l',
  'de',
  'du',
  'des',
  'd',
  'by',
  'of',
  'my',
  'ma',
  'mon',
  'mes',
]);
export function words(s: string): string[] {
  const all = s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const kept = all.filter((w) => !STOP.has(w));
  return kept.length ? kept : all;
}
// one letter added, dropped or changed
function oneEdit(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}
// two neighbouring letters swapped ("qlaf" for "qalf")
const swapped = (a: string, b: string) =>
  a.length === b.length &&
  [...a].some((c, i) => c !== b[i] && a[i + 1] === b[i] && a[i] === b[i + 1] && a.slice(i + 2) === b.slice(i + 2));
const near = (w: string, h: string) =>
  w === h || (w.length >= 3 && h.startsWith(w)) || (w.length >= 4 && (oneEdit(w, h) || swapped(w, h)));

// The share of the wanted words found, less a little for each word the candidate has beyond them (so the exact
// title beats a deluxe edition)
export function score(want: string, have: string): number {
  const w = words(want),
    h = words(have);
  if (!w.length) return 0;
  // words run together or split ("qa lf"): the letters alone, with the same slack
  const run = w.join(''),
    all = h.join('');
  if (run.length >= 4 && (all.startsWith(run) || near(run, all))) return 1 - 0.01 * Math.max(0, h.length - w.length);
  const hit = w.filter((x) => h.some((y) => near(x, y))).length;
  return hit / w.length - 0.01 * Math.max(0, h.length - hit);
}

// The items that match well enough, best first
export function rank(items: Item[], name: string, artist = '', min = 0.7): Item[] {
  const want = `${name} ${artist}`;
  return items
    .map((it) => ({ it, s: score(want, artist ? `${it.name} ${it.artist}` : it.name) }))
    .filter((x) => x.s >= min)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.it);
}

// XDG_MUSIC_DIR from user-dirs.dirs (a French desktop calls it Musique), else ~/Music
export function musicDir(): string {
  const conf = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  try {
    const m = readFileSync(join(conf, 'user-dirs.dirs'), 'utf8').match(/^XDG_MUSIC_DIR="(.*)"$/m);
    if (m) return m[1].replace(/^\$HOME/, homedir());
  } catch {}
  return join(homedir(), 'Music');
}

const AUDIO = /\.(mp3|flac|ogg|oga|opus|m4a|aac|wav|wv|ape|alac|aiff?)$/i;
const LIST = /\.(m3u8?|pls|xspf)$/i;

// What the folder holds: songs, albums (folders with songs), artists (folders of albums), playlists.
// shortcut: walks the whole tree at each call (capped); a cache if a big library makes it slow.
export function localLibrary(root = musicDir(), cap = 20000): Item[] {
  const out: Item[] = [];
  const walk = (dir: string, depth: number, parent: string): boolean => {
    let ents: import('node:fs').Dirent[];
    try {
      ents = readdirSync(dir, { withFileTypes: true });
    } catch {
      return false;
    }
    let songs = false;
    let albums = false;
    for (const e of ents) {
      if (out.length >= cap) break;
      const p = join(dir, e.name);
      if (e.isDirectory() && depth < 4 && !e.name.startsWith('.')) {
        if (walk(p, depth + 1, basename(dir))) albums = true;
      } else if (e.isFile() && AUDIO.test(e.name)) {
        songs = true;
        const title = basename(e.name, extname(e.name)).replace(/^\d{1,3}[\s.\-_]+(?:-\s*)?/, '');
        out.push({ kind: 'song', name: title, artist: depth >= 2 ? parent : '', id: p });
      } else if (e.isFile() && LIST.test(e.name))
        out.push({ kind: 'playlist', name: basename(e.name, extname(e.name)), artist: '', id: p });
    }
    if (depth === 0) return false;
    if (songs) out.push({ kind: 'album', name: basename(dir), artist: depth >= 2 ? parent : '', id: dir });
    else if (albums) out.push({ kind: 'artist', name: basename(dir), artist: '', id: dir });
    return songs;
  };
  walk(root, 0, '');
  return out;
}

// BMO sings a Christmas song when asked (a quick command, or the bmo_sing tool): a take made once and shipped in
// assets/voice/songs (the voice lab's SoulX-Singer, prompted with his own voice: assets/voice/README.md), played like
// a recorded line, with its mouth shapes from the score's syllables timed to the notes, and the face's act (its notes,
// its beat, its Spider-Verse pages).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ServerEvent, Viseme } from '../../shared/protocol.ts';

export const SONGS = ['jingle-bells', 'we-wish-you'] as const;
export type SongId = (typeof SONGS)[number];
// a sung note: when (s from the first note), how long (s), its syllable and its sounds (ARPAbet, CMU's)
type Note = [t: number, dur: number, syl: string, ph: string];
// panels: Spider-Verse's pages [ms from the sound's start, ms, word, size]
export type Song = {
  id: SongId;
  title: string;
  bpm: number;
  lead: number;
  len: number;
  notes: Note[];
  panels: [number, number, string, number][];
};

const DIR = process.env.BMO_SONGS || join(import.meta.dirname, '../../assets/voice/songs');

export const isSong = (v: unknown): v is SongId => SONGS.includes(v as SongId);

// The song asked for (or one at random), with its take; null when its files are missing
export function loadSong(asked: string, rand = Math.random): { song: Song; file: string } | null {
  const id = isSong(asked) ? asked : SONGS[Math.floor(rand() * SONGS.length) % SONGS.length];
  const file = join(DIR, `${id}.flac`);
  try {
    if (!existsSync(file)) return null;
    return { song: JSON.parse(readFileSync(join(DIR, `${id}.json`), 'utf8')), file };
  } catch {
    return null;
  }
}

// A vowel's mouth (its stress digit dropped), and a consonant's when it shows: the lips shut on m, b and p, the lip
// on f and v, rounded on w, r and the hushing ones; any other is wide
const VOWELS: Record<string, Viseme> = {
  AA: 'open',
  AE: 'open',
  AH: 'open',
  AO: 'open',
  AW: 'open',
  AY: 'open',
  EH: 'wide',
  EY: 'wide',
  IH: 'wide',
  IY: 'wide',
  ER: 'round',
  OW: 'round',
  OY: 'round',
  UH: 'round',
  UW: 'round',
};
const CONSONANTS: Record<string, Viseme> = {
  M: 'closed',
  B: 'closed',
  P: 'closed',
  F: 'fv',
  V: 'fv',
  W: 'round',
  R: 'round',
  SH: 'round',
  ZH: 'round',
  CH: 'round',
  JH: 'round',
  L: 'open',
};
// the shape a run of consonants shows: the lips' first (they read), else the first one's; h shows none
const PRIORITY: Viseme[] = ['closed', 'fv', 'round'];
function consonants(phs: string[]): Viseme | null {
  const shapes = phs.filter((p) => p !== 'HH').map((p) => CONSONANTS[p] ?? 'wide');
  return PRIORITY.find((v) => shapes.includes(v)) ?? shapes[0] ?? null;
}

// The song's mouth shapes, [ms from its sound's start, shape], as a sentence's: each note opens on its first
// consonants (70 ms at most, a quarter of the note), holds its vowel for the note, and ends on its last consonants
// (60 ms at most); between notes a gap of 120 ms or more is a rest
export function sungShapes(s: Song): [number, Viseme][] {
  const out: [number, Viseme][] = [[0, 'rest']];
  // a shape that would start before the one it follows (a short note) replaces it
  const put = (ms: number, v: Viseme) => {
    const at = Math.round(ms);
    while (out.length > 1 && out[out.length - 1][0] >= at) out.pop();
    if (out[out.length - 1][1] !== v) out.push([at, v]);
  };
  s.notes.forEach(([t, dur, , ph], i) => {
    const phs = ph.split(' ').filter(Boolean);
    const vi = phs.findIndex((p) => /\d$/.test(p));
    const start = (s.lead + t) * 1000;
    const end = start + dur * 1000;
    const next = s.notes[i + 1] ? (s.lead + s.notes[i + 1][0]) * 1000 : Number.POSITIVE_INFINITY;
    const onset = consonants(vi > 0 ? phs.slice(0, vi) : []);
    const coda = consonants(vi >= 0 ? phs.slice(vi + 1) : []);
    const vowel = vi >= 0 ? (VOWELS[phs[vi].replace(/\d$/, '')] ?? 'open') : 'open';
    const on = onset ? Math.min(70, dur * 250) : 0;
    const off = coda ? Math.min(60, dur * 200) : 0;
    if (onset) put(start, onset);
    put(start + on, vowel);
    if (coda) put(end - off, coda);
    if (next - end >= 120) put(end, 'rest');
  });
  return out;
}

// What the face gets as the song starts (at: when its sound starts, ms since the epoch); the mouth comes apart, as a
// sentence's does
export function singEvent(s: Song, at: number): Extract<ServerEvent, { type: 'sing' }> {
  return {
    type: 'sing',
    id: s.id,
    title: s.title,
    at,
    len: s.len,
    bpm: s.bpm,
    lead: s.lead,
    notes: s.notes.map(([t, dur]) => [Math.round((s.lead + t) * 1000), Math.round(dur * 1000)]),
    panels: s.panels,
  };
}

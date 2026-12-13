// The voice dictionary (Settings › Dictionary, the chat's panel), in ~/.config/heybmo/dictionary.json (0600). The
// daemon reads it at each use, so a hand edit holds at once.
//   words: names and words whisper should know, given as its prompt; when they do not all fit, the most used and
//          the most recent are kept
//   rules: replacements "heard → written" applied to what whisper heard, before it reaches the field: whole words or
//          short phrases, any case, accents count ("pet" never touches "pète"), the written form kept as it is.
//          learned: from the user's corrections
//   seen:  swaps seen once in a correction (a dictated text edited before it was sent); the second time, learned
//   blocked: learned replacements the user removed; the same corrections never learn them again
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { maskSecrets } from '../../mcp/src/safety/mask.ts';
import type { DictRule, ServerEvent } from '../../shared/protocol.ts';

export type Word = { word: string; uses: number; at: number };
export type Rule = DictRule & { at: number };
export type Seen = { heard: string; written: string; n: number; at: number };
export type Blocked = { heard: string; written: string };
export type Dict = { words: Word[]; rules: Rule[]; seen: Seen[]; blocked: Blocked[] };
type DictEvent = Extract<ServerEvent, { type: 'dictionary' }>;

const MAX_WORDS = 200;
const MAX_RULES = 200;
const MAX_SEEN = 100;
const MAX_BLOCKED = 500;
// whisper.cpp keeps at most n_text_ctx / 2 = 224 tokens of prompt; each word is counted as a token per 2 bytes
// and one for the comma, far more than its real cost, so the words given always fit
export const PROMPT_BUDGET = 200;
// a learned swap: at most this many words on each side
const MAX_PHRASE = 3;

export const dictionaryFile = (): string =>
  join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'heybmo', 'dictionary.json');

export const defaultDict = (): Dict => ({
  words: ['BMO', 'niri', 'DMS', 'Quickshell'].map((word) => ({ word, uses: 0, at: 0 })),
  rules: [
    { heard: 'bimo', written: 'BMO', at: 0 },
    { heard: 'beemo', written: 'BMO', at: 0 },
  ],
  seen: [],
  blocked: [],
});

// one line of plain text, composed (a "pète" typed and a "pète" heard are the same), '' when too long
export function clean(s: unknown, max = 60): string {
  if (typeof s !== 'string') return '';
  const t = s
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length <= max && /[\p{L}\p{N}]/u.test(t) ? t : '';
}
const key = (s: string) => s.normalize('NFC').toLowerCase();
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// a phrase as a pattern: its words with any spaces between, never part of a longer word (an accented letter is
// a letter: a rule for "caf" leaves "café" alone)
const pattern = (phrase: string) =>
  `(?<![\\p{L}\\p{M}\\p{N}])${phrase.split(' ').map(esc).join('\\s+')}(?![\\p{L}\\p{M}\\p{N}])`;

// The replacements in one pass, the longest heard phrase first; a replacement is never replaced again
export function applyRules(text: string, rules: DictRule[]): string {
  const list = [...rules].sort((a, b) => b.heard.length - a.heard.length);
  if (!list.length) return text;
  const re = new RegExp(list.map((r) => `(${pattern(r.heard)})`).join('|'), 'giu');
  return text
    .normalize('NFC')
    .replace(re, (...m: unknown[]) => list[m.slice(1, list.length + 1).findIndex((g) => g !== undefined)].written);
}

// whisper's prompt: the words that fit, most used then most recent. It keeps the end of a prompt too long for it,
// and the last words weigh most: the most used go last
export function promptOf(words: Word[], budget = PROMPT_BUDGET): string {
  const kept: string[] = [];
  let cost = 0;
  for (const w of [...words].sort((a, b) => b.uses - a.uses || b.at - a.at)) {
    const c = Math.ceil(Buffer.byteLength(w.word) / 2) + 1;
    if (cost + c > budget) continue;
    cost += c;
    kept.push(w.word);
  }
  return kept.reverse().join(', ');
}

// the words of the dictionary in a transcript are used now
function noteUses(d: Dict, text: string, now: number): boolean {
  let hit = false;
  for (const w of d.words)
    if (new RegExp(pattern(w.word), 'iu').test(text)) {
      w.uses++;
      w.at = now;
      hit = true;
    }
  return hit;
}

// A password or a key is never learned: what the tools' masker would hide, or a word of 6 characters or more
// mixing letters with digits or signs
export function looksSecret(s: string): boolean {
  return (
    maskSecrets(s) !== s ||
    s.split(' ').some((w) => w.length >= 24 || (w.length >= 6 && /\p{L}/u.test(w) && /[\p{N}\p{S}_@#%&*!?]/u.test(w)))
  );
}

// a text's words without the punctuation around them ("BMO," is "BMO"); start: the first of a sentence
type Tok = { w: string; start: boolean };
function tokens(s: string): Tok[] {
  const out: Tok[] = [];
  let start = true;
  for (const raw of s.normalize('NFC').split(/\s+/)) {
    if (!raw) continue;
    const w = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (w) out.push({ w, start });
    start = !w || /[.!?…][^\p{L}\p{N}]*$/u.test(raw);
  }
  return out;
}

// heard against sent, word by word (their longest common run of words): the words both keep, and each place
// where some heard words became others
function diff(a: Tok[], b: Tok[]): { same: number; runs: [Tok[], Tok[]][] } {
  const n = a.length,
    m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      L[i][j] = a[i].w === b[j].w ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const runs: [Tok[], Tok[]][] = [];
  let ra: Tok[] = [],
    rb: Tok[] = [],
    i = 0,
    j = 0;
  const flush = () => {
    if (ra.length || rb.length) runs.push([ra, rb]);
    ra = [];
    rb = [];
  };
  while (i < n || j < m) {
    if (i < n && j < m && a[i].w === b[j].w) {
      flush();
      i++;
      j++;
    } else if (j < m && (i === n || L[i][j + 1] >= L[i + 1][j])) rb.push(b[j++]);
    else ra.push(a[i++]);
  }
  flush();
  return { same: L[0][0], runs };
}

const bare = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
// how many letters to change, add or remove to go from one to the other (Levenshtein)
function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
// A swap worth a rule: not a secret; a change of case only for a name mid-sentence (a sentence's capital is
// grammar); never accents alone, an ending, or a word under 3 letters (a/à, ou/où, son/sont, pet/pète, ça/sa):
// those depend on the sentence. And a mishearing sounds alike, so it is spelled close: another word altogether is
// the user changing their mind
function learnable(h: string, w: string, atStart: boolean): boolean {
  if (looksSecret(h) || looksSecret(w)) return false;
  if (key(h) === key(w)) return !(atStart && h.slice(1) === w.slice(1));
  if (bare(h) === bare(w)) return false;
  // as many words on each side: each pair on its own ("son parti" / "sont partis" is two endings)
  const hw = h.split(' '),
    ww = w.split(' ');
  if (hw.length > 1 && hw.length === ww.length) return hw.every((x, i) => learnable(x, ww[i], atStart && i === 0));
  const lh = bare(h).replace(/[^\p{L}\p{N}]/gu, ''),
    lw = bare(w).replace(/[^\p{L}\p{N}]/gu, '');
  if (!h.includes(' ') && !w.includes(' ')) {
    const [short, long] = lh.length < lw.length ? [lh, lw] : [lw, lh];
    if (lh.length < 3 || (long.startsWith(short) && long.length - short.length <= 2)) return false;
  }
  return distance(lh, lw) <= 0.5 * Math.max(lh.length, lw.length);
}

// The swaps a correction made, as [heard, written]. None from a long rewrite: more than half the words changed,
// or more than MAX_PHRASE words in a row
export function swaps(heard: string, sent: string): [string, string][] {
  const a = tokens(heard),
    b = tokens(sent);
  if (!a.length || a.length > 400 || b.length > 400) return [];
  const { same, runs } = diff(a, b);
  if (a.length - same > Math.max(MAX_PHRASE, a.length / 2)) return [];
  if (runs.some(([h, w]) => h.length > MAX_PHRASE || w.length > MAX_PHRASE)) return [];
  const out: [string, string][] = [];
  for (const [h, w] of runs) {
    if (!h.length || !w.length) continue;
    const hs = h.map((t) => t.w).join(' '),
      ws = w.map((t) => t.w).join(' ');
    if (learnable(hs, ws, h[0].start)) out.push([hs, ws]);
  }
  return out;
}

// A dictated text and what was sent: each swap is counted (once per message); the second time it becomes a
// learned rule. Undoing a learned rule's change drops it: it depended on the sentence
export function learn(d: Dict, heard: string, sent: string, now: number): boolean {
  let changed = false;
  const done = new Set<string>();
  for (const [h, w] of swaps(heard, sent)) {
    if (done.has(key(h) + '\n' + w)) continue;
    done.add(key(h) + '\n' + w);
    const undone = d.rules.findIndex((r) => r.learned && key(r.heard) === key(w) && r.written === h);
    if (undone >= 0) {
      d.rules.splice(undone, 1);
      changed = true;
      continue;
    }
    // a learned rule the user removed stays removed
    if (d.blocked.some((b) => key(b.heard) === key(h) && b.written === w)) continue;
    // a rule already says what these words become
    if (d.rules.some((r) => key(r.heard) === key(h))) continue;
    const s = d.seen.find((x) => key(x.heard) === key(h) && x.written === w);
    if (!s) d.seen.unshift({ heard: h, written: w, n: 1, at: now });
    else if (++s.n >= 2) {
      d.seen = d.seen.filter((x) => x !== s);
      d.rules = [{ heard: h, written: w, learned: true, at: now }, ...d.rules].slice(0, MAX_RULES);
    } else s.at = now;
    changed = true;
  }
  d.seen = d.seen.slice(0, MAX_SEEN);
  return changed;
}

// Settings › Dictionary and the chat's panel: a word or a replacement added (first in the list; a replacement for
// the same heard words takes the old one's place), or removed (a learned one is blocked for good)
export function edit(d: Dict, m: Record<string, unknown>, now: number): boolean {
  const before = JSON.stringify(d);
  const word = clean(m.addWord, 40);
  if (word && !d.words.some((w) => key(w.word) === key(word)))
    d.words = [{ word, uses: 0, at: now }, ...d.words].slice(0, MAX_WORDS);
  if (typeof m.removeWord === 'string') d.words = d.words.filter((w) => key(w.word) !== key(clean(m.removeWord, 40)));
  const r = (m.addRule ?? {}) as Record<string, unknown>;
  const heard = clean(r.heard),
    written = clean(r.written);
  if (heard && written && heard !== written) {
    d.rules = [{ heard, written, at: now }, ...d.rules.filter((x) => key(x.heard) !== key(heard))].slice(0, MAX_RULES);
    d.seen = d.seen.filter((s) => key(s.heard) !== key(heard));
  }
  if (typeof m.removeRule === 'string') {
    const gone = key(clean(m.removeRule));
    for (const x of d.rules)
      if (x.learned && key(x.heard) === gone)
        d.blocked = [{ heard: x.heard, written: x.written }, ...d.blocked].slice(0, MAX_BLOCKED);
    d.rules = d.rules.filter((x) => key(x.heard) !== gone);
  }
  return JSON.stringify(d) !== before;
}

// What the file holds, each field checked; no file gives the defaults. A file that does not parse is put aside
// (dictionary.json.broken) rather than overwritten at the next change
export function loadDict(file = dictionaryFile()): Dict {
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT')
      try {
        renameSync(file, `${file}.broken`);
      } catch {}
    return defaultDict();
  }
  const list = (v: unknown) =>
    (Array.isArray(v) ? v : []).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object');
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
  return {
    words: list(j.words)
      .map((w) => ({ word: clean(w.word, 40), uses: num(w.uses), at: num(w.at) }))
      .filter((w) => w.word)
      .slice(0, MAX_WORDS),
    rules: list(j.rules)
      .map((r) => ({
        heard: clean(r.heard),
        written: clean(r.written),
        ...(r.learned === true && { learned: true }),
        at: num(r.at),
      }))
      .filter((r) => r.heard && r.written)
      .slice(0, MAX_RULES),
    seen: list(j.seen)
      .map((s) => ({ heard: clean(s.heard), written: clean(s.written), n: num(s.n), at: num(s.at) }))
      .filter((s) => s.heard && s.written)
      .slice(0, MAX_SEEN),
    blocked: list(j.blocked)
      .map((b) => ({ heard: clean(b.heard), written: clean(b.written) }))
      .filter((b) => b.heard && b.written)
      .slice(0, MAX_BLOCKED),
  };
}

// Written whole (a temp file renamed), readable only by the user
export function saveDict(d: Dict, file = dictionaryFile()): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(d, null, 2) + '\n', { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, file);
}

// The daemon's side: whisper's prompt, what it heard fixed, the corrections learned, the edits; every chat and
// settings page gets the list (on connect and at each change)
export class Dictionary {
  private readonly broadcast: (ev: ServerEvent) => void;
  private readonly file: string;

  constructor(broadcast: (ev: ServerEvent) => void, file = dictionaryFile()) {
    this.broadcast = broadcast;
    this.file = file;
  }

  event(): DictEvent {
    const d = loadDict(this.file);
    return {
      type: 'dictionary',
      words: d.words.map((w) => w.word),
      rules: d.rules.map(({ heard, written, learned }) => ({ heard, written, ...(learned && { learned }) })),
    };
  }

  prompt(): string {
    return promptOf(loadDict(this.file).words);
  }

  // what whisper heard, with the replacements; the dictionary's words in it count as used
  heard(text: string): string {
    const d = loadDict(this.file);
    const out = applyRules(text, d.rules);
    if (noteUses(d, out, Date.now())) this.save(d, false);
    return out;
  }

  // a dictated message as it was heard and as it was sent
  learn(heard: string, sent: string): void {
    const d = loadDict(this.file);
    const rules = JSON.stringify(d.rules);
    if (learn(d, heard, sent, Date.now())) this.save(d, JSON.stringify(d.rules) !== rules);
  }

  edit(m: Record<string, unknown>): void {
    const d = loadDict(this.file);
    if (edit(d, m, Date.now())) this.save(d, true);
  }

  private save(d: Dict, tell: boolean): void {
    try {
      saveDict(d, this.file);
    } catch (e) {
      console.error(`bmo: dictionary not saved: ${(e as Error).message}`);
    }
    if (tell) this.broadcast(this.event());
  }
}

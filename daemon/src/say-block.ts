// What BMO says aloud is not what his screen shows: the model writes a short spoken English version first, in a
// <say>…</say> block, then the reply in the user's language. This module splits the stream as it comes: the
// block's words go to the voice sentence by sentence, the rest to the screen and the history, never the tags.
// A tag cut between two chunks ("<sa" + "y>") is held back until it is whole; a block anywhere in the reply is
// taken (the model may write it after a tool), and one left open at the end is closed there.

const OPEN = '<say>';
const CLOSE = '</say>';

// The longest end of s that could still grow into tag (case-insensitive): held back until the next chunk
function partialTail(s: string, tag: string): number {
  const low = s.toLowerCase();
  for (let n = Math.min(tag.length - 1, low.length); n > 0; n--) if (tag.startsWith(low.slice(-n))) return n;
  return 0;
}

export type SayParts = { shown: string; said: string };

export class SayFilter {
  // inside a block now
  inside = false;
  private held = '';
  // a block was opened during this reply
  found = false;
  // the screen's text, whole, and the spoken text, whole (both without tags)
  shown = '';
  said = '';
  // the screen's text after a block does not start with the blank lines that followed it
  private afterBlock = true;

  // one chunk of the stream: what is new for the screen and for the voice
  push(chunk: string): SayParts {
    let s = this.held + chunk;
    this.held = '';
    const parts = { shown: '', said: '' };
    while (s) {
      const tag = this.inside ? CLOSE : OPEN;
      const i = s.toLowerCase().indexOf(tag);
      const n = i >= 0 ? 0 : partialTail(s, tag);
      const text = i >= 0 ? s.slice(0, i) : s.slice(0, s.length - n);
      if (this.inside) parts.said += text;
      else this.show(parts, text);
      if (i < 0) {
        this.held = s.slice(s.length - n);
        break;
      }
      s = s.slice(i + tag.length);
      this.inside = !this.inside;
      if (this.inside) this.found = true;
      else this.afterBlock = true;
    }
    this.said += parts.said;
    return parts;
  }

  // the end of the reply: what was held back goes where it belongs
  end(): SayParts {
    const parts = { shown: '', said: '' };
    if (this.inside) parts.said = this.held;
    else this.show(parts, this.held);
    this.held = '';
    this.said += parts.said;
    return parts;
  }

  private show(parts: SayParts, text: string): void {
    if (this.afterBlock && /(^|\s)$/.test(this.shown)) text = text.replace(/^\s+/, '');
    if (!text) return;
    this.afterBlock = false;
    parts.shown += text;
    this.shown += text;
  }
}

// A whole text without its blocks: a reply that came in one piece, or the history's copy
export function splitSay(text: string): SayParts {
  const f = new SayFilter();
  f.push(text);
  f.end();
  return { shown: f.shown.trim(), said: f.said.trim() };
}

// Cuts spoken text into sentences as it streams: a sentence is whole once its end mark is followed by a space
// or a line break; flush() gives the rest
export class Sentences {
  private buf = '';
  push(text: string): string[] {
    this.buf += text;
    const out: string[] = [];
    const re = /[.!?…]+["')\]]*\s+|\n+/g;
    let from = 0;
    for (let m = re.exec(this.buf); m; m = re.exec(this.buf)) {
      const s = this.buf.slice(from, m.index + m[0].length).trim();
      if (s) out.push(s);
      from = m.index + m[0].length;
    }
    this.buf = this.buf.slice(from);
    return out;
  }
  flush(): string[] {
    const s = this.buf.trim();
    this.buf = '';
    return s ? [s] : [];
  }
}

// Text as Piper should read it: no markdown, no code ticks, no emoji or links, and his name said "Beemo" (espeak
// spells B-M-O otherwise)
export function speakable(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, 'the link')
    .replace(/[`*_#>|~]/g, '')
    .replace(/\p{Extended_Pictographic}|\u{FE0F}|\u{200D}/gu, '')
    .replace(/\b(hey)\s*BMO\b/gi, '$1 Beemo')
    .replace(/\bB\.?M\.?O\b/gi, 'Beemo')
    .replace(/\s+/g, ' ')
    .trim();
}

// A rough guess that a reply is English, for the fallback when the model wrote no block: English function words
// clearly outnumber French ones, and no French accent shows
const EN_WORDS = new Set(['the', 'is', 'are', 'you', 'your', 'to', 'and', 'it', 'of', 'on', 'i', 'a', 'in', 'what']);
const FR_WORDS = new Set(['le', 'la', 'les', 'est', 'et', 'tu', 'vous', 'de', 'un', 'une', 'je', 'ton', 'ça', 'pas']);
export function looksEnglish(text: string): boolean {
  if (/[àâçéèêëîïôûùœ]/i.test(text)) return false;
  let en = 0,
    fr = 0;
  for (const w of text.toLowerCase().match(/[\p{L}']+/gu) ?? []) {
    if (EN_WORDS.has(w)) en++;
    if (FR_WORDS.has(w)) fr++;
  }
  return en >= 2 && en > 2 * fr;
}

// The model forgot the block: say nothing, unless the reply is English and starts with a short sentence, which
// is then said alone (a long or non-English reply would not be BMO's short spoken version)
export function fallbackLine(shown: string): string {
  if (!looksEnglish(shown)) return '';
  const first = new Sentences().push(`${shown.replace(/`[^`]*`/g, 'this')} `)[0] ?? '';
  return first.length <= 120 ? first : '';
}

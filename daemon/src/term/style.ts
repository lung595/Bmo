// The bmo terminal's look (docs/design/bmo-terminal/SPEC.md §5): the Island's colours as terminal roles, styled
// text as segments, and the width a text takes in cells (wide CJK and emoji count two, marks none).
import { xterm } from './cells.ts';

export type Colors = 'truecolor' | '256';

// Dark terminals: the Island's bmo roles and the chat's fixed colours
const DARK = {
  accent: '#6fc596',
  onAccent: '#10241a',
  key: '#9fe3bb',
  title: '#b9f5cf',
  chip: '#2c5240',
  onChip: '#b9f5cf',
  button: '#21322a',
  line: '#5e8f74',
  quiet: '#7fbf9a',
  command: '#ffcf7a',
  output: '#cfe9da',
  ask: '#e8fff0',
  error: '#ff8a80',
  dim: '#9aa5a0',
  you: '#7fdcc2',
  off: '#33443b',
  addFg: '#b9f5cf',
  addBg: '#1d3a2b',
  delFg: '#ffb4ab',
  delBg: '#4a2323',
  tag: '#10241a',
};
// Light terminals (an OSC 11 answer says so): the dark half of the same roles (§8)
const LIGHT: typeof DARK = {
  ...DARK,
  accent: '#1f6b47',
  onAccent: '#ffffff',
  key: '#2c5240',
  title: '#10241a',
  chip: '#b9f5cf',
  onChip: '#10241a',
  button: '#dfe9e3',
  quiet: '#3f7a5b',
  command: '#8a5a00',
  output: '#2c3a33',
  ask: '#10241a',
  error: '#b3261e',
  dim: '#5c6661',
  you: '#1f7a66',
  off: '#c9d6cf',
  addFg: '#10241a',
  addBg: '#cdeedb',
  delFg: '#5c1010',
  delBg: '#f6d2cd',
};
export type Role = keyof typeof DARK;
let palette = DARK;
export const setLight = (light: boolean): void => {
  palette = light ? LIGHT : DARK;
  codes.clear();
};
export const hexOf = (r: Role): string => palette[r];

export type Style = { fg?: Role; bg?: Role; bold?: boolean; under?: boolean; link?: string };
export type Seg = { t: string; s?: Style };
export type Line = Seg[];

export const seg = (t: string, s?: Style): Seg => (s ? { t, s } : { t });

const rgb = (hex: string): [number, number, number] =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const codes = new Map<string, string>();
function color(r: Role, ground: 38 | 48, colors: Colors): string {
  const [R, G, B] = rgb(palette[r]);
  return colors === 'truecolor' ? `${ground};2;${R};${G};${B}` : `${ground};5;${xterm(R, G, B)}`;
}
// A style's whole SGR, from a reset, so any segment can be written alone
export function sgr(s: Style | undefined, colors: Colors): string {
  if (!s) return '\x1b[0m';
  const key = `${s.fg}|${s.bg}|${s.bold}|${s.under}|${colors}`;
  let c = codes.get(key);
  if (!c) {
    const parts = ['0'];
    if (s.bold) parts.push('1');
    if (s.under) parts.push('4');
    if (s.fg) parts.push(color(s.fg, 38, colors));
    if (s.bg) parts.push(color(s.bg, 48, colors));
    c = `\x1b[${parts.join(';')}m`;
    codes.set(key, c);
  }
  return c;
}

// A cell's width: 0 for a mark or a zero-width character, 2 for wide CJK, fullwidth forms and emoji
export function charWidth(cp: number): number {
  if (cp < 0x300) return cp < 32 || (cp >= 0x7f && cp < 0xa0) ? 0 : 1;
  if ((cp >= 0x300 && cp <= 0x36f) || (cp >= 0x200b && cp <= 0x200f) || cp === 0xfe0f || cp === 0xfe0e) return 0;
  if (
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0xa4cf && cp !== 0x303f) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe30 && cp <= 0xfe4f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x1f300 && cp <= 0x1f64f) ||
    (cp >= 0x1f900 && cp <= 0x1f9ff) ||
    (cp >= 0x1f680 && cp <= 0x1f6ff) ||
    (cp >= 0x20000 && cp <= 0x3fffd)
  )
    return 2;
  return 1;
}
export function textWidth(t: string): number {
  let w = 0;
  for (const ch of t) w += charWidth(ch.codePointAt(0) as number);
  return w;
}
export const width = (l: Line): number => l.reduce((n, s) => n + textWidth(s.t), 0);
export const plain = (l: Line): string => l.map((s) => s.t).join('');

// The start of a text that fits in w cells
export function fit(t: string, w: number): string {
  let out = '';
  let n = 0;
  for (const ch of t) {
    const c = charWidth(ch.codePointAt(0) as number);
    if (n + c > w) break;
    out += ch;
    n += c;
  }
  return out;
}

// A line cut to w cells, with … where it was cut
export function cut(l: Line, w: number): Line {
  if (width(l) <= w) return l;
  const out: Line = [];
  let room = w - 1;
  for (const s of l) {
    const t = fit(s.t, room);
    if (t) out.push({ ...s, t });
    room -= textWidth(t);
    if (t.length < s.t.length) {
      out.push({ ...s, t: '…' });
      return out;
    }
  }
  return out;
}

// A line padded with spaces to w cells (cut first when longer)
export function pad(l: Line, w: number, s?: Style): Line {
  const c = cut(l, w);
  const n = w - width(c);
  return n > 0 ? [...c, seg(' '.repeat(n), s)] : c;
}

// left and right on one row of w cells, the right one kept whole and the left one cut
export function spread(left: Line, right: Line, w: number, fill = ' ', s?: Style): Line {
  const rw = width(right);
  const l = cut(left, Math.max(0, w - rw - 1));
  const gap = Math.max(0, w - width(l) - rw);
  return [...l, seg(fill.repeat(gap), s), ...right];
}

// The terminal's text for a line; a link is an OSC 8 hyperlink
export function render(l: Line, colors: Colors): string {
  let out = '';
  let last = '\x1b[0m';
  for (const s of l) {
    const code = sgr(s.s, colors);
    if (code !== last) out += code;
    last = code;
    out += s.s?.link ? `\x1b]8;;${s.s.link}\x1b\\${s.t}\x1b]8;;\x1b\\` : s.t;
  }
  return last === '\x1b[0m' ? out : `${out}\x1b[0m`;
}

// French typography: never a break before ? ! : ; » or after «
const GLUE_BEFORE = /^[?!:;»]/;
const GLUE_AFTER = /«$/;

// A styled line wrapped at spaces to lines of at most w cells; a word longer than w is cut
export function wrapLine(l: Line, w: number): Line[] {
  // words with their style, spaces kept as their own tokens
  const toks: Seg[] = [];
  for (const s of l) for (const t of s.t.split(/( +)/)) if (t) toks.push({ ...s, t });
  // groups that never break: a word, a space glued by the French rule, the next word
  const groups: Seg[][] = [];
  let glueNext = false;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const prev = groups.at(-1);
    const prevSpace = /^ +$/.test(prev?.at(-1)?.t ?? ' ');
    if (/^ +$/.test(t.t)) {
      glueNext = !!prev && (GLUE_BEFORE.test(toks[i + 1]?.t ?? '') || GLUE_AFTER.test(prev.at(-1)?.t ?? ''));
      if (glueNext) prev?.push(t);
      else groups.push([t]);
    } else {
      if (prev && (glueNext || !prevSpace)) prev.push(t);
      else groups.push([t]);
      glueNext = false;
    }
  }
  const lines: Line[] = [];
  let cur: Line = [];
  let cw = 0;
  const flush = () => {
    while (cur.length && /^ +$/.test(cur.at(-1)?.t ?? '')) cur.pop();
    lines.push(cur);
    cur = [];
    cw = 0;
  };
  for (const g of groups) {
    const gw = width(g);
    if (/^ +$/.test(plain(g))) {
      if (cw && cw + gw <= w) {
        cur.push(...g);
        cw += gw;
      }
      continue;
    }
    if (cw + gw > w && cw) flush();
    if (gw <= w) {
      cur.push(...g);
      cw += gw;
      continue;
    }
    // too long for a line: cut where it overflows
    for (const s of g)
      for (const ch of s.t) {
        const c = textWidth(ch);
        if (cw + c > w) flush();
        const last = cur.at(-1);
        if (last && last.s === s.s) last.t += ch;
        else cur.push({ ...s, t: ch });
        cw += c;
      }
  }
  flush();
  return lines;
}

// Plain text wrapped, paragraph by paragraph
export const wrapText = (text: string, w: number, s?: Style): Line[] =>
  text.split('\n').flatMap((p) => wrapLine([seg(p, s)], w));

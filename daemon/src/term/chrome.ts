// The live block's frame: the panel's box with its scroll, the input bar, the menus' sheet and the status bar
// (SPEC §4.2, 4.6, 4.7, 4.8).
import { box } from './draw.ts';
import { cut, type Line, pad, type Role, type Style, seg, spread, width } from './style.ts';

const S = (fg: Role, more: Style = {}): Style => ({ fg, ...more });
const DIM = S('dim');

// The panel: height rows of panelW cells; its content scrolled to its end, or back by `back` rows
export function panelLines(
  title: Line,
  right: Line,
  content: Line[],
  height: number,
  w: number,
  back = 0,
): { lines: Line[]; back: number } {
  const room = Math.max(1, height - 2);
  const most = Math.max(0, content.length - room);
  const b = Math.max(0, Math.min(back, most));
  const shown = content.slice(most - b, most - b + room);
  const tw = Math.min(100, w - 4);
  const body = shown.map((l) => pad(l, tw));
  while (body.length < room) body.push([]);
  const below = b ? [seg(`▼ ${b} new line${b > 1 ? 's' : ''} · `, S('quiet')), seg('End', S('key'))] : [];
  return { lines: box(title, right, body, w, 'line', below), back: b };
}

export type InputView = {
  w: number;
  rows: string[];
  // shown when rows hold nothing
  placeholder: string;
  prefix: string;
  chips: Line;
  left: Line;
  right: Line;
  focused: boolean;
  // the cursor's row and column in rows
  row: number;
  col: number;
  // the most rows of text it shows (8), the text scrolling inside past that
  most?: number;
};

// The input bar and where the terminal's cursor goes in it (row, col from its top-left)
export function inputLines(v: InputView): { lines: Line[]; row: number; col: number } {
  const border = S(v.focused ? 'accent' : 'line');
  const iw = v.w - 4;
  const most = v.most ?? 8;
  const empty = v.rows.length === 1 && v.rows[0] === '';
  const from = Math.max(0, Math.min(v.row - most + 1, v.rows.length - most));
  const rows = v.rows.slice(from, from + most);
  const pre = v.prefix;
  const text: Line[] = empty
    ? [[seg(pre, S('accent')), seg(v.placeholder, DIM)]]
    : rows.map((r, i) => [seg(i === 0 && from === 0 ? pre : ' '.repeat(pre.length), S('accent')), seg(r)]);
  const top: Line = v.chips.length
    ? [seg('╭─ ', border), ...cut(v.chips, v.w - 6), seg(' ', border)]
    : [seg('╭', border)];
  top.push(seg(`${'─'.repeat(Math.max(0, v.w - width(top) - 1))}╮`, border));
  const bottom: Line = spread(
    [seg('╰─ ', border), ...v.left, seg(' ', border)],
    [seg(' ', border), ...v.right, seg(' ─╯', border)],
    v.w,
    '─',
    border,
  );
  return {
    lines: [top, ...text.map((l) => [seg('│ ', border), ...pad(l, iw), seg(' │', border)]), bottom],
    row: 1 + v.row - from,
    col: 2 + pre.length + v.col,
  };
}

export type MenuRow = { left: Line; right?: Line; rule?: boolean; heading?: boolean };

// A menu's sheet: at most 10 rows around the chosen one, the chosen one marked and painted
export function menuLines(title: Line, note: Line, rows: MenuRow[], sel: number, w: number, max = 10): Line[] {
  const iw = w - 4;
  const from = Math.max(0, Math.min(sel - Math.floor(max / 2), rows.length - max));
  const shown = rows.slice(from, from + max);
  const body = shown.map((r, k) => {
    if (r.rule) return [seg('─'.repeat(iw), S('line'))];
    if (r.heading) return [...r.left];
    const on = from + k === sel;
    const bg: Style | undefined = on ? { bg: 'chip' } : undefined;
    const paint = (l: Line): Line => l.map((s) => ({ ...s, s: { ...s.s, ...bg } }));
    const line = spread([seg(on ? '› ' : '  ', S('accent', bg)), ...paint(r.left)], paint(r.right ?? []), iw, ' ', bg);
    return pad(line, iw, bg);
  });
  if (!body.length) body.push([seg('Nothing matches', DIM)]);
  const more = rows.length - from - shown.length;
  return box(title, note, body, w, 'accent', more > 0 ? [seg(`▼ ${more} more`, S('quiet'))] : []);
}

export type Status = {
  state: 'idle' | 'busy' | 'error';
  tps: number | null;
  tokens: { in: number; out: number; estimated?: boolean } | null;
  cost: number | null;
  ctx: number | null;
  folder: string;
  mode: string;
  modeWarn: boolean;
  voice: string;
  voiceWarn: boolean;
  lang: string;
};

const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const usd = (n: number) => `$${n.toFixed(n < 0.1 ? 3 : 2)}`;

// The status bar, cols wide; when it is too short its segments go in the spec's order
export function statusLine(s: Status, cols: number): Line {
  const sep = seg(' · ', DIM);
  const build = (drop: number): [Line, Line] => {
    const left: Line[] = [];
    const dot = s.state === 'error' ? S('error') : s.state === 'busy' ? S('command') : S('accent');
    left.push([seg(s.state === 'busy' ? ' •' : ' ●', dot)]);
    if (drop < 7) left.push([seg(s.tps === null ? '  —' : String(s.tps).padStart(3)), seg(' tok/s', DIM)]);
    if (drop < 6 && s.tokens) {
      const about = s.tokens.estimated ? '~' : '';
      left.push([
        seg(`${about}${k(s.tokens.in)} / ${about}${k(s.tokens.out)}`),
        ...(drop < 3 ? [seg(' tokens', DIM)] : []),
      ]);
    }
    if (drop < 5 && s.cost !== null) left.push([seg(usd(s.cost))]);
    if (s.ctx !== null) {
      const n = Math.round(Math.min(1, s.ctx) * 5);
      const c: Role = s.ctx >= 0.95 ? 'error' : s.ctx >= 0.8 ? 'command' : 'accent';
      left.push([
        seg('━'.repeat(n), S(c)),
        seg('━'.repeat(5 - n), S('off')),
        seg(` ${Math.max(1, Math.round(s.ctx * 100))}%`),
        seg(drop < 4 ? ' context' : ' ctx', DIM),
      ]);
    }
    const right: Line[] = [];
    if (drop < 1 && s.folder) right.push([seg(s.folder, DIM)]);
    right.push([seg(s.mode, S(s.modeWarn ? 'command' : 'quiet'))]);
    if (drop < 2) right.push([seg(s.voice, S(s.voiceWarn ? 'error' : 'dim'))]);
    right.push([seg(s.lang, S('title', { bold: true }))]);
    const join = (parts: Line[]) => parts.flatMap((p, i) => (i ? [sep, ...p] : p));
    return [
      [...left[0], seg(' '), ...join(left.slice(1))],
      [...join(right), seg(' ')],
    ];
  };
  for (let drop = 0; drop <= 7; drop++) {
    const [l, r] = build(drop);
    if (width(l) + width(r) + 2 <= cols || drop === 7) return spread(l, r, cols);
  }
  return [];
}

// The folder as the status bar shows it: home as ~, the middle cut first
export function folderOf(dir: string, home: string, most = 24): string {
  const d = home && (dir === home || dir.startsWith(`${home}/`)) ? `~${dir.slice(home.length)}` : dir;
  if (d.length <= most) return d;
  const parts = d.split('/');
  const tail = parts.slice(-2).join('/');
  return `${parts[0]}/…/${tail}`.length <= most ? `${parts[0]}/…/${tail}` : `…/${parts.at(-1)}`;
}

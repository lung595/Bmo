// A frame in the terminal: two pixels a cell with the upper half block, the top pixel its foreground and the
// bottom one its background; a transparent pixel is the terminal's own background. Only the cells that changed
// since the last frame are written.
import type { Frame } from './frames.ts';

export type Colors = 'truecolor' | '256';
const OPAQUE = 128;

// The terminal's colours: 24-bit unless COLORTERM says it has them, else the 256 of xterm
export const colorsOf = (env: NodeJS.ProcessEnv): Colors =>
  /truecolor|24bit/i.test(env.COLORTERM ?? '') ? 'truecolor' : '256';

const LEVELS = [0, 95, 135, 175, 215, 255];
const level = (v: number): number =>
  LEVELS.reduce((best, l, i) => (Math.abs(l - v) < Math.abs(LEVELS[best] - v) ? i : best), 0);
// the nearest of the 6 x 6 x 6 cube, or of the grey ramp for a grey
export function xterm(r: number, g: number, b: number): number {
  if (Math.max(r, g, b) - Math.min(r, g, b) < 12) {
    const v = (r + g + b) / 3;
    return v < 4 ? 16 : v > 246 ? 231 : 232 + Math.min(23, Math.round((v - 8) / 10));
  }
  return 16 + 36 * level(r) + 6 * level(g) + level(b);
}
// steps of 8: a shade that moved by a level or two keeps its cell, so a frame rewrites fewer of them
const step = (v: number): number => Math.min(255, Math.round(v / 8) * 8);
function color(px: Frame, i: number, ground: 38 | 48, colors: Colors): string {
  const [r, g, b] = [step(px[i]), step(px[i + 1]), step(px[i + 2])];
  return colors === 'truecolor' ? `${ground};2;${r};${g};${b}` : `${ground};5;${xterm(r, g, b)}`;
}

// The frame's cells, row by row: each its whole SGR then its glyph, so any one can be written alone
export function cellsOf(px: Frame, width: number, height: number, colors: Colors): string[] {
  const cells: string[] = [];
  for (let y = 0; y < height; y += 2)
    for (let x = 0; x < width; x++) {
      const top = (y * width + x) * 4,
        bottom = top + width * 4;
      const t = px[top + 3] >= OPAQUE,
        b = y + 1 < height && px[bottom + 3] >= OPAQUE;
      if (t && b) cells.push(`\x1b[${color(px, top, 38, colors)};${color(px, bottom, 48, colors)}m▀`);
      else if (t) cells.push(`\x1b[0;${color(px, top, 38, colors)}m▀`);
      else if (b) cells.push(`\x1b[0;${color(px, bottom, 38, colors)}m▄`);
      else cells.push('\x1b[0m ');
    }
  return cells;
}

// What turns prev into next on the screen, the cursor at the frame's top left (col: its column, 0-based) before
// and after; prev null draws every cell
export function paint(prev: string[] | null, next: string[], width: number, col = 0): string {
  let out = '';
  let row = 0;
  let at = -1;
  let sgr = '';
  for (let i = 0; i < next.length; i++) {
    if (prev && prev[i] === next[i]) continue;
    const r = Math.floor(i / width),
      c = i % width;
    if (r !== row) {
      out += `\x1b[${r - row}B`;
      row = r;
      at = -1;
    }
    if (c !== at) out += `\x1b[${col + c + 1}G`;
    // the glyph after the SGR: one character, two code units for an octant
    const cell = next[i],
      end = cell.lastIndexOf('m') + 1,
      glyph = cell.slice(end),
      style = cell.slice(0, end);
    // a run of cells in the same colours writes them once
    out += style === sgr ? glyph : cell;
    sgr = style;
    at = c + 1;
  }
  if (!out) return '';
  return `${out}\x1b[0m${row ? `\x1b[${row}A` : ''}\r`;
}

// Text cut into lines of at most width characters, at spaces when it can
// shortcut: one column a character, so wide CJK and emoji overflow a little; measure with a width table if it shows
export function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      let w = word;
      while ([...w].length > width) {
        if (line) lines.push(line);
        line = '';
        lines.push([...w].slice(0, width).join(''));
        w = [...w].slice(width).join('');
      }
      if (!line) line = w;
      else if ([...line].length + 1 + [...w].length <= width) line += ` ${w}`;
      else {
        lines.push(line);
        line = w;
      }
    }
    lines.push(line);
  }
  return lines;
}

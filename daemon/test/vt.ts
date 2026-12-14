// A small terminal for the bmo terminal's tests and screenshots: it plays what bmo wrote (cursor moves, erases,
// colours, scrolling into a scrollback, synchronized output, kitty graphics pictures and their placements) into a
// grid of cells, and draws the grid as an HTML page (test/term-shot.ts turns it into a PNG). Only what bmo writes.
import { readFileSync } from 'node:fs';
import { charWidth } from '../src/term/style.ts';

type Cell = { ch: string; fg: string; bg: string; bold: boolean; under: boolean };
type Placement = { id: number; line: number; col: number; cols: number; rows: number };

const PALETTE = (n: number): string => {
  const base = [
    '#000000',
    '#cd0000',
    '#00cd00',
    '#cdcd00',
    '#0000ee',
    '#cd00cd',
    '#00cdcd',
    '#e5e5e5',
    '#7f7f7f',
    '#ff0000',
    '#00ff00',
    '#ffff00',
    '#5c5cff',
    '#ff00ff',
    '#00ffff',
    '#ffffff',
  ];
  if (n < 16) return base[n];
  if (n >= 232) {
    const v = 8 + (n - 232) * 10;
    return `rgb(${v},${v},${v})`;
  }
  const i = n - 16;
  const lv = [0, 95, 135, 175, 215, 255];
  return `rgb(${lv[Math.floor(i / 36)]},${lv[Math.floor(i / 6) % 6]},${lv[i % 6]})`;
};

export class Vt {
  cols: number;
  rows: number;
  screen: Cell[][];
  scrollback: Cell[][] = [];
  row = 0;
  col = 0;
  private pen = { fg: '', bg: '', bold: false, under: false };
  images = new Map<number, string>();
  private pending = new Map<number, string>();
  private chunkFor = 0;
  placements: Placement[] = [];
  private rest = '';

  constructor(cols: number, rows: number) {
    this.cols = cols;
    this.rows = rows;
    this.screen = Array.from({ length: rows }, () => this.blankRow());
  }
  private blank(): Cell {
    return { ch: ' ', fg: '', bg: '', bold: false, under: false };
  }
  private blankRow(): Cell[] {
    return Array.from({ length: this.cols }, () => this.blank());
  }
  // a line's index counting the scrollback, so a placement scrolls with its text
  private lineOf(row: number): number {
    return this.scrollback.length + row;
  }

  private lf() {
    if (this.row < this.rows - 1) this.row++;
    else {
      this.scrollback.push(this.screen.shift() as Cell[]);
      this.screen.push(this.blankRow());
    }
  }

  private put(ch: string) {
    const w = charWidth(ch.codePointAt(0) as number);
    if (w === 0) return;
    if (this.col + w > this.cols) {
      this.col = 0;
      this.lf();
    }
    this.screen[this.row][this.col] = { ch, ...this.pen };
    if (w === 2 && this.col + 1 < this.cols) this.screen[this.row][this.col + 1] = { ch: '', ...this.pen };
    this.col += w;
  }

  private sgr(params: string) {
    const p = params === '' ? [0] : params.split(';').map(Number);
    for (let i = 0; i < p.length; i++) {
      const n = p[i];
      if (n === 0) this.pen = { fg: '', bg: '', bold: false, under: false };
      else if (n === 1) this.pen.bold = true;
      else if (n === 4) this.pen.under = true;
      else if (n === 22) this.pen.bold = false;
      else if (n === 24) this.pen.under = false;
      else if (n === 39) this.pen.fg = '';
      else if (n === 49) this.pen.bg = '';
      else if (n === 38 || n === 48) {
        const key = n === 38 ? 'fg' : 'bg';
        if (p[i + 1] === 2) {
          this.pen[key] = `rgb(${p[i + 2]},${p[i + 3]},${p[i + 4]})`;
          i += 4;
        } else {
          this.pen[key] = PALETTE(p[i + 2]);
          i += 2;
        }
      } else if (n >= 30 && n <= 37) this.pen.fg = PALETTE(n - 30);
      else if (n >= 40 && n <= 47) this.pen.bg = PALETTE(n - 40);
    }
  }

  private graphics(body: string) {
    const [head, data = ''] = body.split(';');
    const k: Record<string, string> = {};
    for (const kv of head.split(',')) {
      const [a, b] = kv.split('=');
      k[a] = b;
    }
    const id = Number(k.i ?? this.chunkFor);
    // an animation's frames and its play: the page shows its first frame
    if (k.a === 'f' || k.a === 'a') return;
    // a picture read from a file: the file's bytes, as the terminal reads them
    if (k.t === 'f' && (k.a === 't' || k.a === 'T')) {
      try {
        this.images.set(id, readFileSync(Buffer.from(data, 'base64').toString()).toString('base64'));
      } catch {}
      return;
    }
    if (k.a === 't' || k.a === 'T' || (!k.a && this.chunkFor)) {
      const at = k.i ? id : this.chunkFor;
      this.pending.set(at, (this.pending.get(at) ?? '') + data);
      this.chunkFor = k.m === '1' ? at : 0;
      if (k.m !== '1') {
        this.images.set(at, this.pending.get(at) ?? '');
        this.pending.delete(at);
      }
      return;
    }
    if (k.a === 'p') {
      this.placements = this.placements.filter((p) => p.id !== id);
      this.placements.push({ id, line: this.lineOf(this.row), col: this.col, cols: Number(k.c), rows: Number(k.r) });
      return;
    }
    if (k.a === 'd') {
      this.placements = this.placements.filter((p) => p.id !== id);
      if (k.d === 'I') this.images.delete(id);
    }
  }

  // how many characters it was given
  length = 0;

  write(data: string) {
    this.length += data.length;
    let s = this.rest + data;
    this.rest = '';
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '\x1b') {
        const n = s[i + 1];
        if (n === undefined) {
          this.rest = s.slice(i);
          return;
        }
        if (n === '[') {
          const m = /^\x1b\[([<>?=]?)([\d;:]*)([\x20-\x2f]*)([\x40-\x7e])/.exec(s.slice(i));
          if (!m) {
            this.rest = s.slice(i);
            return;
          }
          i += m[0].length;
          const [, priv, params, , fin] = m;
          if (priv) continue;
          const p = params.split(';').map((x) => Number.parseInt(x || '0', 10));
          const n1 = p[0] || 1;
          if (fin === 'H') {
            this.row = Math.min(this.rows - 1, (p[0] || 1) - 1);
            this.col = Math.min(this.cols - 1, (p[1] || 1) - 1);
          } else if (fin === 'G') this.col = Math.min(this.cols - 1, n1 - 1);
          else if (fin === 'A') this.row = Math.max(0, this.row - n1);
          else if (fin === 'B') this.row = Math.min(this.rows - 1, this.row + n1);
          else if (fin === 'C') this.col = Math.min(this.cols - 1, this.col + n1);
          else if (fin === 'D') this.col = Math.max(0, this.col - n1);
          else if (fin === 'K') {
            const from = p[0] === 2 ? 0 : this.col;
            for (let x = from; x < this.cols; x++) this.screen[this.row][x] = this.blank();
          } else if (fin === 'J') {
            for (let x = this.col; x < this.cols; x++) this.screen[this.row][x] = this.blank();
            for (let y = this.row + 1; y < this.rows; y++) this.screen[y] = this.blankRow();
          } else if (fin === 'm') this.sgr(params);
          continue;
        }
        if (n === ']' || n === '_' || n === 'P') {
          const rest = s.slice(i + 2);
          const end = /\x1b\\|\x07/.exec(rest);
          if (!end) {
            this.rest = s.slice(i);
            return;
          }
          const body = rest.slice(0, end.index);
          if (n === '_' && body.startsWith('G')) this.graphics(body.slice(1));
          i += 2 + end.index + end[0].length;
          continue;
        }
        i += 2;
        continue;
      }
      if (c === '\r') this.col = 0;
      else if (c === '\n') this.lf();
      else if (c >= ' ') {
        const cp = s.codePointAt(i) as number;
        const ch = String.fromCodePoint(cp);
        this.put(ch);
        i += ch.length;
        continue;
      }
      i++;
    }
    s = '';
  }

  // the screen as text, one string a row (trailing spaces cut)
  text(): string[] {
    return this.screen.map((r) =>
      r
        .map((c) => c.ch)
        .join('')
        .trimEnd(),
    );
  }
  scrolled(): string[] {
    return this.scrollback.map((r) =>
      r
        .map((c) => c.ch)
        .join('')
        .trimEnd(),
    );
  }

  // The screen (and the last `back` lines of the scrollback above it) as an HTML page
  html(title: string, back = 0, font = 'Adwaita Mono'): string {
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const lines = [...this.scrollback.slice(this.scrollback.length - back), ...this.screen];
    const first = this.scrollback.length - back;
    const LH = 20;
    let body = '';
    lines.forEach((r, y) => {
      let row = '';
      let run = '';
      let style = '';
      const flush = () => {
        if (run) row += style ? `<span style="${style}">${esc(run)}</span>` : esc(run);
        run = '';
      };
      for (const c of r) {
        if (c.ch === '') continue;
        const st = `${c.fg ? `color:${c.fg};` : ''}${c.bg ? `background:${c.bg};` : ''}${c.bold ? 'font-weight:bold;' : ''}${c.under ? 'text-decoration:underline;' : ''}`;
        if (st !== style) {
          flush();
          style = st;
        }
        run += c.ch;
      }
      flush();
      body += `<div class="r" style="top:${y * LH}px">${row}</div>`;
    });
    for (const p of this.placements) {
      const data = this.images.get(p.id);
      if (!data) continue;
      const y = p.line - first;
      body += `<img src="data:image/png;base64,${data}" style="left:calc(${p.col}ch + 12px);top:${y * LH + 12}px;width:${p.cols}ch;height:${p.rows * LH}px">`;
    }
    return `<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><style>
body{margin:0;background:#101314}
.t{position:relative;margin:12px;font:16px/${LH}px '${font}',monospace;color:#d9e0dc;height:${lines.length * LH}px;width:${this.cols}ch;font-variant-ligatures:none}
.r{position:absolute;left:0;white-space:pre;height:${LH}px}
img{position:absolute;image-rendering:auto}
</style><div class="t">${body}</div>`;
  }
}

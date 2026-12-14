// The live block (SPEC §2): the last rows of the terminal, bottom-anchored, everything above left to the terminal.
// Rows are rewritten only when they changed, each frame is one write inside synchronized output. Finished
// exchanges are written above the block: into the blank rows left under the shell's prompt first, then the
// screen scrolls and the block is drawn again under them. Positions are absolute: the block's top row is known
// from the cursor's row at start (a DSR answer) and from every scroll the block makes itself.
import type { Art } from './art.ts';
import type { Colors } from './style.ts';
import { type Line, render, width } from './style.ts';

export type Row = { col: number; line: Line };

const SYNC_ON = '\x1b[?2026h';
const SYNC_OFF = '\x1b[?2026l';
const at = (row: number, col: number) => `\x1b[${row};${col}H`;

export class Screen {
  rows = 24;
  cols = 80;
  // the block's top row and height; the row the next finished exchange goes to (1-based)
  top = 0;
  height = 0;
  textRow = 1;
  private prev: string[] = [];
  private widths: number[] = [];
  private cursor: { row: number; col: number } | null = null;
  art: Art | null = null;

  private write: (s: string) => void;
  private colors: Colors;

  constructor(write: (s: string) => void, colors: Colors) {
    this.write = write;
    this.colors = colors;
  }

  // The block starts under the prompt: the cursor's row (null: not known, the bottom)
  start(row: number | null, rows: number, cols: number): void {
    this.rows = rows;
    this.cols = cols;
    this.textRow = Math.min(rows, Math.max(1, row ?? rows));
    this.top = 0;
    this.height = 0;
  }

  private restore(): string {
    return this.cursor ? `${at(this.top + this.cursor.row, this.cursor.col + 1)}\x1b[?25h` : '';
  }

  // The block h rows high at the bottom, the text rows above it kept: scrolls the screen when there is no room;
  // everything of the block is drawn again after
  private fit(h: number): string {
    let out = this.art?.reset() ?? '';
    const top = Math.max(1, this.rows - h + 1);
    if (top < this.textRow) {
      const k = this.textRow - top;
      out += `${at(this.rows, 1)}${'\n'.repeat(k)}`;
      this.textRow -= k;
    }
    out += `${at(Math.min(top, this.top || top), 1)}\x1b[J`;
    this.top = top;
    this.height = h;
    this.prev = [];
    this.widths = [];
    return out;
  }

  // The block's rows; cursor: where the terminal's cursor goes (row, col in the block), null hides it
  draw(
    rows: Row[],
    cursor: { row: number; col: number } | null,
    art?: { row: number; col: number; seq: () => string },
  ): void {
    let out = `${SYNC_ON}\x1b[?25l`;
    if (rows.length !== this.height) out += this.fit(rows.length);
    rows.forEach((r, i) => {
      const text = render(r.line, this.colors);
      const key = `${r.col}|${text}`;
      if (this.prev[i] === key) return;
      out += `${at(this.top + i, r.col + 1)}${text}\x1b[K`;
      this.prev[i] = key;
      this.widths[i] = r.col + width(r.line);
    });
    if (art) out += `${at(this.top + art.row, 1)}${art.seq()}`;
    this.cursor = cursor;
    out += `${this.restore()}${SYNC_OFF}`;
    this.write(out);
  }

  // Only BMO: a frame at row, col (0-based in the block)
  drawArt(row: number, seq: string): void {
    if (!seq || !this.height) return;
    this.write(`${SYNC_ON}\x1b[?25l${at(this.top + row, 1)}${seq}${this.restore()}${SYNC_OFF}`);
  }

  // Everything drawn again (Ctrl+L, a picture lost)
  invalidate(): void {
    this.height = 0;
  }

  // Lines written above the block, for good: ordinary text the terminal scrolls, selects and keeps
  commit(lines: Line[]): void {
    if (!lines.length) return;
    const text = lines.map((l) => render(l, this.colors).replace(/ +(\x1b\[0m)?$/, '$1'));
    let out = `${SYNC_ON}\x1b[?25l`;
    if (this.height && this.textRow + text.length <= this.top) {
      out += `${at(this.textRow, 1)}${text.map((t) => `${t}\x1b[K`).join('\r\n')}`;
      this.textRow += text.length;
      out += `${this.restore()}${SYNC_OFF}`;
      this.write(out);
      return;
    }
    // no room left: the block goes, the text is written, the block comes back under it at the next draw
    out += `${this.art?.reset() ?? ''}${at(this.textRow, 1)}\x1b[J${text.join('\r\n')}\r\n`;
    this.textRow = Math.min(this.rows, this.textRow + text.length);
    this.top = 0;
    this.height = 0;
    this.prev = [];
    out += SYNC_OFF;
    this.write(out);
  }

  // The terminal changed size: what it reflowed of the block goes (its rows wrapped when it got narrower), the
  // block is drawn again at the bottom at the next draw
  resize(rows: number, cols: number): void {
    const wrapped = this.widths.reduce((n, w) => n + Math.max(1, Math.ceil(w / Math.max(1, cols))), 0);
    const bottom = Math.min(rows, this.top + this.height - 1 - Math.max(0, this.rows - rows));
    const top = Math.max(1, Math.min(bottom - wrapped + 1, rows));
    this.write(`${SYNC_ON}${this.art?.reset() ?? ''}${at(top, 1)}\x1b[J${SYNC_OFF}`);
    this.rows = rows;
    this.cols = cols;
    this.textRow = Math.min(this.textRow, top);
    this.top = 0;
    this.height = 0;
    this.prev = [];
  }

  // The block goes for good; the last lines are written where it was, the cursor after them
  end(lines: Line[]): void {
    let out = `${SYNC_ON}${this.art?.free() ?? ''}${at(this.textRow, 1)}\x1b[J`;
    out += lines.map((l) => `${render(l, this.colors)}\r\n`).join('');
    out += `\x1b[0m\x1b[?25h${SYNC_OFF}`;
    this.height = 0;
    this.write(out);
  }
}

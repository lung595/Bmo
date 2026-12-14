// The input bar's text: several lines, a cursor, the usual line keys (Ctrl+A E W U K, Alt+B F, Ctrl+arrows),
// and the history of what was sent (↑ on the first line, ↓ on the last; the draft waits at the bottom).
import { charWidth } from './style.ts';

const cps = (s: string): string[] => [...s];

export class Editor {
  text = '';
  // the cursor, in code points
  at = 0;
  private past: string[] = [];
  private back = -1;
  private draft = '';

  get empty(): boolean {
    return this.text === '';
  }
  set(text: string): void {
    this.text = text;
    this.at = cps(text).length;
  }
  clear(): void {
    this.set('');
    this.back = -1;
  }
  insert(s: string): void {
    const c = cps(this.text);
    const add = cps(s);
    c.splice(this.at, 0, ...add);
    this.text = c.join('');
    this.at += add.length;
  }
  private cut(from: number, to: number): void {
    const c = cps(this.text);
    c.splice(from, to - from);
    this.text = c.join('');
    this.at = from;
  }
  backspace(): void {
    if (this.at > 0) this.cut(this.at - 1, this.at);
  }
  del(): void {
    if (this.at < cps(this.text).length) this.cut(this.at, this.at + 1);
  }
  // the line the cursor is on: its start and end, in code points
  private line(): [number, number] {
    const c = cps(this.text);
    let a = this.at;
    while (a > 0 && c[a - 1] !== '\n') a--;
    let b = this.at;
    while (b < c.length && c[b] !== '\n') b++;
    return [a, b];
  }
  left(): void {
    this.at = Math.max(0, this.at - 1);
  }
  right(): void {
    this.at = Math.min(cps(this.text).length, this.at + 1);
  }
  home(): void {
    this.at = this.line()[0];
  }
  end(): void {
    this.at = this.line()[1];
  }
  private wordStart(): number {
    const c = cps(this.text);
    let i = this.at;
    while (i > 0 && /\s/.test(c[i - 1])) i--;
    while (i > 0 && !/\s/.test(c[i - 1])) i--;
    return i;
  }
  wordLeft(): void {
    this.at = this.wordStart();
  }
  wordRight(): void {
    const c = cps(this.text);
    let i = this.at;
    while (i < c.length && /\s/.test(c[i])) i++;
    while (i < c.length && !/\s/.test(c[i])) i++;
    this.at = i;
  }
  killWord(): void {
    this.cut(this.wordStart(), this.at);
  }
  killStart(): void {
    this.cut(this.line()[0], this.at);
  }
  killEnd(): void {
    const [, b] = this.line();
    this.cut(this.at, b === this.at && b < cps(this.text).length ? b + 1 : b);
  }
  // up and down move between lines; false on the first or last one (the history's turn)
  up(): boolean {
    const [a] = this.line();
    if (a === 0) return false;
    const col = this.at - a;
    this.at = a - 1;
    const [pa] = this.line();
    this.at = Math.min(pa + col, a - 1);
    return true;
  }
  down(): boolean {
    const [a, b] = this.line();
    if (b >= cps(this.text).length) return false;
    const col = this.at - a;
    this.at = b + 1;
    const [, nb] = this.line();
    this.at = Math.min(b + 1 + col, nb);
    return true;
  }

  // The messages ↑ walks back through, oldest first
  remember(list: string[]): void {
    this.past = list.filter((a, i, l) => a && a !== l[i - 1]);
    this.back = -1;
  }
  sent(text: string): void {
    if (text && this.past.at(-1) !== text) this.past.push(text);
    this.back = -1;
  }
  older(): boolean {
    if (this.back + 1 >= this.past.length) return false;
    if (this.back < 0) this.draft = this.text;
    this.back++;
    this.set(this.past[this.past.length - 1 - this.back]);
    return true;
  }
  newer(): boolean {
    if (this.back < 0) return false;
    this.back--;
    this.set(this.back < 0 ? this.draft : this.past[this.past.length - 1 - this.back]);
    return true;
  }
  get history(): string[] {
    return this.past;
  }

  // The text as rows of at most width cells, wrapped where a line is too long, and the cursor's row and column
  view(width: number): { rows: string[]; row: number; col: number } {
    const rows: string[] = [];
    let row = 0;
    let col = 0;
    let cur = '';
    let w = 0;
    const c = cps(this.text);
    for (let k = 0; k <= c.length; k++) {
      if (k === this.at) {
        row = rows.length;
        col = w;
      }
      if (k === c.length) break;
      const ch = c[k];
      if (ch === '\n') {
        rows.push(cur);
        cur = '';
        w = 0;
        continue;
      }
      const cw = charWidth(ch.codePointAt(0) as number);
      if (w + cw > width) {
        rows.push(cur);
        cur = '';
        w = 0;
        if (k === this.at) {
          row = rows.length;
          col = 0;
        }
      }
      cur += ch;
      w += cw;
    }
    rows.push(cur);
    // the cursor past a full row goes to the next one
    if (col >= width) {
      row++;
      col = 0;
      if (row >= rows.length) rows.push('');
    }
    return { rows, row, col };
  }
}

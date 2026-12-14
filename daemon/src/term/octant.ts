// BMO in cells where the terminal shows no picture: octants (Unicode 16, Symbols for Legacy Computing
// Supplement), 2 x 4 dots a cell. Each cell takes two colours: its dots split between the two farthest apart
// (or opaque and the terminal's background), the glyph says which dots are the foreground.
import { xterm } from './cells.ts';
import type { Colors } from './style.ts';

// The patterns Unicode had before the octants (space, halves, quadrants, quarters); the octants fill the rest in
// order. A mask's bit i is dot i + 1: 1 2 / 3 4 / 5 6 / 7 8
const BEFORE: Record<number, number> = {
  0: 0x20,
  1: 0x1cea8,
  2: 0x1ceab,
  3: 0x1fb82,
  5: 0x2598,
  10: 0x259d,
  15: 0x2580,
  20: 0x1fbe6,
  40: 0x1fbe7,
  63: 0x1fb85,
  64: 0x1cea3,
  80: 0x2596,
  85: 0x258c,
  90: 0x259e,
  95: 0x259b,
  128: 0x1cea0,
  160: 0x2597,
  165: 0x259a,
  170: 0x2590,
  175: 0x259c,
  192: 0x2582,
  240: 0x2584,
  245: 0x2599,
  250: 0x259f,
  252: 0x2586,
  255: 0x2588,
};
export const OCTANTS: string[] = (() => {
  let k = 0;
  return Array.from({ length: 256 }, (_, m) => String.fromCodePoint(BEFORE[m] ?? 0x1cd00 + k++));
})();

const OPAQUE = 128;
const step = (v: number): number => Math.min(255, Math.round(v / 8) * 8);
function code(c: number[], ground: 38 | 48, colors: Colors): string {
  const [r, g, b] = c.map(step);
  return colors === 'truecolor' ? `${ground};2;${r};${g};${b}` : `${ground};5;${xterm(r, g, b)}`;
}
const mean = (dots: number[][]): number[] => [0, 1, 2].map((k) => dots.reduce((n, d) => n + d[k], 0) / dots.length);
const dist = (a: number[], b: number[]): number =>
  Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);

// One cell's SGR and glyph from its 8 dots (RGBA, null for a transparent one)
export function octantCell(dots: (number[] | null)[], colors: Colors): string {
  const opaque = dots.filter((d): d is number[] => !!d);
  if (!opaque.length) return '\x1b[0m ';
  if (opaque.length < 8) {
    const mask = dots.reduce((m, d, i) => (d ? m | (1 << i) : m), 0);
    return `\x1b[0;${code(mean(opaque), 38, colors)}m${OCTANTS[mask]}`;
  }
  // the two dots farthest apart, every other dot with the nearer one
  let a = 0;
  let b = 0;
  let far = -1;
  for (let i = 0; i < 8; i++)
    for (let j = i + 1; j < 8; j++) {
      const d = dist(opaque[i], opaque[j]);
      if (d > far) [a, b, far] = [i, j, d];
    }
  if (far < 24) return `\x1b[0;${code(mean(opaque), 38, colors)}m${OCTANTS[255]}`;
  let mask = 0;
  for (let i = 0; i < 8; i++) if (dist(opaque[i], opaque[a]) <= dist(opaque[i], opaque[b])) mask |= 1 << i;
  const fg = mean(opaque.filter((_, i) => mask & (1 << i)));
  const bg = mean(opaque.filter((_, i) => !(mask & (1 << i))));
  return `\x1b[${code(fg, 38, colors)};${code(bg, 48, colors)}m${OCTANTS[mask]}`;
}

// A frame of width x height RGBA dots as cells, row by row (width / 2 columns, height / 4 rows)
export function octantCells(px: Uint8Array, width: number, height: number, colors: Colors): string[] {
  const cells: string[] = [];
  for (let y = 0; y < height; y += 4)
    for (let x = 0; x < width; x += 2) {
      const dots: (number[] | null)[] = [];
      for (let dy = 0; dy < 4; dy++)
        for (let dx = 0; dx < 2; dx++) {
          const i = ((y + dy) * width + x + dx) * 4;
          dots.push(y + dy < height && px[i + 3] >= OPAQUE ? [px[i], px[i + 1], px[i + 2]] : null);
        }
      cells.push(octantCell(dots, colors));
    }
  return cells;
}

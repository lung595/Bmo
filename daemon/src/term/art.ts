// How BMO is drawn in the live block: a picture (the kitty graphics protocol), octants (2 x 4 dots a cell) or
// half blocks (BMO_ART=half: 1 x 2), and the small face of the stacked layout. Each returns what to write with
// the cursor at his top-left cell; the screen places the cursor and wraps it in synchronized output.
import { readFileSync } from 'node:fs';
import { cellsOf, paint } from './cells.ts';
import { facePicture } from './face-picture.ts';
import { DOTS, type Frame, PICTURE } from './frames.ts';
import { fitBox, forget, place, transmit, unplace } from './graphics.ts';
import { octantCells } from './octant.ts';
import type { Shot } from './stage.ts';
import type { Colors } from './style.ts';

export type ArtKind = 'image' | 'octant' | 'half';

export interface Art {
  // what shows the shot, the cursor at his top-left cell (col: that cell's 0-based column)
  draw(shot: Shot, col: number): string;
  // the next draw is on a cleared area: everything again
  reset(): string;
  // he goes: nothing of him left on the screen nor in the terminal's memory
  free(): string;
}

// Half blocks from the octants' dots: each pixel the mean of 2 x 2 dots
function halve(px: Frame, w: number, h: number): Frame {
  const out = new Uint8Array((w / 2) * (h / 2) * 4);
  for (let y = 0; y < h / 2; y++)
    for (let x = 0; x < w / 2; x++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (const [dx, dy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ]) {
        const i = ((y * 2 + dy) * w + x * 2 + dx) * 4;
        r += px[i] * px[i + 3];
        g += px[i + 1] * px[i + 3];
        b += px[i + 2] * px[i + 3];
        a += px[i + 3];
      }
      if (a) out.set([r / a, g / a, b / a, a / 4], (y * (w / 2) + x) * 4);
    }
  return out;
}

export class CellArt implements Art {
  private cache = new WeakMap<Frame, string[]>();
  private prev: string[] | null = null;
  private kind: 'octant' | 'half';
  private size: 'L' | 'M';
  private colors: Colors;
  constructor(kind: 'octant' | 'half', size: 'L' | 'M', colors: Colors) {
    this.kind = kind;
    this.size = size;
    this.colors = colors;
  }
  cells(shot: Shot): string[] {
    const frame = (this.size === 'L' ? shot.clip.frames : shot.clip.m)[shot.i];
    let c = this.cache.get(frame);
    if (!c) {
      const d = DOTS[this.size];
      c =
        this.kind === 'octant'
          ? octantCells(frame, d.w, d.h, this.colors)
          : cellsOf(halve(frame, d.w, d.h), d.w / 2, d.h / 2, this.colors);
      this.cache.set(frame, c);
    }
    return c;
  }
  get width(): number {
    return DOTS[this.size].w / 2;
  }
  draw(shot: Shot, col: number): string {
    const next = this.cells(shot);
    const s = paint(this.prev, next, this.width, col);
    this.prev = next;
    return s;
  }
  reset(): string {
    this.prev = null;
    return '';
  }
  free(): string {
    return '';
  }
}

// The picture: each frame sent once under an id of its own, then shown by placing it and taking the last one away
export class ImageArt implements Art {
  private ids = new Map<string, number>();
  private sent = new Set<number>();
  private shown = 0;
  private base = 0x4d4f0000 + Math.floor(Math.random() * 0xffff) * 16;
  private box: { cols: number; rows: number; dx: number; dy: number };
  // size: the pictures' (his frames', or the small face's)
  constructor(cols: number, rows: number, cell: { w: number; h: number } | null, size = PICTURE) {
    this.box = fitBox(size.w, size.h, cols, rows, cell);
  }
  draw(shot: Shot, col: number): string {
    const path = shot.clip.png[shot.i];
    return this.show(path, () => readFileSync(path), col);
  }
  // the stacked layout's small face (face-picture.ts)
  face(name: string, col: number): string {
    return this.show(`face:${name}`, () => facePicture(name), col);
  }
  private show(key: string, load: () => Buffer, col: number): string {
    let id = this.ids.get(key);
    if (id === undefined) {
      id = this.base + this.ids.size + 1;
      this.ids.set(key, id);
    }
    if (id === this.shown) return '';
    let out = '';
    if (!this.sent.has(id)) {
      try {
        out += transmit(id, load());
        this.sent.add(id);
      } catch {
        return '';
      }
    }
    const { dx, dy } = this.box;
    out += `${dy ? `\x1b[${dy}B` : ''}\x1b[${col + dx + 1}G${place(id, this.box.cols, this.box.rows)}${dy ? `\x1b[${dy}A` : ''}`;
    if (this.shown) out += unplace(this.shown);
    this.shown = id;
    return out;
  }
  reset(): string {
    const out = this.shown ? unplace(this.shown) : '';
    this.shown = 0;
    return out;
  }
  free(): string {
    const out = [...this.sent].map(forget).join('');
    this.sent.clear();
    this.shown = 0;
    return out;
  }
}

// The stacked layout's face: 16 x 5 cells of half blocks, drawn by hand after the Island's pixel face
const INK: Record<string, number[]> = {
  t: [0x7f, 0xdc, 0xc2],
  f: [0x4f, 0xa5, 0x8c],
  s: [0xd3, 0xf6, 0xd8],
  k: [0x1c, 0x1c, 0x1c],
};
const EDGE = ['.tttttttttttttt.', '.ffffffffffffff.'];
// the screen's 8 rows of 14
// biome-ignore format: the grids are pictures
const SCREENS: Record<string, string[]> = {
  idle: [
    'ssssssssssssss',
    'ssskksssskksss',
    'ssskksssskksss',
    'ssssssssssssss',
    'ssssssssssssss',
    'ssksssssssskss',
    'ssskkkkkkkksss',
    'ssssssssssssss',
  ],
  blink: [
    'ssssssssssssss',
    'ssssssssssssss',
    'sskkksssskkkss',
    'ssssssssssssss',
    'ssssssssssssss',
    'ssksssssssskss',
    'ssskkkkkkkksss',
    'ssssssssssssss',
  ],
  talk: [
    'ssssssssssssss',
    'ssskksssskksss',
    'ssskksssskksss',
    'ssssssssssssss',
    'ssssssssssssss',
    'sssskkkkkkssss',
    'sssskkkkkkssss',
    'ssssskkkksssss',
  ],
  think: [
    'sssskksssskkss',
    'sssskksssskkss',
    'ssssssssssssss',
    'ssssssssssssss',
    'ssssssssssssss',
    'ssssssssssssss',
    'ssssskkkksssss',
    'ssssssssssssss',
  ],
  happy: [
    'ssssssssssssss',
    'ssskssssssksss',
    'ssksksssskskss',
    'ssssssssssssss',
    'ssksssssssskss',
    'ssskkkkkkkksss',
    'sssskkkkkkssss',
    'ssssssssssssss',
  ],
  sad: [
    'ssssssssssssss',
    'ssskksssskksss',
    'ssskksssskksss',
    'ssssssssssssss',
    'ssssssssssssss',
    'sssskkkkkkssss',
    'ssskssssssksss',
    'ssssssssssssss',
  ],
  ask: [
    'ssssssssssssss',
    'ssskksssskksss',
    'ssskksssskksss',
    'ssssssssssssss',
    'ssssssssssssss',
    'sssssskkssssss',
    'sssssskkssssss',
    'ssssssssssssss',
  ],
};
export const FACES = Object.keys(SCREENS);

export function faceCells(face: string, colors: Colors): string[] {
  const rows = [EDGE[0], ...(SCREENS[face] ?? SCREENS.idle).map((r) => `f${r}f`), EDGE[1]];
  const px = new Uint8Array(16 * 10 * 4);
  rows.forEach((r, y) => {
    for (let x = 0; x < 16; x++) {
      const c = INK[r[x]];
      if (c) px.set([...c, 255], (y * 16 + x) * 4);
    }
  });
  return cellsOf(px, 16, 10, colors);
}

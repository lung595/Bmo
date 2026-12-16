// The stacked layout's small face as a picture, for a terminal with the kitty graphics protocol: his screen as the
// Island's face draws it (its colours, the round eyes, the smile), sharp at any cell size, one per state of the
// half-block faces (art.ts). Drawn here with signed distances and anti-aliased edges, no Qt: about 110 ms a face,
// so each is kept on disk (in a folder named after this file's own text, a new drawing draws them again) and drawn
// ahead by bmo --frames.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { encodePng } from '../../../shared/png.ts';
import { CACHE_DIR } from '../config.ts';

// 16 x 10 units (the half-block face's pixels), 40 px a unit: 640 x 400, 16 x 5 cells of 10 x 20 px
const UNIT = 40;
export const FACE_PICTURE = { w: 16 * UNIT, h: 10 * UNIT };

// qml/face/ink.mjs
const INK = [0x1c, 0x1c, 0x1c];
const FRONT = [0x64, 0xc4, 0xa7];
const TOP = [0x7f, 0xdc, 0xc2];
const SCREEN = [0xd3, 0xf6, 0xd8];
const MOUTH = [0x1f, 0x7a, 0x52];

type Sdf = (x: number, y: number) => number;
const LINE = 0.3;

const box =
  (x0: number, y0: number, x1: number, y1: number, r: number): Sdf =>
  (x, y) => {
    const qx = Math.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + r;
    const qy = Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  };
const ellipse =
  (cx: number, cy: number, rx: number, ry: number): Sdf =>
  (x, y) =>
    (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry);
const segment =
  (ax: number, ay: number, bx: number, by: number): Sdf =>
  (x, y) => {
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - ax - t * dx, y - ay - t * dy);
  };
// an arc of a circle from angle a0 to a1 (degrees, y down: 90 is below the centre)
const arc =
  (cx: number, cy: number, r: number, a0: number, a1: number): Sdf =>
  (x, y) => {
    let a = (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
    if (a < a0 - 180) a += 360;
    if (a >= a0 && a <= a1) return Math.abs(Math.hypot(x - cx, y - cy) - r);
    const end = (d: number) =>
      Math.hypot(x - cx - r * Math.cos((d * Math.PI) / 180), y - cy - r * Math.sin((d * Math.PI) / 180));
    return Math.min(end(a0), end(a1));
  };
const stroke =
  (s: Sdf, w = LINE): Sdf =>
  (x, y) =>
    s(x, y) - w / 2;
const union =
  (...s: Sdf[]): Sdf =>
  (x, y) =>
    Math.min(...s.map((f) => f(x, y)));
// the lower half of a disc: an open mouth
const halfDisc =
  (cx: number, cy: number, r: number): Sdf =>
  (x, y) =>
    Math.max(Math.hypot(x - cx, y - cy) - r, cy - y);

type Layer = [Sdf, number[]];
const outlined = (s: Sdf, fill: number[], w = 0.2): Layer[] => [
  [s, fill],
  [(x, y) => Math.abs(s(x, y)) - w / 2, INK],
];

const EYES = union(ellipse(5.4, 3.7, 0.42, 0.62), ellipse(10.6, 3.7, 0.42, 0.62));
const SMILE = stroke(arc(8, 4.6, 2, 35, 145));
const FEATURES: Record<string, Layer[]> = {
  idle: [
    [EYES, INK],
    [SMILE, INK],
  ],
  blink: [
    [stroke(union(segment(4.9, 3.8, 5.9, 3.8), segment(10.1, 3.8, 11.1, 3.8))), INK],
    [SMILE, INK],
  ],
  talk: [[EYES, INK], ...outlined(halfDisc(8, 5.5, 1.5), MOUTH, LINE)],
  think: [
    [union(ellipse(6.1, 3.1, 0.42, 0.62), ellipse(11.3, 3.1, 0.42, 0.62)), INK],
    [stroke(segment(7.2, 6.5, 8.8, 6.3)), INK],
  ],
  happy: [
    [
      stroke(
        union(
          segment(4.8, 4, 5.4, 3.3),
          segment(5.4, 3.3, 6, 4),
          segment(10, 4, 10.6, 3.3),
          segment(10.6, 3.3, 11.2, 4),
        ),
      ),
      INK,
    ],
    ...outlined(halfDisc(8, 5.2, 2), MOUTH, LINE),
  ],
  sad: [
    [EYES, INK],
    [stroke(arc(8, 7.8, 1.7, 215, 325)), INK],
  ],
  ask: [
    [EYES, INK],
    [stroke(arc(8, 6.2, 0.5, -180, 180), 0.28), INK],
  ],
};
export const PICTURED_FACES = Object.keys(FEATURES);

// His body around the screen, the top face lighter, then the screen and the face's features
function layers(face: string): Layer[] {
  const body = box(0.15, 0.15, 15.85, 9.85, 0.9);
  return [
    [body, FRONT],
    [(x, y) => Math.max(body(x, y), y - 1.1), TOP],
    [(x, y) => Math.abs(body(x, y)) - 0.11, INK],
    ...outlined(box(1.3, 1.25, 14.7, 8.75, 0.8), SCREEN),
    ...(FEATURES[face] ?? FEATURES.idle),
  ];
}

const made = new Map<string, Buffer>();
let dir: string | null = null;
const pictures = () =>
  (dir ??= join(
    CACHE_DIR,
    'term-pictures',
    `${createHash('sha256')
      .update(readFileSync(import.meta.filename))
      .digest('hex')
      .slice(0, 12)}`,
  ));
// The face's PNG (FACE_PICTURE's size): from memory, else from disk, else drawn and kept on both
export function facePicture(face: string): Buffer {
  const key = face in FEATURES ? face : 'idle';
  const hit = made.get(key);
  if (hit) return hit;
  const file = join(pictures(), `${key}.png`);
  try {
    const kept = readFileSync(file);
    made.set(key, kept);
    return kept;
  } catch {}
  const png = draw(key);
  made.set(key, png);
  try {
    mkdirSync(pictures(), { recursive: true });
    writeFileSync(file, png);
  } catch {
    // shortcut: an older drawing's folder is never deleted (70 kB each), clean term-pictures/ if it ever grows
  }
  return png;
}

function draw(key: string): Buffer {
  const { w, h } = FACE_PICTURE;
  const data = new Uint8Array(w * h * 4);
  const all = layers(key);
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      const x = (px + 0.5) / UNIT;
      const y = (py + 0.5) / UNIT;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (const [sdf, c] of all) {
        const k = Math.max(0, Math.min(1, 0.5 - sdf(x, y) * UNIT));
        if (!k) continue;
        r += (c[0] - r) * k;
        g += (c[1] - g) * k;
        b += (c[2] - b) * k;
        a += (1 - a) * k;
      }
      data.set([r, g, b, a * 255], (py * w + px) * 4);
    }
  return encodePng({ width: w, height: h, data });
}

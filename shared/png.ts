// A small PNG reader and writer, for the render tests and the terminal's frames (daemon/src/term/frames.ts): 8-bit, non-interlaced, grey, RGB, RGBA (what Qt writes)
// or a palette, returned as RGBA pixels; written as RGBA or as a palette of at most 256 colours.
import { crc32, deflateSync, inflateSync } from 'node:zlib';

export type Image = { width: number; height: number; data: Uint8Array };

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

// PNG's Paeth predictor: the neighbour (left, up, up-left) nearest to left + up - up-left
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export function decodePng(file: Buffer): Image {
  if (file.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let width = 0;
  let height = 0;
  let type = 0;
  const idat: Buffer[] = [];
  let plte: Buffer | null = null;
  let trns: Buffer | null = null;
  for (let at = 8; at < file.length; ) {
    const len = file.readUInt32BE(at);
    const kind = file.toString('ascii', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + len);
    if (kind === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      type = body[9];
      if (body[8] !== 8 || body[12] !== 0) throw new Error('only 8-bit, non-interlaced PNGs');
    } else if (kind === 'IDAT') idat.push(body);
    else if (kind === 'PLTE') plte = body;
    else if (kind === 'tRNS') trns = body;
    else if (kind === 'IEND') break;
    at += 12 + len;
  }
  const n = CHANNELS[type];
  if (!n) throw new Error('unsupported PNG colour type ' + type);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * n;
  const px = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= n ? px[y * stride + x - n] : 0;
      const b = y > 0 ? px[(y - 1) * stride + x] : 0;
      const c = x >= n && y > 0 ? px[(y - 1) * stride + x - n] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) v += paeth(a, b, c);
      px[y * stride + x] = v & 255;
    }
  }
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const s = px.subarray(i * n, i * n + n);
    if (type === 3) {
      const k = s[0];
      data.set([plte?.[k * 3] ?? 0, plte?.[k * 3 + 1] ?? 0, plte?.[k * 3 + 2] ?? 0, trns?.[k] ?? 255], i * 4);
      continue;
    }
    data.set(
      n === 1 ? [s[0], s[0], s[0], 255] : n === 2 ? [s[0], s[0], s[0], s[1]] : n === 3 ? [s[0], s[1], s[2], 255] : s,
      i * 4,
    );
  }
  return { width, height, data };
}

// RGBA pixels as a PNG
export function encodePng(img: Image): Buffer {
  return pngFile(img.width, img.height, 6, img.data, 4);
}

// A paletted PNG: one byte a pixel, an index in palette (RGBA, at most 256 colours); its transparency in tRNS
export function encodeIndexed(width: number, height: number, index: Uint8Array, palette: Uint8Array): Buffer {
  const n = palette.length / 4;
  const plte = Buffer.alloc(n * 3);
  const trns = Buffer.alloc(n);
  for (let k = 0; k < n; k++) {
    plte.set(palette.subarray(k * 4, k * 4 + 3), k * 3);
    trns[k] = palette[k * 4 + 3];
  }
  return pngFile(width, height, 3, index, 1, [
    ['PLTE', plte],
    ['tRNS', trns],
  ]);
}

function pngFile(
  width: number,
  height: number,
  type: number,
  data: Uint8Array,
  bpp: number,
  extra: [string, Buffer][] = [],
): Buffer {
  const row = width * bpp;
  // each row with the filter that leaves the smallest differences (PNG's usual heuristic): about 13 % smaller
  const raw = Buffer.alloc((row + 1) * height);
  const line = new Uint8Array(row);
  for (let y = 0; y < height; y++) {
    const o = y * (row + 1);
    let best = Number.POSITIVE_INFINITY;
    // a palette's indexes are not values: no prediction (PNG's advice)
    for (let t = 0; t < (type === 3 ? 1 : 5); t++) {
      let sum = 0;
      for (let x = 0; x < row; x++) {
        const i = y * row + x;
        const a = x >= bpp ? data[i - bpp] : 0;
        const b = y ? data[i - row] : 0;
        const c = x >= bpp && y ? data[i - row - bpp] : 0;
        const guess = t === 0 ? 0 : t === 1 ? a : t === 2 ? b : t === 3 ? (a + b) >> 1 : paeth(a, b, c);
        const v = (data[i] - guess) & 255;
        line[x] = v;
        sum += v < 128 ? v : 256 - v;
      }
      if (sum < best) {
        best = sum;
        raw[o] = t;
        raw.set(line, o + 1);
      }
    }
  }
  const chunk = (kind: string, body: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(kind, 4, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
    return Buffer.concat([head, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, type, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    ...extra.map(([k, b]) => chunk(k, b)),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

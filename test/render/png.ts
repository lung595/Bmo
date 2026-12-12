// A small PNG reader for the render tests: 8-bit, non-interlaced, grey, RGB or RGBA (what Qt writes),
// returned as RGBA pixels.
import { inflateSync } from 'node:zlib';

export type Image = { width: number; height: number; data: Uint8Array };

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };

export function decodePng(file: Buffer): Image {
  if (file.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let width = 0;
  let height = 0;
  let type = 0;
  const idat: Buffer[] = [];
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
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      px[y * stride + x] = v & 255;
    }
  }
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const s = px.subarray(i * n, i * n + n);
    data.set(
      n === 1 ? [s[0], s[0], s[0], 255] : n === 2 ? [s[0], s[0], s[0], s[1]] : n === 3 ? [s[0], s[1], s[2], 255] : s,
      i * 4,
    );
  }
  return { width, height, data };
}

// The share of pixels where a channel differs by more than `tolerance` (0..255)
export function diffShare(a: Image, b: Image, tolerance = 24): number {
  if (a.width !== b.width || a.height !== b.height) return 1;
  let off = 0;
  for (let i = 0; i < a.data.length; i += 4)
    for (let c = 0; c < 4; c++)
      if (Math.abs(a.data[i + c] - b.data[i + c]) > tolerance) {
        off++;
        break;
      }
  return off / (a.width * a.height);
}

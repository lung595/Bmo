// BMO's pictures in 256 colours (frames.ts): a frame has 2 000 to 3 700 colours, a palette PNG about half the bytes.
// Median cut over the frame's own colours (each weighted by its pixels, alpha a channel like the others), a few
// rounds of k-means to settle the palette, each pixel then the nearest colour. No dithering: measured at his size on
// screen, it was farther from the original (Floyd-Steinberg, full or half) and bigger.
import type { Image } from '../../../shared/png.ts';

type Box = { colours: number[]; best?: number; at?: number };

export function quantize(img: Image, size = 256): { index: Uint8Array; palette: Uint8Array } {
  const { data } = img;
  const count = new Map<number, number>();
  for (let i = 0; i < data.length; i += 4) {
    const k = data[i + 3] === 0 ? 0 : ((data[i] << 24) | (data[i + 1] << 16) | (data[i + 2] << 8) | data[i + 3]) >>> 0;
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  const colours = [...count.keys()];
  const ch = (k: number, c: number) => (k >>> (24 - 8 * c)) & 255;
  let palette: number[][];
  if (colours.length <= size) palette = colours.map((k) => [0, 1, 2, 3].map((c) => ch(k, c)));
  else {
    // median cut: split the box with the widest weighted channel at its weighted median
    const boxes: Box[] = [{ colours }];
    const spread = (b: Box) => {
      let best = -1;
      let at = 0;
      for (let c = 0; c < 4; c++) {
        let lo = 255;
        let hi = 0;
        for (const k of b.colours) {
          const v = ch(k, c);
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
        const w = (hi - lo) * Math.sqrt(b.colours.reduce((s, k) => s + (count.get(k) ?? 0), 0));
        if (w > best) {
          best = w;
          at = c;
        }
      }
      return { best, at };
    };
    while (boxes.length < size) {
      let pick = -1;
      let most = 0;
      let channel = 0;
      boxes.forEach((b, i) => {
        if (b.colours.length < 2) return;
        // a box's spread is measured once
        if (b.best === undefined) Object.assign(b, spread(b));
        if ((b.best ?? 0) > most) {
          most = b.best ?? 0;
          pick = i;
          channel = b.at ?? 0;
        }
      });
      if (pick < 0) break;
      const b = boxes[pick].colours.sort((x, y) => ch(x, channel) - ch(y, channel));
      const total = b.reduce((s, k) => s + (count.get(k) ?? 0), 0);
      let acc = 0;
      let cut = 1;
      for (; cut < b.length - 1; cut++) {
        acc += count.get(b[cut - 1]) ?? 0;
        if (acc >= total / 2) break;
      }
      boxes.splice(pick, 1, { colours: b.slice(0, cut) }, { colours: b.slice(cut) });
    }
    const mean = (ks: number[]) => {
      const s = [0, 0, 0, 0];
      let n = 0;
      for (const k of ks) {
        const w = count.get(k) ?? 0;
        for (let c = 0; c < 4; c++) s[c] += ch(k, c) * w;
        n += w;
      }
      return s.map((v) => Math.round(v / n));
    };
    palette = boxes.map((b) => mean(b.colours));
    // k-means: each colour to its nearest entry, each entry the mean of its colours
    for (let round = 0; round < 4; round++) {
      const groups: number[][] = palette.map(() => []);
      for (const k of colours) groups[nearest(palette, ch(k, 0), ch(k, 1), ch(k, 2), ch(k, 3))].push(k);
      palette = palette.map((p, i) => (groups[i].length ? mean(groups[i]) : p));
    }
  }
  const index = new Uint8Array(data.length / 4);
  const memo = new Map<number, number>();
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const k = data[i + 3] === 0 ? 0 : ((data[i] << 24) | (data[i + 1] << 16) | (data[i + 2] << 8) | data[i + 3]) >>> 0;
    let j = memo.get(k);
    if (j === undefined) {
      j = nearest(palette, ch(k, 0), ch(k, 1), ch(k, 2), ch(k, 3));
      memo.set(k, j);
    }
    index[p] = j;
  }
  const out = new Uint8Array(palette.length * 4);
  for (const [i, p] of palette.entries()) out.set(p, i * 4);
  return { index, palette: out };
}

function nearest(palette: number[][], r: number, g: number, b: number, a: number): number {
  let best = 0;
  let d = Number.POSITIVE_INFINITY;
  for (let i = 0; i < palette.length; i++) {
    const p = palette[i];
    // colour counts by its alpha: a see-through pixel's colour barely shows
    const al = Math.max(a, p[3]) / 255;
    const e = ((r - p[0]) ** 2 * 2 + (g - p[1]) ** 2 * 4 + (b - p[2]) ** 2 * 3) * al * al + (a - p[3]) ** 2 * 4;
    if (e < d) {
      d = e;
      best = i;
    }
  }
  return best;
}

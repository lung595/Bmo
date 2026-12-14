// The render tests' pictures: the PNG reader (shared/png.ts) and how far two pictures differ.
import type { Image } from '../../shared/png.ts';

export { decodePng, type Image } from '../../shared/png.ts';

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

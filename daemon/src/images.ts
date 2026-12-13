// Pictures sent with a message (pasted or dropped in the chat), read in base64 for the brains.
import { readFile, stat } from 'node:fs/promises';
import type { Picture } from './providers/types.ts';

const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};
// The API's limit for one image
const IMAGE_MAX = 5 << 20;

// Absolute paths of known picture types under the limit; skipped: what was refused
export async function readImages(paths: unknown): Promise<{ pictures: Picture[]; skipped: string[] }> {
  const pictures: Picture[] = [];
  const skipped: string[] = [];
  for (const p of Array.isArray(paths) ? paths : []) {
    const type = typeof p === 'string' ? IMAGE_TYPES[p.split('.').pop()?.toLowerCase() ?? ''] : undefined;
    const ok = type && p.startsWith('/') && ((await stat(p).catch(() => null))?.size ?? IMAGE_MAX + 1) <= IMAGE_MAX;
    // a file it cannot read (no permission, gone meanwhile) is skipped like the rest
    const data = ok ? await readFile(p).catch(() => null) : null;
    if (!type || !data) {
      skipped.push(String(p));
      continue;
    }
    pictures.push({ mediaType: type, data: data.toString('base64') });
  }
  return { pictures, skipped };
}

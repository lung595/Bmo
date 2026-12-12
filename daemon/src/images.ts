// Pictures sent with a message (pasted or dropped in the chat), read into the content blocks claude takes.
import { readFile, stat } from 'node:fs/promises';

const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};
// The API's limit for one image
const IMAGE_MAX = 5 << 20;

export type ImageBlock = { type: 'image'; source: { type: 'base64'; media_type: string; data: string } };

// Absolute paths of known picture types under the limit; skipped: what was refused
export async function readImages(paths: unknown): Promise<{ blocks: ImageBlock[]; skipped: string[] }> {
  const blocks: ImageBlock[] = [];
  const skipped: string[] = [];
  for (const p of Array.isArray(paths) ? paths : []) {
    const type = typeof p === 'string' ? IMAGE_TYPES[p.split('.').pop()?.toLowerCase() ?? ''] : undefined;
    if (!type || !p.startsWith('/') || ((await stat(p).catch(() => null))?.size ?? IMAGE_MAX + 1) > IMAGE_MAX) {
      skipped.push(String(p));
      continue;
    }
    blocks.push({ type: 'image', source: { type: 'base64', media_type: type, data: (await readFile(p)).toString('base64') } });
  }
  return { blocks, skipped };
}

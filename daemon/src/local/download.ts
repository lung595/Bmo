// A file from the web, resumed where it stopped and checked against its published sha256 before it gets its name:
// until it matches, a download is untrusted and stays a .part. Used for llama.cpp's releases and for the models.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';

// bytes so far and the whole size (0 when the server does not say)
export type Progress = (done: number, total: number) => void;

export async function sha256(file: string): Promise<string> {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(file)) h.update(chunk);
  return h.digest('hex');
}

// sha256: the hex digest the publisher gives; without one the file is kept as it came
export async function download(
  url: string,
  file: string,
  o: { sha256?: string; progress?: Progress; signal?: AbortSignal } = {},
): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const part = `${file}.part`;
  let from = (await stat(part).catch(() => null))?.size ?? 0;
  const res = await fetch(url, { headers: from ? { range: `bytes=${from}-` } : {}, signal: o.signal });
  // 416: the part already holds the whole file
  if (res.status !== 416) {
    if (!res.ok || !res.body) throw new Error(`the server answered ${res.status}`);
    // a server that ignores the range sends everything again
    if (res.status !== 206) from = 0;
    const total = from + Number(res.headers.get('content-length') || 0);
    let done = from;
    const body = Readable.fromWeb(res.body as ReadableStream<Uint8Array>);
    body.on('data', (c: Buffer) => {
      done += c.length;
      o.progress?.(done, total);
    });
    await pipeline(body, createWriteStream(part, { flags: from ? 'a' : 'w' }));
  }
  if (o.sha256 && (await sha256(part)) !== o.sha256.toLowerCase()) {
    await rm(part, { force: true });
    throw new Error(`${url.split('/').pop()} does not match its published checksum`);
  }
  await rename(part, file);
}

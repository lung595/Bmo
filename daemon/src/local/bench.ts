// This PC's own speed for a model, measured once it is installed: llama.cpp's llama-bench reads a prompt as long as
// BMO's (6500 tokens) and writes 32 words, once, which gives the first word of his cold prompt and the words a second.
// A shorter prompt would be quicker but wrong: reading a 1024-token one, Gemma 4 12B on an Arc B390 looked 1.6 times
// faster than it reads BMO's (its attention's cost grows with the prompt). It takes 3 s on an RTX 5080, 18 s (Qwen 3.5
// 4B) to 46 s (Gemma 4 12B) on the Arc B390. Kept per model and engine build in bench.json; the page shows it in place of the
// estimate. Never while a reply streams (local.ts waits), and llama-server is stopped first: one model in memory.
import { execFile } from 'node:child_process';
import { readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Speed } from './picks.ts';

// BMO's prompt and tools, as the brain sends them to a local model
export const PROMPT_TOKENS = 6500;

export type Measured = Speed & { build: string; at: number };

// llama-bench's JSON: one row per test, n_prompt for the prompt's and n_gen for the words', avg_ts its tokens a second
export function parseBench(out: string): Speed | null {
  let rows: { n_prompt?: number; n_gen?: number; avg_ts?: number }[];
  try {
    rows = JSON.parse(out.slice(out.indexOf('['), out.lastIndexOf(']') + 1));
  } catch {
    return null;
  }
  const pp = rows.find((r) => (r.n_prompt ?? 0) > 0 && !r.n_gen)?.avg_ts ?? 0;
  const tg = rows.find((r) => (r.n_gen ?? 0) > 0 && !r.n_prompt)?.avg_ts ?? 0;
  if (!(pp > 0 && tg > 0)) return null;
  return { tps: Math.round(tg * 10) / 10, coldMs: Math.round((PROMPT_TOKENS / pp) * 1000) };
}

// the weights in a model's folder: its only GGUF that is not the projector, or the first of its shards
export async function weightsOf(folder: string): Promise<string | null> {
  const names = (await readdir(folder).catch(() => [] as string[]))
    .filter((n) => n.endsWith('.gguf') && !/mmproj/i.test(n))
    .sort();
  return names[0] ? join(folder, names[0]) : null;
}

export function bench(engineDir: string, weights: string, signal?: AbortSignal): Promise<Speed> {
  const args = ['-m', weights, '-p', String(PROMPT_TOKENS), '-n', '32', '-r', '1', '-o', 'json'];
  return new Promise((done, fail) =>
    execFile(
      join(engineDir, 'llama-bench'),
      args,
      { cwd: engineDir, timeout: 180000, maxBuffer: 4 * 2 ** 20, signal },
      (e, out) => {
        const s = e ? null : parseBench(String(out));
        if (s) done(s);
        else
          fail(
            new Error(e ? `llama-bench failed: ${e.message.split('\n')[0].slice(0, 160)}` : 'llama-bench said nothing'),
          );
      },
    ),
  );
}

export async function readMeasured(file: string): Promise<Record<string, Measured>> {
  return readFile(file, 'utf8').then(JSON.parse, () => ({}));
}

export async function saveMeasured(file: string, all: Record<string, Measured>): Promise<void> {
  await writeFile(`${file}.tmp`, JSON.stringify(all, null, 2));
  await rename(`${file}.tmp`, file);
}

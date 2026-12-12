// models.dev: what most models cost, their context window, whether they take tools and pictures. Fetched at
// most once a day and kept on disk, slimmed to the providers BMO speaks to; offline, the copy on disk serves,
// and with none, nothing is known (tokens are shown, not the cost).
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ProviderId } from '../../../shared/protocol.ts';
import { CACHE_DIR, MODELS_DEV_URL } from '../config.ts';

// $ per million tokens
export type Price = { in: number; out: number; cacheRead?: number; cacheWrite?: number };
export type Known = {
  name: string;
  tools: boolean | null;
  vision: boolean | null;
  window: number;
  price: Price | null;
};

const DAY = 24 * 3600 * 1000;
// models.dev's name for each provider BMO knows; the CLI runs Anthropic's models
const SOURCE: Partial<Record<ProviderId, string>> = {
  claude: 'anthropic',
  anthropic: 'anthropic',
  openai: 'openai',
  openrouter: 'openrouter',
};

type Slim = { at: number; providers: Record<string, Record<string, Known>> };

// biome-ignore lint/suspicious/noExplicitAny: models.dev's JSON, read field by field
function slim(raw: any): Slim['providers'] {
  const out: Slim['providers'] = {};
  for (const src of new Set(Object.values(SOURCE))) {
    const models = raw?.[src]?.models;
    if (!models || typeof models !== 'object') continue;
    out[src] = {};
    for (const [id, m] of Object.entries<Record<string, unknown>>(models)) {
      // biome-ignore lint/suspicious/noExplicitAny: same
      const c: any = m.cost;
      // biome-ignore lint/suspicious/noExplicitAny: same
      const input: any = (m.modalities as any)?.input;
      out[src][id] = {
        name: String(m.name ?? id),
        tools: typeof m.tool_call === 'boolean' ? m.tool_call : null,
        vision: Array.isArray(input)
          ? input.includes('image')
          : typeof m.attachment === 'boolean'
            ? m.attachment
            : null,
        // biome-ignore lint/suspicious/noExplicitAny: same
        window: Number((m.limit as any)?.context) || 0,
        price:
          c && typeof c.input === 'number' && typeof c.output === 'number'
            ? {
                in: c.input,
                out: c.output,
                ...(typeof c.cache_read === 'number' ? { cacheRead: c.cache_read } : {}),
                ...(typeof c.cache_write === 'number' ? { cacheWrite: c.cache_write } : {}),
              }
            : null,
      };
    }
  }
  return out;
}

export class ModelsDev {
  private data: Slim = { at: 0, providers: {} };
  private loading: Promise<void> | null = null;
  private readonly file: string;
  private readonly url: string;

  constructor(file = join(CACHE_DIR, 'models.dev.json'), url = MODELS_DEV_URL) {
    this.file = file;
    this.url = url;
  }

  // the copy on disk at once, then a fetch when it is a day old (wait: for that fetch too)
  load(wait = false): Promise<void> {
    this.loading ??= (async () => {
      try {
        this.data = JSON.parse(await readFile(this.file, 'utf8'));
      } catch {}
      const fresh = Date.now() - (this.data.at || 0) < DAY;
      const fetching = fresh ? Promise.resolve() : this.refresh();
      if (wait) await fetching;
    })();
    return this.loading;
  }

  async refresh(): Promise<void> {
    try {
      const r = await fetch(this.url, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) return;
      const providers = slim(await r.json());
      if (!Object.keys(providers).length) return;
      this.data = { at: Date.now(), providers };
      await mkdir(join(this.file, '..'), { recursive: true });
      await writeFile(`${this.file}.tmp`, JSON.stringify(this.data));
      await rename(`${this.file}.tmp`, this.file);
    } catch {
      // offline: the copy on disk stays
    }
  }

  find(p: ProviderId, model: string): Known | null {
    const src = SOURCE[p];
    if (!src) return null;
    const list = this.data.providers[src] ?? {};
    // the CLI takes ids like claude-opus-5-5; a dated id falls back to its family
    return list[model] ?? list[model.replace(/-\d{8}$/, '')] ?? null;
  }

  // every model of a provider models.dev knows
  all(p: ProviderId): [string, Known][] {
    const src = SOURCE[p];
    return src ? Object.entries(this.data.providers[src] ?? {}) : [];
  }
}

// What a reply cost, from the tokens: cached input at its own price when known
export function priceOf(price: Price, u: { in: number; out: number; cacheRead?: number; cacheWrite?: number }): number {
  const read = u.cacheRead ?? 0;
  const write = u.cacheWrite ?? 0;
  const plain = Math.max(0, u.in - read - write);
  return (
    (plain * price.in +
      read * (price.cacheRead ?? price.in) +
      write * (price.cacheWrite ?? price.in) +
      u.out * price.out) /
    1e6
  );
}

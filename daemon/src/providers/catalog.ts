// Every provider's models: asked to the provider (its /models), kept on disk a day, and completed with what
// models.dev knows (price, context, tools, pictures). For a local model nobody knows whether it takes tools:
// a tiny request with one tool tells, and the answer is kept.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ModelInfo, ProviderId } from '../../../shared/protocol.ts';
import { CACHE_DIR } from '../config.ts';
import { explain } from './errors.ts';
import type { Known, ModelsDev, Price } from './models-dev.ts';
import { PROVIDER_DEFS } from './registry.ts';

// What a provider's list says of a model; the rest comes from models.dev
export type Listed = {
  id: string;
  name?: string;
  window?: number;
  price?: Price | null;
  tools?: boolean;
  vision?: boolean;
};

// The subscription's models, as the CLI names them
export const CLAUDE_MODELS: { id: string; name: string; about: string }[] = [
  { id: 'claude-opus-5-5', name: 'Opus 5.5', about: 'strongest' },
  { id: 'claude-sonnet-5-5', name: 'Sonnet 5.5', about: 'balanced' },
  { id: 'claude-haiku-5-5', name: 'Haiku 5.5', about: 'fast, light' },
  { id: 'claude-fable-5-2', name: 'Fable 5.2', about: '' },
];

const DAY = 24 * 3600 * 1000;
const TIMEOUT = 15000;

// OpenAI lists every model it has: only the ones that chat
const openaiChats = (id: string) =>
  /^(gpt-|o\d|chatgpt-)/.test(id) && !/(audio|realtime|transcribe|tts|image|search|embedding|instruct)/.test(id);

async function getJson(url: string, headers: Record<string, string>): Promise<unknown> {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT) });
  if (!r.ok) {
    const body = await r.text().catch(() => '');
    throw Object.assign(new Error(`HTTP ${r.status}`), { statusCode: r.status, responseBody: body });
  }
  return r.json();
}

// biome-ignore lint/suspicious/noExplicitAny: the providers' JSON, read field by field
type Any = any;

export async function fetchModels(p: ProviderId, key: string, url: string): Promise<Listed[]> {
  const base = url.replace(/\/+$/, '');
  const bearer: Record<string, string> = key ? { authorization: `Bearer ${key}` } : {};
  if (p === 'claude') return CLAUDE_MODELS.map((m) => ({ id: m.id, name: m.name }));
  if (p === 'anthropic') {
    const out: Listed[] = [];
    let after = '';
    for (let page = 0; page < 20; page++) {
      const j: Any = await getJson(
        `${base}/models?limit=1000${after ? `&after_id=${encodeURIComponent(after)}` : ''}`,
        {
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
        },
      );
      for (const m of j?.data ?? []) out.push({ id: String(m.id), name: String(m.display_name ?? m.id), tools: true });
      if (!j?.has_more || !j.last_id) break;
      after = String(j.last_id);
    }
    return out;
  }
  const j: Any = await getJson(`${base}/models`, bearer);
  const data: Any[] = Array.isArray(j?.data) ? j.data : Array.isArray(j) ? j : [];
  if (p === 'openrouter')
    return data.map((m) => {
      const pin = Number(m.pricing?.prompt);
      const pout = Number(m.pricing?.completion);
      const params: unknown[] = m.supported_parameters ?? [];
      const input: unknown[] | undefined = m.architecture?.input_modalities;
      return {
        id: String(m.id),
        name: String(m.name ?? m.id),
        window: Number(m.context_length) || 0,
        price: Number.isFinite(pin) && Number.isFinite(pout) ? { in: pin * 1e6, out: pout * 1e6 } : null,
        tools: params.includes('tools'),
        ...(input ? { vision: input.includes('image') } : {}),
      };
    });
  const ids = data.map((m) => String(m.id ?? m.name ?? '')).filter(Boolean);
  return (p === 'openai' ? ids.filter(openaiChats) : ids).map((id) => ({ id }));
}

type Cached = { at: number; models: Listed[] };

export class Catalog {
  private readonly lists = new Map<ProviderId, Cached>();
  private probes: Record<string, boolean> | null = null;
  private readonly dir: string;
  private readonly dev: ModelsDev;

  constructor(dev: ModelsDev, dir = CACHE_DIR) {
    this.dev = dev;
    this.dir = dir;
  }

  // the list (fetched when older than a day, or refresh); on failure the copy on disk and why
  async list(
    p: ProviderId,
    key: string,
    url: string,
    refresh = false,
  ): Promise<{ models: ModelInfo[]; error?: string }> {
    const cached = await this.cached(p);
    let error: string | undefined;
    if (refresh || !cached || Date.now() - cached.at > DAY) {
      try {
        if (PROVIDER_DEFS[p].needsKey && !key) throw Object.assign(new Error('no key'), { statusCode: 401 });
        if (p !== 'claude' && !url) throw new Error('no URL');
        const models = await fetchModels(p, key, url);
        await this.keep(p, { at: Date.now(), models });
      } catch (e) {
        error =
          p !== 'claude' && !url
            ? 'Set the server URL first.'
            : PROVIDER_DEFS[p].needsKey && !key
              ? `Add your ${PROVIDER_DEFS[p].name} key first.`
              : explain(e, PROVIDER_DEFS[p], { url, model: '', key }).message;
      }
    }
    const listed = this.lists.get(p)?.models ?? [];
    // models.dev's Anthropic models for the subscription's browser, after the CLI's own names
    const extra =
      p === 'claude'
        ? this.dev
            .all('anthropic')
            .filter(([id]) => !listed.some((m) => m.id === id))
            .map(([id]) => ({ id }))
        : [];
    return { models: [...listed, ...extra].map((m) => this.describe(p, m.id, m)), ...(error ? { error } : {}) };
  }

  // a model as the menu shows it, from what is cached (nothing is fetched)
  info(p: ProviderId, model: string): ModelInfo {
    return this.describe(
      p,
      model,
      this.lists.get(p)?.models.find((m) => m.id === model),
    );
  }

  // load the lists on disk, so info() knows them
  async warm(providers: ProviderId[]): Promise<void> {
    await Promise.all(providers.map((p) => this.cached(p)));
    await this.loadProbes();
  }

  probed(p: ProviderId, model: string): boolean | null {
    return this.probes?.[`${p}/${model}`] ?? null;
  }

  // A local server is asked once with one tool: one that refuses tools answers 4xx ("does not support tools").
  // null: it did not answer at all, nothing is kept
  async probe(p: ProviderId, model: string, key: string, url: string): Promise<boolean | null> {
    await this.loadProbes();
    const known = this.probed(p, model);
    if (known !== null) return known;
    let ok: boolean;
    try {
      const r = await fetch(`${url.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: 'Call the ping tool.' }],
          tools: [
            {
              type: 'function',
              function: { name: 'ping', description: 'Answers pong.', parameters: { type: 'object', properties: {} } },
            },
          ],
          max_tokens: 16,
          stream: false,
        }),
        signal: AbortSignal.timeout(60000),
      });
      const said = await r.text().catch(() => '');
      // only a refusal of the tools is kept: a 429, a 5xx or a model still loading says nothing about them
      if (!r.ok && !([400, 422].includes(r.status) && /tool/i.test(said))) return null;
      ok = r.ok;
    } catch {
      return null;
    }
    this.probes = { ...this.probes, [`${p}/${model}`]: ok };
    await this.write('probes.json', this.probes);
    return ok;
  }

  private describe(p: ProviderId, id: string, l?: Listed): ModelInfo {
    const k: Known | null = this.dev.find(p, id);
    const claude = CLAUDE_MODELS.find((m) => m.id === id);
    const local = PROVIDER_DEFS[p].kind === 'local';
    const price = local ? { in: 0, out: 0 } : (l?.price ?? k?.price ?? null);
    return {
      provider: p,
      id,
      name: (p === 'claude' && claude?.name) || l?.name || k?.name || id,
      about: (p === 'claude' && claude?.about) || '',
      tools:
        p === 'claude' || p === 'anthropic'
          ? true
          : (l?.tools ?? k?.tools ?? (local ? this.probed(p, id) : p === 'openai' ? true : null)),
      vision: p === 'claude' ? true : (l?.vision ?? k?.vision ?? null),
      window: l?.window || k?.window || 0,
      price: price ? { in: price.in, out: price.out } : null,
    };
  }

  // the full price (cache reads and writes) for the cost of a reply
  price(p: ProviderId, model: string): Price | null {
    if (PROVIDER_DEFS[p].kind === 'local') return { in: 0, out: 0 };
    return this.lists.get(p)?.models.find((m) => m.id === model)?.price ?? this.dev.find(p, model)?.price ?? null;
  }

  private async cached(p: ProviderId): Promise<Cached | null> {
    const mem = this.lists.get(p);
    if (mem) return mem;
    try {
      const c: Cached = JSON.parse(await readFile(join(this.dir, 'models', `${p}.json`), 'utf8'));
      if (Array.isArray(c.models)) {
        this.lists.set(p, c);
        return c;
      }
    } catch {}
    return null;
  }

  private async keep(p: ProviderId, c: Cached): Promise<void> {
    this.lists.set(p, c);
    await this.write(join('models', `${p}.json`), c);
  }

  private async loadProbes(): Promise<void> {
    if (this.probes) return;
    try {
      this.probes = JSON.parse(await readFile(join(this.dir, 'probes.json'), 'utf8'));
    } catch {
      this.probes = {};
    }
  }

  private async write(name: string, data: unknown): Promise<void> {
    const file = join(this.dir, name);
    await mkdir(join(file, '..'), { recursive: true });
    await writeFile(`${file}.tmp`, JSON.stringify(data));
    await rename(`${file}.tmp`, file);
  }
}

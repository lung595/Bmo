// The brains and everything around them, in one place for the conversation and the settings: which brain is in
// use, a brain per provider (made when first needed, resumed from the history), their keys and URLs, their
// models (lists, prices, tools, pictures), the pins and the failover chain.
import { spawn } from 'node:child_process';
import {
  type Failover,
  type ModelInfo,
  type ModelRef,
  PROVIDERS,
  type ProviderId,
  type ProviderInfo,
  type ToolsOverride,
} from '../../../shared/protocol.ts';
import { Keys, maskKey } from '../keys.ts';
import { LocalAI } from '../local/local.ts';
import { AiSdkBrain } from './ai-sdk.ts';
import { Catalog } from './catalog.ts';
import { ClaudeCliBrain, type ClaudeSaved } from './claude-cli.ts';
import { ModelsDev, type Price } from './models-dev.ts';
import { PcTools } from './pc-tools.ts';
import { PROVIDER_DEFS } from './registry.ts';
import { type BrainSettings, isModelId, isRef, loadSettings, saveSettings } from './settings.ts';
import type { Brain, Turn } from './types.ts';

const refKey = (p: ProviderId, model: string) => `${p}/${model}`;

export class Brains {
  settings: BrainSettings;
  // the built-in local AI (llama.cpp), the `llama` provider
  readonly local: LocalAI;
  private readonly brains = new Map<ProviderId, Brain>();
  private saved: Record<string, unknown>;
  private readonly keys: Keys;
  private readonly dev: ModelsDev;
  private readonly catalog: Catalog;
  private readonly pc: PcTools;
  private readonly file: string | undefined;
  private saving = Promise.resolve();

  private constructor(
    settings: BrainSettings,
    saved: Record<string, unknown>,
    o: { keys: Keys; dev: ModelsDev; catalog: Catalog; pc: PcTools; file?: string },
  ) {
    this.settings = settings;
    this.saved = saved;
    this.keys = o.keys;
    this.dev = o.dev;
    this.catalog = o.catalog;
    this.pc = o.pc;
    this.file = o.file;
    this.local = new LocalAI({
      memory: () => ({ ...this.settings.local }),
      setMemory: (m) => {
        this.settings.local = m;
        this.save();
      },
      // the main model, and the routing one when the automatic model is on (Conversation.small)
      inUse: () => {
        if (this.settings.provider !== 'llama') return [];
        const r = this.settings.speed.routing;
        return r.on && r.local?.provider === 'llama' && r.local.model !== this.settings.model
          ? [this.settings.model, r.local.model]
          : [this.settings.model];
      },
    });
  }

  // saved: what each brain kept in the history (the CLI's session and turns for an old file)
  static async open(saved: Record<string, unknown> = {}, o: { file?: string } = {}): Promise<Brains> {
    const dev = new ModelsDev();
    const catalog = new Catalog(dev);
    const b = new Brains(await loadSettings(o.file), saved, {
      keys: new Keys(),
      dev,
      catalog,
      pc: new PcTools(),
      file: o.file,
    });
    await dev.load();
    await catalog.warm([...PROVIDERS]);
    await b.local.load();
    b.local.warm();
    return b;
  }

  current(): ModelRef {
    return { provider: this.settings.provider, model: this.settings.model };
  }

  url(p: ProviderId): string {
    return this.settings.urls[p] ?? PROVIDER_DEFS[p].defaultUrl;
  }

  // it has what it needs to try: a key when one is required, a URL
  ready(p: ProviderId): boolean {
    const def = PROVIDER_DEFS[p];
    if (def.kind === 'cli') return true;
    if (def.managed) return this.local.ready();
    return (!def.needsKey || !!this.settings.masks[p]) && !!this.url(p);
  }

  brain(p: ProviderId): Brain {
    let b = this.brains.get(p);
    if (!b) {
      const saved = this.saved[p] as Record<string, unknown> | undefined;
      b =
        p === 'claude'
          ? new ClaudeCliBrain((saved ?? null) as Partial<ClaudeSaved> | null)
          : new AiSdkBrain(
              PROVIDER_DEFS[p],
              {
                endpoint: async () =>
                  PROVIDER_DEFS[p].managed
                    ? { key: '', url: await this.local.url() }
                    : { key: await this.keys.get(p), url: this.url(p) },
                tools: () => this.pc.tools(),
              },
              saved,
            );
      this.brains.set(p, b);
    }
    return b;
  }

  // what to save for each brain: the live ones, and the saved ones not woken up yet
  snapshot(): Record<string, unknown> {
    const out = { ...this.saved };
    for (const [p, b] of this.brains) out[p] = b.snapshot();
    return out;
  }

  // a bmo-pc tool called by the daemon itself (quick.ts): the same server and gate the AI SDK brains use
  call(name: string, args: Record<string, unknown>): Promise<{ ok: boolean; text: string }> {
    return this.pc.call(name, args);
  }

  // every brain forgets at once; resolves once none writes any more to what the old conversation kept
  async reset(): Promise<void> {
    this.saved = {};
    await Promise.all([...this.brains.values()].map((b) => b.reset()));
  }

  // the Island opened: bmo-pc (quick commands, the AI SDK brains) and the brain of the next turn start now
  warm(p: ProviderId, turn: Pick<Turn, 'model' | 'instructions' | 'fast'>): void {
    // the claude brain runs its own bmo-pc: the daemon's serves only the quick commands then
    if (this.settings.speed.quick || PROVIDER_DEFS[p].kind !== 'cli') this.pc.tools().catch(() => {});
    this.brain(p).warm?.(turn);
  }

  // the Island closed: what warm started stops; the next message starts it again
  cool(): void {
    for (const b of this.brains.values()) b.cool?.();
    this.pc.close();
  }

  close(): void {
    for (const b of this.brains.values()) b.close();
    this.pc.close();
    this.local.close();
  }

  // ── What the chat and the settings see ──

  providers(): ProviderInfo[] {
    return PROVIDERS.map((id) => {
      const d = PROVIDER_DEFS[id];
      return {
        id,
        name: d.name,
        kind: d.kind,
        needsKey: d.needsKey,
        key: this.settings.masks[id] ?? '',
        url: d.kind === 'cli' ? '' : this.url(id),
        defaultUrl: d.defaultUrl,
        ready: this.ready(id),
        managed: !!d.managed,
      };
    });
  }

  info(p: ProviderId, model: string): ModelInfo {
    const m = PROVIDER_DEFS[p].managed ? this.local.info(model) : this.catalog.info(p, model);
    const o = this.settings.overrides[refKey(p, model)];
    return o ? { ...m, tools: o === 'on' } : m;
  }

  // the chat's menu: the pinned models and the one in use, grouped by provider
  menu(): ModelInfo[] {
    const refs = [...this.settings.pins];
    const cur = this.current();
    if (!refs.some((r) => r.provider === cur.provider && r.model === cur.model)) refs.push(cur);
    return refs
      .map((r, i) => ({ r, i }))
      .sort((a, b) => PROVIDERS.indexOf(a.r.provider) - PROVIDERS.indexOf(b.r.provider) || a.i - b.i)
      .map(({ r }) => this.info(r.provider, r.model));
  }

  overrides(): Record<string, ToolsOverride> {
    return { ...this.settings.overrides };
  }

  // whether this model gets the PC tools: forced, known, or a local model asked once
  async tools(p: ProviderId, model: string): Promise<boolean> {
    const known = this.info(p, model).tools;
    if (known !== null) return known;
    if (PROVIDER_DEFS[p].kind !== 'local') return true;
    return (await this.catalog.probe(p, model, await this.keys.get(p), this.url(p))) ?? false;
  }

  vision(p: ProviderId, model: string): boolean | null {
    return this.info(p, model).vision;
  }

  price(p: ProviderId, model: string): Price | null {
    return this.catalog.price(p, model);
  }

  window(p: ProviderId, model: string): number {
    return this.info(p, model).window;
  }

  // ── Changes from the settings and the menu ──

  select(p: ProviderId, model: string): boolean {
    if (!isModelId(model)) return false;
    this.settings.provider = p;
    this.settings.model = model;
    this.save();
    // a local model picked while the chat is open loads at once
    this.local.warm();
    return true;
  }

  // false: no key (the error says nothing of what was typed)
  async setKey(p: ProviderId, raw: string): Promise<boolean> {
    if (PROVIDER_DEFS[p].kind === 'cli' || PROVIDER_DEFS[p].managed || !(await this.keys.set(p, raw))) return false;
    this.settings.masks[p] = maskKey(await this.keys.get(p));
    this.save();
    return true;
  }

  async clearKey(p: ProviderId): Promise<void> {
    await this.keys.clear(p);
    delete this.settings.masks[p];
    this.save();
  }

  // an http(s) URL, without its trailing slash; '' brings the default back
  setUrl(p: ProviderId, raw: string): boolean {
    if (PROVIDER_DEFS[p].kind === 'cli' || PROVIDER_DEFS[p].managed) return false;
    const url = raw.trim().replace(/\/+$/, '');
    if (!url) delete this.settings.urls[p];
    else {
      try {
        const u = new URL(url);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
      } catch {
        return false;
      }
      this.settings.urls[p] = url;
    }
    this.save();
    return true;
  }

  pin(p: ProviderId, model: string, on: boolean): void {
    if (!isModelId(model)) return;
    const pins = this.settings.pins.filter((r) => !(r.provider === p && r.model === model));
    if (on) pins.push({ provider: p, model });
    this.settings.pins = pins;
    this.save();
  }

  override(p: ProviderId, model: string, value: unknown): void {
    if (!isModelId(model)) return;
    if (value === 'on' || value === 'off') this.settings.overrides[refKey(p, model)] = value;
    else delete this.settings.overrides[refKey(p, model)];
    this.save();
  }

  speed(o: { quick?: unknown; profile?: unknown; warm?: unknown; routing?: unknown }): void {
    const s = this.settings.speed;
    if (typeof o.quick === 'boolean') s.quick = o.quick;
    if (typeof o.profile === 'boolean') s.profile = o.profile;
    if (typeof o.warm === 'boolean') s.warm = o.warm;
    const r = (o.routing ?? {}) as { on?: unknown; small?: unknown; local?: unknown };
    if (typeof r.on === 'boolean') s.routing.on = r.on;
    if (isRef(r.small)) s.routing.small = r.small;
    if (r.local === null || isRef(r.local)) s.routing.local = r.local;
    this.save();
  }

  failover(o: { on?: unknown; chain?: unknown }): void {
    const f: Failover = this.settings.failover;
    if (typeof o.on === 'boolean') f.on = o.on;
    if (Array.isArray(o.chain)) f.chain = o.chain.filter(isRef).slice(0, 8);
    this.save();
  }

  async models(p: ProviderId, refresh = false): Promise<{ models: ModelInfo[]; error?: string }> {
    const r = PROVIDER_DEFS[p].managed
      ? { models: this.local.models() }
      : await this.catalog.list(p, await this.keys.get(p), this.url(p), refresh);
    const o = this.settings.overrides;
    return {
      ...r,
      models: r.models.map((m) => (o[refKey(p, m.id)] ? { ...m, tools: o[refKey(p, m.id)] === 'on' } : m)),
    };
  }

  // the key and the URL work: the list of models answers
  async test(p: ProviderId): Promise<{ ok: boolean; message: string }> {
    const d = PROVIDER_DEFS[p];
    if (d.kind === 'cli') return claudeVersion();
    if (d.managed) return this.local.test();
    const r = await this.catalog.list(p, await this.keys.get(p), this.url(p), true);
    if (r.error) return { ok: false, message: r.error };
    const n = r.models.length;
    return {
      ok: true,
      message: `${d.name} answers${d.kind === 'local' ? ` at ${this.url(p)}` : ''}: ${n} model${n === 1 ? '' : 's'}.`,
    };
  }

  // one write at a time, each with the latest settings
  private save(): void {
    this.saving = this.saving
      .then(() => saveSettings(this.settings, this.file))
      .catch((e) => console.error(`bmo: settings not saved: ${e.code}`));
  }
}

function claudeVersion(): Promise<{ ok: boolean; message: string }> {
  return new Promise((done) => {
    const p = spawn('claude', ['--version'], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.on('data', (d) => {
      out += d;
    });
    p.on('error', () => done({ ok: false, message: 'The claude command is not installed or not on PATH.' }));
    p.on('close', (code) =>
      done(
        code === 0
          ? { ok: true, message: `The claude command answers (${out.trim().split('\n')[0]}).` }
          : { ok: false, message: `The claude command failed (${code}).` },
      ),
    );
  });
}

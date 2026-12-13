// The brains' settings, kept by the daemon so they hold without the chat (the `heybmo` command, a restart):
// the brain in use, the servers' URLs, the pinned models, the tools forced on or off, the failover chain.
// Never a key: those live in the keyring (keys.ts).
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Failover, LocalKeep, ModelRef, ProviderId, Speed, ToolsOverride } from '../../../shared/protocol.ts';
import { CONFIG_DIR } from '../config.ts';
import { CLAUDE_MODELS } from './catalog.ts';
import { isProvider } from './registry.ts';

export type BrainSettings = {
  provider: ProviderId;
  model: string;
  urls: Partial<Record<ProviderId, string>>;
  pins: ModelRef[];
  // "provider/model" → on or off (auto is not kept)
  overrides: Record<string, ToolsOverride>;
  failover: Failover;
  speed: Speed;
  // what the settings show of each key ("•••• 1a2b"), so the keyring is only opened when a key is used
  masks: Partial<Record<ProviderId, string>>;
  // Settings › Local AI › Memory
  local: { keep: LocalKeep; idleMin: number };
};

export const SETTINGS_FILE = join(CONFIG_DIR, 'providers.json');

export const defaults = (): BrainSettings => ({
  provider: 'claude',
  // Sonnet for what the router leaves to the big model; plain requests go to Haiku (speed.routing)
  model: process.env.BMO_MODEL || 'claude-sonnet-5-5',
  urls: {},
  pins: CLAUDE_MODELS.map((m) => ({ provider: 'claude', model: m.id })),
  overrides: {},
  failover: { on: false, chain: [] },
  // on by default: the user asked for quick commands and routing; the small model is the subscription's lightest
  speed: {
    quick: true,
    profile: true,
    warm: true,
    // a local brain answers everything itself unless the user picks its small one: nothing leaves the PC
    routing: { on: true, small: { provider: 'claude', model: 'claude-haiku-5-5' }, local: null },
  },
  masks: {},
  local: { keep: 'island', idleMin: 5 },
});

// A model id as a provider may name it: no control characters, a sane length
export const isModelId = (m: unknown): m is string => typeof m === 'string' && /^\S{1,200}$/.test(m);

export const isRef = (r: unknown): r is ModelRef =>
  !!r && typeof r === 'object' && isProvider((r as ModelRef).provider) && isModelId((r as ModelRef).model);

// What the file holds, each field checked; a broken file gives the defaults
export async function loadSettings(file = SETTINGS_FILE): Promise<BrainSettings> {
  const d = defaults();
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return d;
  }
  const urls: BrainSettings['urls'] = {};
  for (const [p, u] of Object.entries((j.urls as object) ?? {}))
    if (isProvider(p) && typeof u === 'string') urls[p] = u;
  const overrides: BrainSettings['overrides'] = {};
  for (const [k, v] of Object.entries((j.overrides as object) ?? {})) if (v === 'on' || v === 'off') overrides[k] = v;
  const masks: BrainSettings['masks'] = {};
  for (const [p, m] of Object.entries((j.masks as object) ?? {}))
    if (isProvider(p) && typeof m === 'string' && /^•••• [\x21-\x7e]{0,4}$/.test(m)) masks[p] = m;
  const f = (j.failover ?? {}) as Partial<Failover>;
  const s = (j.speed ?? {}) as Partial<Speed>;
  const l = (j.local ?? {}) as Partial<BrainSettings['local']>;
  const idle = Number(l.idleMin);
  return {
    provider: isProvider(j.provider) ? j.provider : d.provider,
    model: isModelId(j.model) ? j.model : d.model,
    urls,
    pins: Array.isArray(j.pins) ? j.pins.filter(isRef) : d.pins,
    overrides,
    failover: { on: f.on === true, chain: Array.isArray(f.chain) ? f.chain.filter(isRef).slice(0, 8) : [] },
    speed: {
      quick: typeof s.quick === 'boolean' ? s.quick : d.speed.quick,
      profile: typeof s.profile === 'boolean' ? s.profile : d.speed.profile,
      warm: typeof s.warm === 'boolean' ? s.warm : d.speed.warm,
      routing: {
        on: typeof s.routing?.on === 'boolean' ? s.routing.on : d.speed.routing.on,
        small: isRef(s.routing?.small) ? s.routing.small : d.speed.routing.small,
        local: isRef(s.routing?.local) ? s.routing.local : null,
      },
    },
    masks,
    local: {
      keep: l.keep === 'always' || l.keep === 'onUse' ? l.keep : 'island',
      idleMin: Number.isInteger(idle) && idle >= 1 && idle <= 120 ? idle : d.local.idleMin,
    },
  };
}

export async function saveSettings(s: BrainSettings, file = SETTINGS_FILE): Promise<void> {
  await mkdir(join(file, '..'), { recursive: true, mode: 0o700 });
  await writeFile(`${file}.tmp`, JSON.stringify(s, null, 2), { mode: 0o600 });
  await rename(`${file}.tmp`, file);
}

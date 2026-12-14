// The catalogue of suggested models (data/local-models.json): the copy in heyBMO's repo on GitHub, fetched once a day
// and kept with its date, else the one this plugin shipped with (offline, or not pushed yet). Whatever comes from the
// network is a trust boundary: it is read strictly (its shape, its sizes, plain words, Hugging Face GGUF refs, a pinned
// sha256 per model), and the whole file is dropped for the shipped one at the first thing out of place.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parseRef } from './models.ts';
import type { Entry } from './picks.ts';

export const BUNDLED = join(import.meta.dirname, '../../../data/local-models.json');
const url = () =>
  process.env.BMO_CATALOGUE_URL || 'https://raw.githubusercontent.com/lung595/heyBMO/main/data/local-models.json';
const DAY = 24 * 3600 * 1000;
const MAX_BYTES = 256 * 1024;

export type Catalogue = { entries: Entry[]; date: string; source: 'online' | 'bundled'; checked: number };

const ID = /^(?!\.{1,2}$)[\w.-]{1,160}$/;
const KEYS = new Set([
  ...['id', 'ref', 'sha256', 'name', 'about', 'bytes', 'kvMiB', 'cpuMiB'],
  ...['vision', 'tools', 'french', 'coldMs', 'tps', 'license', 'router'],
]);

function words(v: unknown, max: number, what: string): string {
  // plain words: no markup a label could render, no control characters
  if (typeof v !== 'string' || !v.trim() || v.length > max || /[<>&\p{Cc}]/u.test(v))
    throw new Error(`${what} is not plain text of ${max} characters at most`);
  return v;
}
function num(v: unknown, min: number, max: number, what: string, int = false): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (int && !Number.isInteger(v)))
    throw new Error(`${what} is out of range`);
  return v;
}

// The catalogue's models, or an error naming the first thing wrong
export function parseCatalogue(json: unknown): { entries: Entry[]; date: string } {
  const c = json as { version?: unknown; date?: unknown; models?: unknown };
  if (!c || typeof c !== 'object' || c.version !== 1) throw new Error('not a version 1 catalogue');
  if (typeof c.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(c.date)) throw new Error('no date');
  if (!Array.isArray(c.models) || !c.models.length || c.models.length > 40) throw new Error('1 to 40 models');
  const seen = new Set<string>();
  const entries = c.models.map((m: Record<string, unknown>, i: number): Entry => {
    const at = `model ${i + 1}`;
    if (!m || typeof m !== 'object' || Array.isArray(m)) throw new Error(`${at} is not an object`);
    for (const k of Object.keys(m)) if (!KEYS.has(k)) throw new Error(`${at} has an unknown field ${k.slice(0, 20)}`);
    if (typeof m.id !== 'string' || !ID.test(m.id) || seen.has(m.id)) throw new Error(`${at} has a bad or repeated id`);
    seen.add(m.id);
    // a repo (with its quant) on Hugging Face, never a URL: a GGUF repo, which models.ts fetches and checks
    const ref = typeof m.ref === 'string' ? parseRef(m.ref) : null;
    if (!ref || ref.file || !/gguf/i.test(ref.repo) || /^https?:/.test(String(m.ref)))
      throw new Error(`${at} has no Hugging Face GGUF ref`);
    if (typeof m.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(m.sha256)) throw new Error(`${at} has no sha256`);
    if (typeof m.vision !== 'boolean' || (m.router !== undefined && typeof m.router !== 'boolean'))
      throw new Error(`${at} has a bad flag`);
    const bytes = num(m.bytes, 1e7, 6e10, `${at}'s size`, true);
    return {
      id: m.id,
      ref: String(m.ref),
      sha256: m.sha256,
      name: words(m.name, 48, `${at}'s name`),
      about: words(m.about, 160, `${at}'s about`),
      bytes,
      kvMiB: num(m.kvMiB, 0, 65536, `${at}'s kvMiB`, true),
      cpuMiB: num(m.cpuMiB, 0, bytes / 2 ** 20, `${at}'s cpuMiB`, true),
      vision: m.vision,
      tools: num(m.tools, 0, 16, `${at}'s tools`, true),
      french: num(m.french, 1, 5, `${at}'s French`, true),
      coldMs: num(m.coldMs, 1, 600000, `${at}'s coldMs`),
      tps: num(m.tps, 0.1, 5000, `${at}'s tps`),
      license: words(m.license, 40, `${at}'s licence`),
      ...(m.router ? { router: true } : {}),
    };
  });
  return { entries, date: c.date };
}

// The shipped copy, the cached one and, once a day, GitHub's: the newest valid one by its date (a plugin update may
// ship a newer list than the cache). file: where the fetched copy is kept, with when it was checked.
export class Catalogues {
  private now: Catalogue | null = null;
  private shipped = '';
  private fetching: Promise<void> | null = null;
  private readonly file: string;
  constructor(file: string) {
    this.file = file;
  }

  async get(): Promise<Catalogue> {
    if (!this.now) {
      const shipped = parseCatalogue(JSON.parse(await readFile(BUNDLED, 'utf8')));
      this.shipped = shipped.date;
      this.now = { ...shipped, source: 'bundled', checked: 0 };
      const kept = await readFile(this.file, 'utf8').then(JSON.parse, () => null);
      try {
        const c = parseCatalogue(kept?.body);
        const checked = Number(kept.checked) || 0;
        this.now = c.date >= shipped.date ? { ...c, source: 'online', checked } : { ...this.now, checked };
      } catch {}
    }
    return this.now;
  }

  // GitHub's copy, at most once a day (now: the user asked); failures keep what there is
  refresh(now = false): Promise<void> {
    this.fetching ??= this.fetch(now).finally(() => {
      this.fetching = null;
    });
    return this.fetching;
  }

  private async fetch(now: boolean): Promise<void> {
    const have = await this.get();
    if (!now && Date.now() - have.checked < DAY) return;
    try {
      const r = await fetch(url(), { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'heyBMO' } });
      if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
      const text = await r.text();
      if (text.length > MAX_BYTES) throw new Error('too big');
      const body = JSON.parse(text);
      const c = parseCatalogue(body);
      const checked = Date.now();
      await mkdir(dirname(this.file), { recursive: true });
      await writeFile(`${this.file}.tmp`, JSON.stringify({ checked, body }));
      await rename(`${this.file}.tmp`, this.file);
      this.now = c.date >= this.shipped ? { ...c, source: 'online', checked } : { ...have, checked };
    } catch (e) {
      console.error(`bmo: the models' catalogue was not updated: ${(e as Error).message}`);
      // not again before a day: offline, the shipped or cached copy does
      this.now = { ...have, checked: Date.now() };
    }
  }
}

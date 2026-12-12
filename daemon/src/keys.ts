// API keys: in the system keyring through libsecret's `secret-tool` (service=heybmo provider=<id>), or, when no
// secret service answers, in a file only the user can read. A key leaves this module only for the provider
// that needs it: never in a log, a message, the history or an error; the settings get a mask.
import { spawn } from 'node:child_process';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CONFIG_DIR } from './config.ts';

export const KEYS_FILE = join(CONFIG_DIR, 'keys.json');

type Run = { code: number; out: string; err: string; missing: boolean };

function secretTool(args: string[], input?: string): Promise<Run> {
  return new Promise((done) => {
    const p = spawn('secret-tool', args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => {
      out += d;
    });
    p.stderr.on('data', (d) => {
      err += d;
    });
    p.on('error', (e: NodeJS.ErrnoException) => done({ code: -1, out: '', err: e.code ?? '', missing: true }));
    p.on('close', (code) => done({ code: code ?? -1, out, err, missing: false }));
    p.stdin.on('error', () => {});
    p.stdin.end(input ?? '');
  });
}

// What is kept: no whitespace (a key pasted with a line break or spaces), printable ASCII, a sane length
export function cleanKey(raw: string): string | null {
  const key = raw.replace(/\s+/g, '');
  return /^[\x21-\x7e]{8,512}$/.test(key) ? key : null;
}

// What the settings show of a key
export const maskKey = (key: string): string => (key ? `•••• ${key.slice(-4)}` : '');

export class Keys {
  private readonly cache = new Map<string, string>();
  // the keyring answers (null: not tried yet)
  private keyring: boolean | null = null;
  private readonly file: string;

  constructor(file = KEYS_FILE) {
    this.file = file;
  }

  // the provider's key, '' without one
  async get(provider: string): Promise<string> {
    const cached = this.cache.get(provider);
    if (cached !== undefined) return cached;
    let key = '';
    if (await this.hasKeyring()) {
      const r = await secretTool(['lookup', ...this.attrs(provider)]);
      if (r.code === 0) key = r.out.trim();
    }
    key ||= (await this.readFile())[provider] ?? '';
    this.cache.set(provider, key);
    return key;
  }

  // false: that is no key (empty, or not one)
  async set(provider: string, raw: string): Promise<boolean> {
    const key = cleanKey(raw);
    if (!key) return false;
    let stored = false;
    if (await this.hasKeyring()) {
      const label = `heyBMO ${provider} API key`;
      stored = (await secretTool(['store', '--label', label, ...this.attrs(provider)], key)).code === 0;
    }
    const keys = await this.readFile();
    if (stored) delete keys[provider];
    else keys[provider] = key;
    await this.writeFile(keys);
    this.cache.set(provider, key);
    return true;
  }

  async clear(provider: string): Promise<void> {
    if (await this.hasKeyring()) await secretTool(['clear', ...this.attrs(provider)]);
    const keys = await this.readFile();
    if (provider in keys) {
      delete keys[provider];
      await this.writeFile(keys);
    }
    this.cache.set(provider, '');
  }

  // where keys go: 'keyring' or the file
  async where(): Promise<'keyring' | 'file'> {
    return (await this.hasKeyring()) ? 'keyring' : 'file';
  }

  private attrs(provider: string): string[] {
    return ['service', 'heybmo', 'provider', provider];
  }

  // A lookup that finds nothing exits 1 quietly; no secret-tool, or no secret service (no D-Bus, no keyring
  // daemon), says so on stderr
  private async hasKeyring(): Promise<boolean> {
    if (this.keyring === null) {
      const r = await secretTool(['lookup', ...this.attrs('-probe-')]);
      this.keyring = !r.missing && !r.err.trim();
    }
    return this.keyring;
  }

  private async readFile(): Promise<Record<string, string>> {
    try {
      const j = JSON.parse(await readFile(this.file, 'utf8'));
      return j && typeof j === 'object' ? j : {};
    } catch {
      return {};
    }
  }

  // 0600 in a 0700 folder, written whole then renamed
  private async writeFile(keys: Record<string, string>): Promise<void> {
    const dir = join(this.file, '..');
    await mkdir(dir, { recursive: true, mode: 0o700 });
    if (!Object.keys(keys).length) {
      await rm(this.file, { force: true });
      return;
    }
    const tmp = `${this.file}.tmp`;
    await rm(tmp, { force: true });
    await writeFile(tmp, JSON.stringify(keys), { mode: 0o600 });
    await rename(tmp, this.file);
  }
}

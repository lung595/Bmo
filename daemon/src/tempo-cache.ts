// Each song's tempo, kept on disk so BMO hears a song once ever: its key (artist and title, or the player's
// track), bpm, the first beat in track time, energy. A JSON file, 0600, the most recent MAX songs; written whole
// to a temp file and renamed, so a crash never leaves half of it.
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export type TrackTempo = { bpm: number; offset: number; energy: number; at: number };

export const MAX_SONGS = 2000;

const valid = (t: Partial<TrackTempo> | null | undefined): t is TrackTempo =>
  !!t &&
  typeof t.bpm === 'number' &&
  t.bpm >= 40 &&
  t.bpm <= 250 &&
  typeof t.offset === 'number' &&
  t.offset >= 0 &&
  t.offset < 60 &&
  Number.isFinite(t.energy);

export class TempoCache {
  private songs = new Map<string, TrackTempo>();
  private loaded: Promise<void> | null = null;
  private saving: Promise<void> = Promise.resolve();
  private file: string;
  private max: number;

  constructor(file: string, max = MAX_SONGS) {
    this.file = file;
    this.max = max;
  }

  private load(): Promise<void> {
    this.loaded ??= readFile(this.file, 'utf8')
      .then((text) => {
        const data = JSON.parse(text);
        for (const [k, v] of Object.entries(data?.songs ?? {}))
          if (valid(v as Partial<TrackTempo>)) this.songs.set(k, v as TrackTempo);
      })
      .catch(() => {});
    return this.loaded;
  }

  async get(key: string): Promise<TrackTempo | null> {
    await this.load();
    return this.songs.get(key) ?? null;
  }

  async put(key: string, t: Omit<TrackTempo, 'at'>): Promise<void> {
    await this.load();
    const entry = { bpm: t.bpm, offset: t.offset, energy: Math.round(t.energy * 1000) / 1000, at: Date.now() };
    if (!valid(entry) || !key) return;
    this.songs.delete(key);
    this.songs.set(key, entry);
    // the oldest songs go first (a Map keeps the order songs were put in)
    while (this.songs.size > this.max) this.songs.delete(this.songs.keys().next().value as string);
    this.saving = this.saving.then(() => this.save()).catch((e) => console.error('bmo: tempo cache:', e?.message));
    return this.saving;
  }

  get size(): number {
    return this.songs.size;
  }

  private async save(): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    await writeFile(tmp, JSON.stringify({ version: 1, songs: Object.fromEntries(this.songs) }), { mode: 0o600 });
    await chmod(tmp, 0o600);
    await rename(tmp, this.file);
  }
}

// The timeline and the brains' conversations on disk, so both outlive the daemon, DMS and a reboot.
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Message } from '../../shared/protocol.ts';
import { HISTORY_FILE } from './config.ts';

// Messages kept: the last 100 exchanges or so
export const KEEP = 200;

// session and turns: the claude CLI's conversation; brain: the provider that answered last; brains: what each
// brain keeps to resume (the AI SDK ones: their messages)
export type Saved = {
  session: string;
  turns: number;
  conv: number;
  history: Message[];
  brain?: string;
  brains?: Record<string, unknown>;
};

const isMessage = (m: unknown): m is Message => {
  const x = m as Partial<Message> | null;
  return (x?.role === 'user' || x?.role === 'bmo') && typeof x.text === 'string';
};

// null when there is no file yet; an unreadable one is set aside (never overwritten) and the daemon starts empty
export async function loadHistory(path = HISTORY_FILE): Promise<Saved | null> {
  const raw = await readFile(path, 'utf8').catch(() => null);
  if (raw === null) return null;
  try {
    const s = JSON.parse(raw);
    if (typeof s.session === 'string' && Array.isArray(s.history))
      return {
        session: s.session,
        turns: Number(s.turns) || 0,
        conv: Number(s.conv) || 0,
        history: s.history.filter(isMessage),
        ...(typeof s.brain === 'string' ? { brain: s.brain } : {}),
        ...(s.brains && typeof s.brains === 'object' ? { brains: s.brains } : {}),
      };
  } catch {}
  await rename(path, `${path}.bad-${Date.now()}`).catch(() => {});
  return null;
}

// Written to a temp file then renamed, so a crash never leaves half a file; bounded: the last KEEP messages, each
// command's output cut to 4 kB, pictures as their paths
export async function saveHistory(s: Saved, path = HISTORY_FILE): Promise<void> {
  const history = s.history
    .slice(-KEEP)
    .map((m) => (m.cmds ? { ...m, cmds: m.cmds.map((c) => ({ ...c, out: c.out.slice(-4000) })) } : m));
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  await rm(tmp, { force: true }); // a fresh file, so the mode applies
  await writeFile(tmp, JSON.stringify({ ...s, history }), { mode: 0o600 });
  await rename(tmp, path);
}

// Saves what `snapshot` gives half a second after each change, one write at a time; now: at once (quit)
export class HistoryWriter {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private saving = Promise.resolve();
  private readonly snapshot: () => Saved;
  private readonly path: string;

  constructor(snapshot: () => Saved, path = HISTORY_FILE) {
    this.snapshot = snapshot;
    this.path = path;
  }

  persist(now = false): Promise<void> {
    clearTimeout(this.timer);
    const go = () => {
      this.saving = this.saving
        .then(() => saveHistory(this.snapshot(), this.path))
        .catch((e) => console.error(`bmo: history not saved: ${e.code}`));
      return this.saving;
    };
    if (now) return go();
    this.timer = setTimeout(go, 500);
    return this.saving;
  }
}

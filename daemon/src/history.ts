// The timeline and the conversation's state on disk (each brain's own: the claude CLI's session, the AI SDK
// brains' messages), so they outlive the daemon, DMS and a reboot.
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Cmd, Message } from '../../shared/protocol.ts';
import { HISTORY_FILE, SESSION_GAP_MS } from './config.ts';

// Exchanges kept (a question and BMO's reply)
export const KEEP = 200;
// The file's format: 1 had no version, no session per exchange and no reply in flight
export const VERSION = 2;

// A reply cut short (the daemon was killed or stopped mid-turn): what streamed so far; brain: the provider
// that was answering
export type InFlight = { text: string; at: number; cmds: Cmd[]; brain?: string };

// session: the conversation's id, on each of its questions; turns > 0 once it has a reply; active: the last
// message or reply (ms); forget: the next message starts a new conversation (an exchange of it was deleted and
// the brain that holds it cannot forget one, or the chat asked for a new one); brain: the provider that answered last; brains: what each brain
// keeps to resume (the claude CLI: its session and turns; the AI SDK ones: their messages)
export type Saved = {
  session: string;
  turns: number;
  conv: number;
  active: number;
  forget: boolean;
  reply?: InFlight | null;
  history: Message[];
  brain?: string;
  brains?: Record<string, unknown>;
};

const isMessage = (m: unknown): m is Message => {
  const x = m as Partial<Message> | null;
  return (x?.role === 'user' || x?.role === 'bmo') && typeof x.text === 'string';
};

// The last n exchanges: from the n-th question from the end
export function lastExchanges(history: Message[], n = KEEP): Message[] {
  let users = 0;
  for (let i = history.length - 1; i >= 0; i--)
    if (history[i].role === 'user' && ++users === n) return history.slice(i);
  return history;
}

// Format 1: the conversations are guessed from the gaps of 10 minutes or more; the last one is the saved session
function fromV1(s: { session: string; turns?: unknown; conv?: unknown; history: unknown[] }): Saved {
  const history = s.history.filter(isMessage);
  let id = randomUUID();
  let prev = Number.NaN;
  for (const m of history) {
    if (m.role === 'user') {
      if (m.at - prev >= SESSION_GAP_MS) id = randomUUID();
      m.session = id;
    }
    prev = m.at;
  }
  for (const m of history) if (m.session === id) m.session = s.session;
  return {
    session: s.session,
    turns: Number(s.turns) || 0,
    conv: Number(s.conv) || 0,
    active: history.at(-1)?.at ?? 0,
    forget: false,
    history: lastExchanges(history),
  };
}

// null when there is no file yet; an unreadable one (or one from a newer heyBMO) is set aside, never overwritten,
// and the daemon starts empty. A file of format 1 is copied aside, then rewritten in the new format.
// A reply that was still streaming comes back as an interrupted one.
export async function loadHistory(path = HISTORY_FILE): Promise<Saved | null> {
  const raw = await readFile(path, 'utf8').catch(() => null);
  if (raw === null) return null;
  let saved: Saved | null = null;
  let old = false;
  try {
    const s = JSON.parse(raw);
    if (typeof s.session === 'string' && Array.isArray(s.history)) {
      old = s.v === undefined;
      if (old) saved = fromV1(s);
      else if (s.v === VERSION)
        saved = {
          session: s.session,
          turns: Number(s.turns) || 0,
          conv: Number(s.conv) || 0,
          active: Number(s.active) || 0,
          forget: s.forget === true,
          history: s.history.filter(isMessage),
          ...(typeof s.brain === 'string' ? { brain: s.brain } : {}),
          ...(s.brains && typeof s.brains === 'object' ? { brains: s.brains } : {}),
        };
      if (saved && s.reply && typeof s.reply.text === 'string') {
        const cmds = Array.isArray(s.reply.cmds) ? s.reply.cmds : [];
        saved.history.push({
          role: 'bmo',
          text: s.reply.text.trim(),
          at: Number(s.reply.at) || 0,
          cmds,
          interrupted: true,
        });
        saved.turns = Math.max(saved.turns, 1);
        // claude may have kept the question: try to resume it (a new session starts if it is not there)
        const cli = saved.brains?.claude as { turns?: number } | undefined;
        if (cli && (s.reply.brain ?? 'claude') === 'claude') cli.turns = Math.max(Number(cli.turns) || 0, 1);
      }
    }
  } catch {}
  if (saved && old) {
    await writeFile(`${path}.v1-${Date.now()}`, raw, { mode: 0o600, flag: 'wx' }).catch((e) =>
      console.error(`bmo: old history not copied: ${e.code}`),
    );
    await saveHistory(saved, path).catch((e) => console.error(`bmo: history not migrated: ${e.code}`));
  }
  if (saved) return saved;
  await rename(path, `${path}.bad-${Date.now()}-${randomUUID().slice(0, 8)}`).catch(() => {});
  return null;
}

// Written to a temp file then renamed, so a crash never leaves half a file; bounded: the last KEEP exchanges, each
// command's output cut to 4 kB, pictures as their paths
export async function saveHistory(s: Saved, path = HISTORY_FILE): Promise<void> {
  const cut = (c: Cmd) => ({ ...c, out: c.out.slice(-4000) });
  const history = lastExchanges(s.history).map((m) => (m.cmds ? { ...m, cmds: m.cmds.map(cut) } : m));
  const reply = s.reply ? { ...s.reply, cmds: s.reply.cmds.map(cut) } : undefined;
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  await rm(tmp, { force: true }); // a fresh file, so the mode applies
  await writeFile(tmp, JSON.stringify({ v: VERSION, ...s, reply, history }), { mode: 0o600 });
  await rename(tmp, path);
}

// Saves what `snapshot` gives at most half a second after a change (a streaming reply too), one write at a time;
// now: at once (a deletion, quit)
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
    const go = () => {
      clearTimeout(this.timer);
      this.timer = undefined;
      this.saving = this.saving
        .then(() => saveHistory(this.snapshot(), this.path))
        .catch((e) => console.error(`bmo: history not saved: ${e.code}`));
      return this.saving;
    };
    if (now) return go();
    this.timer ??= setTimeout(go, 500);
    return this.saving;
  }
}

// Feishin (a Jellyfin, Navidrome and Subsonic player) through its own remote control: a WebSocket that searches
// its server with its own login and plays an album, a playlist or a track. Its port and login are read from
// Feishin's settings each time (never copied); the user turns the remote on in Feishin › Settings › Remote control.
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Item, Kind } from './find.ts';
import { localStorageItem } from './leveldb.ts';

export type Remote = { enabled: boolean; port: number; username: string; password: string };

// The settings of a native install, then of the Flatpak
export const feishinDirs = () => [
  join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'feishin'),
  join(homedir(), '.var/app/org.jeffvli.feishin/config/feishin'),
];

// Feishin's remote settings; null: Feishin is not installed (or never ran)
export function feishinRemote(dirs = feishinDirs()): Remote | null {
  for (const d of dirs) {
    const t = localStorageItem(join(d, 'Local Storage', 'leveldb'), 'store_settings');
    if (!t) continue;
    try {
      const r = JSON.parse(t)?.state?.remote ?? {};
      return {
        enabled: r.enabled === true,
        port: Number.isInteger(r.port) ? r.port : 4333,
        username: String(r.username ?? ''),
        password: String(r.password ?? ''),
      };
    } catch {}
  }
  return null;
}

type Reply = Record<string, unknown> & { items?: Record<string, unknown>[]; error?: string };
export type Session = {
  ask(event: string, o: Record<string, unknown>): Promise<Reply>;
  // true once an event whose data passes ok comes, false after ms
  wait(event: string, ok: (d: Reply) => boolean, ms?: number): Promise<boolean>;
  close(): void;
};

// A logged-in session with Feishin's remote; throws with words for the model when it cannot
export async function openFeishin(r: Remote, ms = 8000): Promise<Session> {
  const ws = new WebSocket(`ws://127.0.0.1:${r.port}`);
  const waiting = new Map<string, (d: Reply) => void>();
  const watchers = new Set<{ event: string; ok: (d: Reply) => boolean; done: (y: boolean) => void }>();
  let ready = () => {};
  let fail = (_: Error) => {};
  const loggedIn = new Promise<void>((res, rej) => {
    ready = res;
    fail = rej;
  });
  ws.onmessage = (e) => {
    let m: { event?: string; data?: Reply };
    try {
      m = JSON.parse(String(e.data));
    } catch {
      return;
    }
    // the player's state comes once the login is accepted
    if (m.event === 'state') ready();
    for (const w of watchers) if (w.event === m.event && w.ok(m.data ?? {})) w.done(true);
    const id = m.data?.requestId;
    if (typeof id === 'string') {
      waiting.get(id)?.(m.data as Reply);
      waiting.delete(id);
    }
  };
  ws.onclose = (e) =>
    fail(
      new Error(
        e.code === 4004
          ? 'Feishin refused the remote login (Feishin › Settings › Remote control).'
          : 'Feishin closed the remote connection.',
      ),
    );
  ws.onerror = () => fail(new Error(`Feishin's remote control does not answer on port ${r.port}: is Feishin running?`));
  const timer = setTimeout(() => fail(new Error('Feishin did not answer in time.')), ms);
  ws.onopen = () => {
    if (r.username || r.password)
      ws.send(
        JSON.stringify({
          event: 'authenticate',
          header: `Basic ${Buffer.from(`${r.username}:${r.password}`).toString('base64')}`,
        }),
      );
  };
  try {
    await loggedIn;
  } catch (e) {
    ws.close();
    throw e;
  } finally {
    clearTimeout(timer);
  }
  return {
    ask: (event, o) =>
      new Promise((res, rej) => {
        const requestId = randomUUID();
        const t = setTimeout(() => {
          waiting.delete(requestId);
          rej(new Error('Feishin did not answer in time.'));
        }, ms);
        waiting.set(requestId, (d) => {
          clearTimeout(t);
          res(d);
        });
        ws.send(JSON.stringify({ event, requestId, ...o }));
      }),
    wait: (event, ok, wms = ms) =>
      new Promise((res) => {
        const w = {
          event,
          ok,
          done: (y: boolean) => {
            clearTimeout(t);
            watchers.delete(w);
            res(y);
          },
        };
        const t = setTimeout(() => w.done(false), wms);
        watchers.add(w);
      }),
    close: () => ws.close(),
  };
}

const LISTS = { album: 'albums', playlist: 'playlists', song: 'tracks' } as const;

// What Feishin's server finds for a name, as items: an artist is found through its albums
export async function searchFeishin(s: Session, kind: Kind, term: string): Promise<Item[]> {
  const k = kind === 'artist' ? 'album' : kind;
  const r = await s.ask(`${LISTS[k]}-request`, { searchTerm: term, limit: term ? 50 : 500, startIndex: 0 });
  return (r.items ?? []).map((x) => ({
    kind: k,
    name: String(x.name ?? ''),
    artist: String(x.albumArtistName ?? x.artistName ?? ''),
    id: String(x.id ?? ''),
  }));
}

// Plays the items: the first that reaches Feishin's queue now, the rest after it (an artist's albums); an error in
// words, or ''. Feishin acks a play before it fetches the songs, and an album its server gives no songs for (a Jellyfin
// album whose songs point to another album id) leaves the queue empty: only the queue says it plays.
export async function playFeishin(s: Session, items: Item[]): Promise<string> {
  let playing = false;
  const empty: string[] = [];
  for (const it of items) {
    // a 'now' that fails clears the queue: any song in it after the ack is this item's
    const landed = playing ? null : s.wait('queue-state', (q) => Array.isArray(q.items) && q.items.length > 0);
    const r = await s.ask(`play-${it.kind === 'song' ? 'track' : it.kind}`, {
      id: it.id,
      playType: playing ? 'last' : 'now',
    });
    if (r.error) return `Feishin could not play ${it.name}: ${r.error}`;
    if (landed && !(await landed)) empty.push(`"${it.name}"`);
    else playing = true;
  }
  return playing
    ? ''
    : `Feishin accepted ${empty.join(', ')} but put no song in its queue (its server gave it no songs): nothing plays.`;
}

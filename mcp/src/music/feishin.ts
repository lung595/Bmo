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
export type Session = { ask(event: string, o: Record<string, unknown>): Promise<Reply>; close(): void };

// A logged-in session with Feishin's remote; throws with words for the model when it cannot
export async function openFeishin(r: Remote, ms = 8000): Promise<Session> {
  const ws = new WebSocket(`ws://127.0.0.1:${r.port}`);
  const waiting = new Map<string, (d: Reply) => void>();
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

// Plays the items: the first now, the rest after it (an artist's albums); an error in words, or ''
export async function playFeishin(s: Session, items: Item[]): Promise<string> {
  for (const [i, it] of items.entries()) {
    const r = await s.ask(`play-${it.kind === 'song' ? 'track' : it.kind}`, {
      id: it.id,
      playType: i ? 'last' : 'now',
    });
    if (r.error) return `Feishin could not play ${it.name}: ${r.error}`;
  }
  return '';
}

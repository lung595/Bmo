// The tools' line to BMO's daemon, and through it to the chat in the Island: ask the human first, stream a
// command's output, learn that the user kept a control's value, show a card. Every risky tool asks, whichever
// AI called it: a card in the Island through the daemon, or a desktop notification with Allow and Deny when
// the daemon does not run. No answer in 2 minutes is a no.
import { randomBytes } from 'node:crypto';
import { createConnection } from 'node:net';
import { createInterface } from 'node:readline';
import type { ClientMessage } from '../../shared/protocol.ts';
import { socketPath } from '../../shared/socket.ts';
import { ok, type Run, run, text } from './run.ts';

const SOCK = socketPath();

// One talk with the Island for a tool call: ask (the card shows the command, why, admin or not, and the kind it
// may always allow), or say it runs without a card; then stream what it prints; the Island's Stop comes back here.
// null: no daemon runs.
export type Island = {
  ask(): Promise<boolean>;
  // runs without a card (allowed by the trust level or the always-allowed list): the chat still shows its row
  run(): void;
  out(t: string): void;
  done(code: number): void;
  onStop(f: () => void): void;
  close(): void;
};
export function openIsland(
  card: { title: string; detail: string; why?: string; admin?: boolean; kind?: string; rule?: string },
  ms = 120000,
): Promise<Island | null> {
  return new Promise((res) => {
    const id = randomBytes(6).toString('hex');
    const c = createConnection(SOCK);
    let answer: ((yes: boolean) => void) | null = null,
      stop = () => {};
    const say = (o: object) => {
      if (!c.destroyed) c.write(JSON.stringify({ ...o, id }) + '\n');
    };
    c.once('error', () => {
      res(null);
      answer?.(false);
    });
    c.once('close', () => answer?.(false)); // the daemon went away: no
    createInterface({ input: c })
      .on('error', () => {})
      .on('line', (l) => {
        let m: { type?: string; id?: string; yes?: boolean };
        try {
          m = JSON.parse(l);
        } catch {
          return;
        }
        if (m?.id !== id) return;
        if (m.type === 'answer') {
          const a = answer;
          answer = null;
          a?.(m.yes === true);
        } else if (m.type === 'stop') stop();
      });
    c.once('connect', () =>
      res({
        ask: () =>
          new Promise((r) => {
            const t = setTimeout(() => {
              answer = null;
              r(false);
            }, ms);
            answer = (y) => {
              clearTimeout(t);
              r(y);
            };
            say({
              type: 'ask',
              title: card.title,
              detail: card.detail.slice(0, 4000),
              why: card.why ?? '',
              admin: !!card.admin,
              kind: card.kind ?? '',
              rule: card.rule ?? '',
            });
          }),
        run: () =>
          say({
            type: 'run',
            title: card.title,
            detail: card.detail.slice(0, 4000),
            why: card.why ?? '',
            kind: card.kind ?? '',
          }),
        out: (t) => say({ type: 'out', text: t }),
        done: (code) => {
          say({ type: 'ran', code });
          c.end();
        },
        onStop: (f) => {
          stop = f;
        },
        close: () => c.end(),
      }),
    );
  });
}
export async function askIsland(title: string, detail: string, ms = 120000, kind = ''): Promise<boolean | null> {
  const io = await openIsland({ title, detail, kind }, ms);
  if (!io) return null;
  const yes = await io.ask();
  io.close();
  return yes;
}
export async function confirm(title: string, detail: string, kind = ''): Promise<boolean> {
  if (process.env.BMO_CONFIRM === 'yes') return true; // tests only
  if (process.env.BMO_CONFIRM === 'no') return false;
  const island = await askIsland(title, detail, 120000, kind);
  if (island !== null) return island;
  const r = await run(
    'notify-send',
    [
      '-a',
      'Bmo',
      '-u',
      'critical',
      '-t',
      '60000',
      '--wait',
      '--action=yes=Allow',
      '--action=no=Deny',
      title,
      detail.slice(0, 600),
    ],
    { timeout: 65000 },
  );
  return r.out.split('\n').pop() === 'yes';
}

// The user always wins: while they hold a control in a card (or up to 2 s after letting go), the Island puts their
// value back when something else changes it, and says so ({"type":"override","key","value"} through the daemon).
// A change made by a tool listens a moment for that, so Bmo learns the user overrode him. key 'brightness' also
// hears 'brightness:<device>'.
export async function change(key: string, act: () => Promise<Run>, ms = 800) {
  const c = await new Promise<ReturnType<typeof createConnection> | null>((res) => {
    const s = createConnection(SOCK);
    s.once('connect', () => res(s)).once('error', () => res(null));
  });
  let kept: string | null = null;
  if (c)
    createInterface({ input: c })
      .on('error', () => {})
      .on('line', (l) => {
        try {
          const m = JSON.parse(l);
          if (m.type === 'override' && (m.key === key || m.key.startsWith(key + ':'))) kept = String(m.value);
        } catch {}
      });
  const r = await act();
  if (c) {
    await new Promise((w) => setTimeout(w, ms));
    c.destroy();
  }
  if (kept !== null)
    return text(
      'The user was adjusting this control and kept it at ' +
        kept +
        ': they override you. Do not set it again unless they ask.',
    );
  return ok(r);
}

// A line to the daemon, for the Island (false: no daemon)
export const tell = (ev: ClientMessage) =>
  new Promise<boolean>((done) => {
    const c = createConnection(SOCK);
    c.once('error', () => done(false));
    c.once('connect', () => c.end(JSON.stringify(ev) + '\n', () => done(true)));
  });

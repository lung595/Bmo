// The tools' line to BMO's daemon, and through it to the chat in the Island: ask the human first, stream a
// command's output, learn that the user kept a control's value, show a card. Every risky tool asks, whichever
// AI called it: a card in the Island through the daemon, or a desktop notification with Allow and Deny when
// the daemon does not run. No answer in 2 minutes (or the daemon going away) is null, not a no: nobody saw it.
import { randomBytes } from 'node:crypto';
import { createConnection } from 'node:net';
import { createInterface } from 'node:readline';
import type { ClientMessage } from '../../shared/protocol.ts';
import { socketPath } from '../../shared/socket.ts';
import { type Category, loadTrust } from '../../shared/trust.ts';
import { ok, type Run, refusal, run, text } from './run.ts';
import { maskSecrets } from './safety/mask.ts';

const SOCK = socketPath();

// One talk with the Island for a tool call: ask (the card shows the command, why, admin or not, and the kind it
// may always allow), or say it runs without a card; then stream what it prints; the Island's Stop comes back here.
// null: no daemon runs.
export type Island = {
  // null: no answer in time, or the daemon went away
  ask(): Promise<boolean | null>;
  // runs without a card (allowed by the trust level or the always-allowed list): the chat still shows its row
  run(): void;
  out(t: string): void;
  // failed: why an answer that exited 0 still did nothing (the row turns red)
  done(code: number, failed?: string): void;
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
    let answer: ((yes: boolean | null) => void) | null = null,
      stop = () => {};
    const say = (o: object) => {
      if (!c.destroyed) c.write(JSON.stringify({ ...o, id }) + '\n');
    };
    c.once('error', () => {
      res(null);
      answer?.(null);
    });
    c.once('close', () => answer?.(null)); // the daemon went away: nobody answered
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
    // a command too long for the card keeps its start and its end, and says it was cut
    const d = card.detail;
    const shown = {
      title: card.title,
      detail: d.length > 4000 ? `${d.slice(0, 2000)}\n…\n${d.slice(-2000)}` : d,
      why: card.why ?? '',
      kind: card.kind ?? '',
    };
    c.once('connect', () =>
      res({
        ask: () =>
          new Promise((r) => {
            const t = setTimeout(() => {
              answer = null;
              r(null);
            }, ms);
            answer = (y) => {
              clearTimeout(t);
              r(y);
            };
            say({ type: 'ask', ...shown, admin: !!card.admin, rule: card.rule ?? '' });
          }),
        run: () => say({ type: 'run', ...shown }),
        out: (t) => say({ type: 'out', text: t }),
        done: (code, failed) => {
          say({ type: 'ran', code, ...(failed ? { failed: maskSecrets(failed) } : {}) });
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
// null: nobody answered (the card's 2 minutes, the daemon gone, the notification neither allowed nor denied)
export async function confirm(title: string, detail: string, kind = ''): Promise<boolean | null> {
  if (process.env.BMO_CONFIRM === 'yes') return true; // tests only
  if (process.env.BMO_CONFIRM === 'no') return false;
  const io = await openIsland({ title, detail, kind });
  if (io) {
    const yes = await io.ask();
    io.close();
    return yes;
  }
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
      detail.length > 600 ? `${detail.slice(0, 300)}\n…\n${detail.slice(-300)}` : detail,
    ],
    { timeout: 65000 },
  );
  const said = r.out.split('\n').pop();
  return said === 'yes' ? true : said === 'no' ? false : null;
}

// A card and the user's answer (true: go on, with the Island to stream to if any; null: nobody answered), or no
// card: the row only
export async function gate(
  card: { title: string; detail: string; why?: string; admin?: boolean; kind: string; rule?: string },
  auto: boolean,
): Promise<{ yes: boolean | null; io: Island | null }> {
  if (auto) {
    const io = await openIsland(card);
    io?.run();
    return { yes: true, io };
  }
  if (process.env.BMO_CONFIRM) return { yes: await confirm(card.title, card.detail, card.kind), io: null };
  const io = await openIsland(card);
  if (!io) return { yes: await confirm(card.title, card.detail, card.kind), io: null };
  const yes = await io.ask();
  if (yes) return { yes, io };
  io.close();
  return { yes, io: null };
}

// What a tool hands back to the model: text (masked by text()), or a picture with its words
export type Answer = {
  content: ({ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string })[];
  isError?: boolean;
};

// The categories' names in the model's words
const NAMES: Record<Category, string> = {
  systemRead: 'system info',
  clipboard: 'the clipboard',
  notifications: 'notifications',
  windows: 'windows and screenshots',
  notes: 'the Obsidian notes',
  music: 'music playback',
};

// The answer when the user turned a category off, null when it is on
export function accessOff(cat: Category): Answer | null {
  if (loadTrust()[cat] !== 'off') return null;
  return text(
    `The user turned ${NAMES[cat]} off (Settings › Permissions). Say so; do not try another way, such as run_shell.`,
    true,
  );
}

// A tool of an access category of Settings › Approvals: off answers so, ask shows the card, allowed runs at once.
// Either way the chat shows its row, with what it gave (masked), and the action log keeps it. act gives the row's
// output and its code; answer is what the model gets when it is not that output (a picture). change: it changes
// something, so it shows the card even when the category is allowed.
export async function withAccess(
  cat: Category,
  card: { ask: string; ran: string; detail: string },
  act: () => Promise<Run & { answer?: Answer }>,
  change = false,
): Promise<Answer> {
  const off = accessOff(cat);
  if (off) return off;
  const auto = !change && loadTrust()[cat] === 'allowed';
  const { yes, io } = await gate(
    { title: auto ? card.ran : card.ask, detail: maskSecrets(card.detail), kind: cat },
    auto,
  );
  if (!yes) return refusal(yes);
  const r = await act();
  if (r.out) io?.out(maskSecrets(r.out));
  io?.done(r.code);
  return r.answer ?? ok(r);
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

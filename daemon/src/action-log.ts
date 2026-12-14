// What BMO really did during an exchange, as one bracketed line a brain that did not see it reads with the
// conversation's text: each tool with its outcome, each command with its state and exit code, the cards shown,
// what changed. Without it a new brain sees "I turned it down" with no trace of the tool and may decide BMO only
// said it (or the reverse); the prompt tells every brain to trust these lines.
import type { Cmd, Message, ToolUse } from '../../shared/protocol.ts';

// The tools whose run is a command (asked or run without a card): told by their Cmd, which has the state
const ASKED = ['run_shell', 'read_file', 'write_file'];
const MAX_IN = 120;
const MAX_OUT = 80;

const short = (s: string, n: number) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

// A tool's input for the record: compact JSON, cut
export function inputOf(input: unknown): string | undefined {
  if (input === undefined || input === null) return undefined;
  let s: string;
  try {
    s = typeof input === 'string' ? input : JSON.stringify(input);
  } catch {
    return undefined;
  }
  return s && s !== '{}' ? short(s, MAX_IN) : undefined;
}

// What a tool answered, as text: the MCP result's (or the CLI's tool_result's) text parts, or the value itself
export function resultText(output: unknown): string {
  const o = output as { content?: string | { type?: string; text?: string }[]; value?: unknown } | null;
  if (typeof output === 'string') return short(output, MAX_OUT);
  if (typeof o?.content === 'string') return short(o.content, MAX_OUT);
  if (Array.isArray(o?.content))
    return short(
      o.content
        .filter((p) => p?.type === 'text')
        .map((p) => p.text ?? '')
        .join(' '),
      MAX_OUT,
    );
  if (o && 'value' in o) return resultText(o.value);
  try {
    return short(JSON.stringify(output) ?? '', MAX_OUT);
  } catch {
    return '';
  }
}

// An MCP result marked as an error (isError), whatever wraps it
export function isErrorResult(output: unknown): boolean {
  const o = output as { isError?: unknown; value?: unknown; type?: unknown } | null;
  if (!o || typeof o !== 'object') return false;
  if (o.isError === true || o.type === 'error-text' || o.type === 'error-json') return true;
  return 'value' in o && isErrorResult(o.value);
}

function toolLine(t: ToolUse): string {
  const head = t.input ? `${t.name} ${t.input}` : t.name;
  if (t.ok === undefined) return `${head} → no result (cut short)`;
  if (t.ok) return `${head} → ${t.result && t.result !== 'ok' ? `ok: ${t.result}` : 'ok'}`;
  return `${head} → FAILED${t.result ? `: ${t.result}` : ''}`;
}

// The tool behind a command's kind; an access category's action (clipboard, notifications, windows, systemRead, notes) is
// named by its kind
const TOOL_OF: Record<string, string> = { '': 'run_shell', shell: 'run_shell', read: 'read_file', write: 'write_file' };

function cmdLine(c: Cmd): string {
  const kind = c.kind ?? '';
  const tool = Object.hasOwn(TOOL_OF, kind) ? TOOL_OF[kind] : kind;
  const what = `${tool} \`${short(c.command, MAX_IN)}\``;
  switch (c.state) {
    case 'denied':
      return `${what} → refused by the user, not run`;
    case 'ask':
      return `${what} → never answered, not run`;
    case 'running':
      return `${what} → started, cut before it ended`;
    default: {
      const ran = c.auto ? 'ran without a card' : 'ran';
      if (c.failed) return `${what} → ${ran}, FAILED: ${short(c.failed, MAX_OUT)}`;
      return c.code === undefined
        ? `${what} → done${c.auto ? ' without a card' : ''}`
        : `${what} → ${c.code === 0 ? `${ran}, exit 0` : `${ran}, FAILED with exit ${c.code}`}`;
    }
  }
}

// The exchange's actions: its question (user) and the reply after it, if any. '' when BMO did nothing.
export function actionLog(user: Message, reply?: Message): string {
  const cmds = reply?.cmds ?? [];
  const items: string[] = [];
  if (user.did?.length) {
    for (const t of user.did) if (!(cmds.length && ASKED.includes(t.name))) items.push(toolLine(t));
  } else {
    // an exchange saved before the outcomes were: the tools' names only
    const names = (user.tools ?? []).filter((n) => !(cmds.length && ASKED.includes(n)));
    for (const n of new Set(names)) items.push(`${n} (outcome not recorded)`);
    for (const w of user.widgets ?? []) items.push(`showed the ${w} card`);
  }
  for (const c of cmds) items.push(cmdLine(c));
  if (user.changes?.length) items.push(`changed: ${user.changes.join(', ')}`);
  return items.length ? `[BMO did: ${items.join('; ')}]` : '';
}

// A brain that read those lines in earlier replies may write one itself: it is never shown nor kept. The stream's
// filter holds a line back while it could still become one, and drops it whole with the blank lines after it.
const DID = /^\[BMO did:[^\n]*\]\s*$/;
const HEAD = '[BMO did:';

export class DidFilter {
  // the current line's start, held while it may be a [BMO did: …] line
  private held = '';
  private holding = true;
  // a line was just dropped: the newlines after it go too
  private dropped = false;

  push(text: string): string {
    let shown = '';
    for (const ch of text) {
      if (this.dropped && ch === '\n') continue;
      this.dropped = false;
      if (!this.holding) {
        shown += ch;
        if (ch === '\n') this.holding = true;
        continue;
      }
      if (ch === '\n') {
        if (DID.test(this.held)) this.dropped = true;
        else shown += `${this.held}\n`;
        this.held = '';
        continue;
      }
      this.held += ch;
      // no longer a [BMO did: line: let it through
      if (!(this.held.startsWith(HEAD) || HEAD.startsWith(this.held))) {
        shown += this.held;
        this.held = '';
        this.holding = false;
      }
    }
    return shown;
  }

  // the reply ended: a held line goes out unless it is one
  end(): string {
    const rest = DID.test(this.held) ? '' : this.held;
    this.held = '';
    return rest;
  }
}

// A whole text without the [BMO did: …] lines a brain wrote
export function dropDid(text: string): string {
  const f = new DidFilter();
  return f.push(text) + f.end();
}

// The conversation for a brain that did not see it: each reply's text followed by its exchange's action log (a
// reply that never came, only actions, becomes the log alone)
export function withActions(carry: Message[]): Message[] {
  const out: Message[] = [];
  for (let i = 0; i < carry.length; i++) {
    const m = carry[i];
    out.push(m);
    if (m.role !== 'user') continue;
    const replies: Message[] = [];
    while (carry[i + 1]?.role === 'bmo') replies.push(carry[++i]);
    const cmds = replies.flatMap((r) => r.cmds ?? []);
    const log = actionLog(m, { role: 'bmo', text: '', at: 0, cmds });
    const last = replies.findLast((r) => r.text.trim());
    for (const r of replies) out.push(r === last && log ? { ...r, text: `${r.text}\n${log}` } : r);
    if (log && !last) out.push({ role: 'bmo', text: log, at: m.at });
  }
  return out;
}

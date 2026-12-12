// The conversation: the timeline, the claude session it resumes, the reply as it streams, and the settings a
// chat can change (model, speed, reply language). A message goes in, the turn's events go out to every chat.
// A message within 10 minutes of the last activity resumes the session; later, a new one starts (the timeline
// keeps the old exchanges). The rule reads the time saved on disk, so it holds across restarts and reboots.
import { randomUUID } from 'node:crypto';
import type { Cmd, Lang, Message, ServerEvent, Stats, Widget } from '../../shared/protocol.ts';
import type { Approvals } from './approvals.ts';
import { DEFAULT_MODEL, MCP_SERVER, MODELS, SESSION_GAP_MS } from './config.ts';
import { heyFace } from './hey.ts';
import { HistoryWriter, lastExchanges, type Saved } from './history.ts';
import { readImages } from './images.ts';
import { isReplyLang } from './prompt.ts';
import { ClaudeSession, claudeArgs, type SessionHandlers, type TurnResult } from './session.ts';

// What the conversation needs of the claude process (tests give a fake)
export type Claude = Pick<ClaudeSession, 'write' | 'stop'>;

export class Conversation {
  private history: Message[];
  // the saved session: turns > 0 makes the next message resume it
  private session: string;
  private turns: number;
  private conv: number;
  // the last message or reply, and an exchange of this session was deleted
  private active: number;
  private forget: boolean;
  private model = DEFAULT_MODEL;
  private fast = false;
  private chatLang: Lang = 'fr';
  private busy = false;
  private reply = '';
  // a `set` that came during the reply, applied at its end
  private deferred: Record<string, unknown> | null = null;
  // the last message sent to claude, sent again if its saved session is gone
  private pending = '';
  private firstDelta = 0;
  private sentAt = 0;
  // the previous greeting got the hey face
  private heyed = false;
  private readonly claude: Claude;
  private readonly now: () => number;
  private readonly writer: HistoryWriter;
  private readonly broadcast: (ev: ServerEvent) => void;
  private readonly approvals: Approvals;
  // called at the end of each turn: the idle clock starts again
  private readonly touched: () => void;

  constructor(
    saved: Saved | null,
    deps: {
      broadcast: (ev: ServerEvent) => void;
      approvals: Approvals;
      touch: () => void;
      historyFile?: string;
      now?: () => number;
      claude?: (args: () => string[], on: SessionHandlers) => Claude;
    },
  ) {
    this.history = saved?.history ?? [];
    // a session that never got a reply may be unknown to claude, but its id may be taken: a new one
    this.session = saved?.turns ? saved.session : randomUUID();
    this.turns = saved?.turns ?? 0;
    this.conv = saved?.conv ?? 0;
    this.active = saved?.active ?? 0;
    this.forget = saved?.forget ?? false;
    this.broadcast = deps.broadcast;
    this.approvals = deps.approvals;
    this.touched = deps.touch;
    this.now = deps.now ?? Date.now;
    this.writer = new HistoryWriter(
      () => ({
        session: this.session,
        turns: this.turns,
        conv: this.conv,
        active: this.active,
        forget: this.forget,
        reply: this.busy ? { text: this.reply, at: this.now(), cmds: this.approvals.cmds } : null,
        history: this.history,
      }),
      deps.historyFile,
    );
    const claude = deps.claude ?? ((args, on) => new ClaudeSession(args, on));
    this.claude = claude(
      () =>
        claudeArgs(this.model, MCP_SERVER, {
          session: this.session,
          resume: this.turns > 0,
          fast: this.fast,
          lang: this.chatLang,
        }),
      {
        delta: (text) => this.onDelta(text),
        tool: (name) => this.onTool(name),
        result: (r) => this.onResult(r),
        resumeLost: () => this.onResumeLost(),
        exit: (message) => this.onExit(message),
      },
    );
  }

  // what a chat that (re)connects gets: everything, a reply still streaming included
  welcome(): ServerEvent[] {
    return [
      {
        type: 'history',
        messages: this.history,
        busy: this.busy,
        reply: this.reply,
        cmds: this.busy ? this.approvals.cmds : [],
      },
      this.config(),
    ];
  }

  // text and the pictures' absolute paths; look is the chat's Motion (the hey gag needs Spider-Verse)
  async say(text: string, images: unknown = [], look?: unknown): Promise<void> {
    text = text.trim();
    const { blocks, skipped } = await readImages(images);
    for (const p of skipped) this.broadcast({ type: 'error', message: `Picture skipped: ${p}` });
    if (!text && !blocks.length) return;
    const at = this.now();
    if (!this.busy && (this.forget || (this.turns > 0 && at - this.active >= SESSION_GAP_MS))) this.fresh();
    this.active = at;
    const shown =
      text + (blocks.length ? `${text ? ' ' : ''}[${blocks.length} image${blocks.length > 1 ? 's' : ''}]` : '');
    // the pictures by path, never inlined in the history file
    const paths = blocks.length ? (images as unknown[]).filter((p): p is string => typeof p === 'string') : [];
    const session = this.session;
    this.history.push({
      role: 'user',
      text: shown,
      at,
      tools: [],
      session,
      ...(blocks.length ? { images: paths } : {}),
    });
    this.broadcast({ type: 'user', text: shown, at, session });
    const hey = heyFace(text, look, this.heyed);
    if (hey) this.heyed = hey.face;
    if (hey?.face) this.broadcast({ type: 'hey' });
    // nothing but a greeting: BMO's hey is the whole answer, the model is not asked
    if (hey?.only && !blocks.length && !this.busy) {
      this.history.push({ role: 'bmo', text: 'hey', at: this.now() });
      this.persist();
      this.broadcast({ type: 'done', text: 'hey', cmds: [] });
      this.touched();
      return;
    }
    this.busy = true;
    this.approvals.cmds = [];
    // at once: killed before the first word, the question still comes back, marked interrupted
    this.persist(true);
    this.sentAt = Date.now();
    this.firstDelta = 0;
    const content = blocks.length ? [...blocks, { type: 'text', text: text || 'Regarde.' }] : text;
    this.pending = `${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n`;
    this.claude.write(this.pending);
    this.touched();
  }

  // the whole timeline goes, and the conversation with it; written at once
  clear(): Promise<void> {
    this.claude.stop();
    this.history = [];
    this.reply = '';
    this.busy = false;
    this.approvals.cmds = [];
    this.fresh();
    this.broadcast({ type: 'history', messages: [] });
    this.settle();
    return this.persist(true);
  }

  // One exchange goes (the question asked at `at` and its reply), from the file at once. A reply still running
  // for it stops. Claude keeps its own copy of the session and cannot forget one exchange: when the deleted one
  // is in the session BMO resumes, the next message starts a new session, so the model does not remember it.
  delete(at: number): Promise<void> {
    const i = this.history.findIndex((m) => m.role === 'user' && m.at === at);
    if (i < 0) return Promise.resolve();
    let end = i + 1;
    while (end < this.history.length && this.history[end].role !== 'user') end++;
    const running = this.busy && end === this.history.length;
    if (running) {
      this.claude.stop();
      this.busy = false;
      this.reply = '';
      this.approvals.cmds = [];
    }
    if (running || this.history[i].session === this.session) this.forget = true;
    this.history.splice(i, end - i);
    this.broadcast({ type: 'deleted', at, busy: this.busy });
    if (running) this.settle();
    return this.persist(true);
  }

  // another model, speed or reply language: the next message resumes the same conversation with it. During a
  // reply (the model menu, or a chat that connects and says its settings) it waits for the reply's end; what
  // changes nothing is ignored, so claude does not restart for it
  set(m: Record<string, unknown>): void {
    if (this.busy) {
      this.deferred = { ...this.deferred, ...m };
      return;
    }
    const model = typeof m.model === 'string' && MODELS.some((x) => x.id === m.model) ? m.model : this.model;
    const fast = typeof m.fast === 'boolean' ? m.fast : this.fast;
    const chatLang = isReplyLang(m.chatLang) ? m.chatLang : this.chatLang;
    if (model === this.model && fast === this.fast && chatLang === this.chatLang) return;
    Object.assign(this, { model, fast, chatLang });
    this.claude.stop();
    this.broadcast(this.config());
  }

  // show_widget: the card is kept on the current exchange (its user message)
  noteWidget(name: Widget): void {
    const u = this.history.findLast((x) => x.role === 'user');
    if (u) {
      u.widgets ??= [];
      if (!u.widgets.includes(name)) u.widgets.push(name);
    }
    this.persist();
  }

  // what changed during the exchange asked at `at`, as short lines
  noteChanges(at: unknown, changes: unknown[]): void {
    const u = this.history.find((x) => x.role === 'user' && x.at === at);
    if (u) u.changes = changes.slice(0, 12).map((x) => String(x).slice(0, 80));
    this.persist();
  }

  // written now rather than in half a second
  flush(): Promise<void> {
    return this.persist(true);
  }

  // the daemon quits: claude stops and the history is written at once
  close(): Promise<void> {
    this.claude.stop();
    return this.persist(true);
  }

  private config(): ServerEvent {
    return { type: 'config', model: this.model, fast: this.fast, chatLang: this.chatLang, models: MODELS };
  }

  private persist(now = false): Promise<void> {
    this.history = lastExchanges(this.history);
    return this.writer.persist(now);
  }

  // the turn is over: a set that waited applies
  private settle(): void {
    const d = this.deferred;
    this.deferred = null;
    if (d) this.set(d);
  }

  // a new claude session: the next message starts it
  private fresh(): void {
    this.claude.stop();
    this.session = randomUUID();
    this.turns = 0;
    this.conv = 0;
    this.forget = false;
  }

  // the words so far are saved as they come, so a daemon killed mid-reply loses none of them
  private onDelta(text: string): void {
    this.firstDelta ||= Date.now();
    this.reply += text;
    this.persist();
    this.broadcast({ type: 'delta', text });
  }

  // claude died mid-turn: what came is kept, marked interrupted
  private onExit(message: string): void {
    if (this.busy && (this.reply.trim() || this.approvals.cmds.length))
      this.history.push({
        role: 'bmo',
        text: this.reply.trim(),
        at: this.now(),
        cmds: this.approvals.cmds,
        interrupted: true,
      });
    this.busy = false;
    this.reply = '';
    this.approvals.cmds = [];
    this.persist();
    this.broadcast({ type: 'error', message });
    this.settle();
  }

  private onTool(name: string): void {
    // the exchange's topic, after a reload too
    this.history.findLast((x) => x.role === 'user')?.tools?.push(name);
    this.broadcast({ type: 'tool', name });
  }

  private onResumeLost(): void {
    // claude's own copy of the saved conversation is gone: a new one starts and the message goes again
    const was = this.session;
    this.session = randomUUID();
    this.turns = 0;
    this.conv = 0;
    // the question that went again belongs to the new one
    const u = this.history.findLast((x) => x.role === 'user');
    if (u?.session === was) u.session = this.session;
    this.claude.write(this.pending);
  }

  private onResult(r: TurnResult): void {
    if (r.isError) this.broadcast({ type: 'error', message: r.error });
    const text = this.reply.trim() || r.result;
    this.conv += r.cost;
    this.turns++;
    // from the first word when the words streamed, else the whole turn (a reply that came in one piece)
    let secs = (Date.now() - (this.firstDelta || this.sentAt)) / 1000;
    if (secs < 0.5) secs = (Date.now() - this.sentAt) / 1000;
    const stats: Stats = {
      in: r.tokensIn,
      out: r.tokensOut,
      cost: r.cost,
      conv: this.conv,
      tps: secs > 0.05 ? Math.round(r.tokensOut / secs) : 0,
      ctx: r.tokensIn + r.tokensOut,
      window: r.contextWindow,
    };
    const cmds: Cmd[] = this.approvals.cmds;
    if (text) this.history.push({ role: 'bmo', text, at: this.now(), stats, cmds });
    this.active = this.now();
    this.persist();
    this.reply = '';
    this.busy = false;
    this.broadcast({ type: 'done', text, stats, cmds });
    this.approvals.cmds = [];
    this.settle();
    this.touched();
  }
}

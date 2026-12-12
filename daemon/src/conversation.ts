// The conversation: the timeline, the claude session it resumes, the reply as it streams, and the settings a
// chat can change (model, speed, reply language). A message goes in, the turn's events go out to every chat.
import { randomUUID } from 'node:crypto';
import type { Cmd, Lang, Message, ServerEvent, Stats, Widget } from '../../shared/protocol.ts';
import type { Approvals } from './approvals.ts';
import { DEFAULT_MODEL, MCP_SERVER, MODELS } from './config.ts';
import { heyFace } from './hey.ts';
import { HistoryWriter, KEEP, type Saved } from './history.ts';
import { readImages } from './images.ts';
import { isReplyLang } from './prompt.ts';
import { ClaudeSession, claudeArgs, type TurnResult } from './session.ts';

export class Conversation {
  private history: Message[];
  // the saved session: turns > 0 makes the next message resume it
  private session: string;
  private turns: number;
  private conv: number;
  private model = DEFAULT_MODEL;
  private fast = false;
  private chatLang: Lang = 'fr';
  private busy = false;
  private reply = '';
  // the last message sent to claude, sent again if its saved session is gone
  private pending = '';
  private firstDelta = 0;
  private sentAt = 0;
  // the previous greeting got the hey face
  private heyed = false;
  private readonly claude: ClaudeSession;
  private readonly writer: HistoryWriter;
  private readonly broadcast: (ev: ServerEvent) => void;
  private readonly approvals: Approvals;
  // called at the end of each turn: the idle clock starts again
  private readonly touched: () => void;

  constructor(
    saved: Saved | null,
    deps: { broadcast: (ev: ServerEvent) => void; approvals: Approvals; touch: () => void; historyFile?: string },
  ) {
    this.history = saved?.history ?? [];
    this.session = saved?.turns ? saved.session : randomUUID();
    this.turns = saved?.turns ?? 0;
    this.conv = saved?.conv ?? 0;
    this.broadcast = deps.broadcast;
    this.approvals = deps.approvals;
    this.touched = deps.touch;
    this.writer = new HistoryWriter(
      () => ({ session: this.session, turns: this.turns, conv: this.conv, history: this.history }),
      deps.historyFile,
    );
    this.claude = new ClaudeSession(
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
        exit: (message) => {
          this.busy = false;
          this.broadcast({ type: 'error', message });
        },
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
    const at = Date.now();
    const shown =
      text + (blocks.length ? `${text ? ' ' : ''}[${blocks.length} image${blocks.length > 1 ? 's' : ''}]` : '');
    // the pictures by path, never inlined in the history file
    const paths = blocks.length ? (images as unknown[]).filter((p): p is string => typeof p === 'string') : [];
    this.history.push({ role: 'user', text: shown, at, tools: [], ...(blocks.length ? { images: paths } : {}) });
    this.persist();
    this.broadcast({ type: 'user', text: shown, at });
    const hey = heyFace(text, look, this.heyed);
    if (hey) this.heyed = hey.face;
    if (hey?.face) this.broadcast({ type: 'hey' });
    // nothing but a greeting: BMO's hey is the whole answer, the model is not asked
    if (hey?.only && !blocks.length && !this.busy) {
      this.history.push({ role: 'bmo', text: 'hey', at: Date.now() });
      this.persist();
      this.broadcast({ type: 'done', text: 'hey', cmds: [] });
      this.touched();
      return;
    }
    this.busy = true;
    this.approvals.cmds = [];
    this.sentAt = Date.now();
    this.firstDelta = 0;
    const content = blocks.length ? [...blocks, { type: 'text', text: text || 'Regarde.' }] : text;
    this.pending = `${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n`;
    this.claude.write(this.pending);
    this.touched();
  }

  reset(): void {
    this.claude.stop();
    this.history = [];
    this.reply = '';
    this.busy = false;
    this.session = randomUUID();
    this.turns = 0;
    this.conv = 0;
    this.broadcast({ type: 'history', messages: [] });
    this.persist();
  }

  // another model, speed or reply language: the next message resumes the same conversation with it
  set(m: Record<string, unknown>): void {
    if (this.busy) {
      this.broadcast({ type: 'error', message: 'Wait for the reply to finish before switching.' });
      return;
    }
    if (typeof m.model === 'string' && MODELS.some((x) => x.id === m.model)) this.model = m.model;
    if (typeof m.fast === 'boolean') this.fast = m.fast;
    if (isReplyLang(m.chatLang)) this.chatLang = m.chatLang;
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

  // the daemon quits: claude stops and the history is written at once
  close(): Promise<void> {
    this.claude.stop();
    return this.persist(true);
  }

  private config(): ServerEvent {
    return { type: 'config', model: this.model, fast: this.fast, chatLang: this.chatLang, models: MODELS };
  }

  private persist(now = false): Promise<void> {
    if (this.history.length > KEEP) this.history = this.history.slice(-KEEP);
    return this.writer.persist(now);
  }

  private onDelta(text: string): void {
    this.firstDelta ||= Date.now();
    this.reply += text;
    this.broadcast({ type: 'delta', text });
  }

  private onTool(name: string): void {
    // the exchange's topic, after a reload too
    this.history.findLast((x) => x.role === 'user')?.tools?.push(name);
    this.broadcast({ type: 'tool', name });
  }

  private onResumeLost(): void {
    // claude's own copy of the saved conversation is gone: a new one starts and the message goes again
    this.session = randomUUID();
    this.turns = 0;
    this.conv = 0;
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
    if (text) this.history.push({ role: 'bmo', text, at: Date.now(), stats, cmds });
    this.persist();
    this.reply = '';
    this.busy = false;
    this.broadcast({ type: 'done', text, stats, cmds });
    this.approvals.cmds = [];
    this.touched();
  }
}

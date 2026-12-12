// The conversation: the timeline, the reply as it streams, and the settings a chat can change (brain, speed,
// reply language). A message goes in, the brain in use answers (another one of the failover chain if it fails
// and the chain is on), the turn's events go out to every chat. Which backend runs is the brains' business
// (providers/): here they all look the same.
import type { Cmd, Lang, Message, ModelRef, ServerEvent, Stats, Widget } from '../../shared/protocol.ts';
import { loadSkills } from '../../shared/skills.ts';
import type { Approvals } from './approvals.ts';
import { heyFace } from './hey.ts';
import { HistoryWriter, KEEP, type Saved } from './history.ts';
import { readImages } from './images.ts';
import { isReplyLang, systemPrompt } from './prompt.ts';
import { CLAUDE_MODELS } from './providers/catalog.ts';
import type { Brains } from './providers/hub.ts';
import { priceOf } from './providers/models-dev.ts';
import { isProvider, label, PROVIDER_DEFS } from './providers/registry.ts';
import { BrainError, type Picture, type TurnEnd } from './providers/types.ts';

// Tokens guessed from text when a server does not count them: about four characters each
const guessTokens = (chars: number) => Math.ceil(chars / 4);
// The errors the settings can fix: a button next to the message opens them
const FIXABLE = ['auth', 'model', 'down'];

export class Conversation {
  private history: Message[];
  private conv: number;
  private fast = false;
  private chatLang: Lang = 'fr';
  private busy = false;
  private reply = '';
  // the tools used this turn: a turn that acted is not given to another brain
  private acted = false;
  private firstDelta = 0;
  private sentAt = 0;
  // the previous greeting got the hey face
  private heyed = false;
  // the provider that answered last: another one starts from the conversation's text
  private lastBrain: string | null;
  private stopper: AbortController | null = null;
  // messages wait their turn: one reply at a time
  private queue: Promise<void> = Promise.resolve();
  private readonly brains: Brains;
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
      brains: Brains;
      historyFile?: string;
    },
  ) {
    this.history = saved?.history ?? [];
    this.conv = saved?.conv ?? 0;
    this.lastBrain = saved?.brain ?? (saved?.turns ? 'claude' : null);
    this.brains = deps.brains;
    this.broadcast = deps.broadcast;
    this.approvals = deps.approvals;
    this.touched = deps.touch;
    this.writer = new HistoryWriter(() => {
      const brains = this.brains.snapshot();
      const cli = (brains.claude ?? {}) as { session?: string; turns?: number };
      return {
        session: cli.session ?? '',
        turns: cli.turns ?? 0,
        conv: this.conv,
        history: this.history,
        ...(this.lastBrain ? { brain: this.lastBrain } : {}),
        brains,
      };
    }, deps.historyFile);
  }

  // the brains' saved state from a history file, the CLI's session of an older file included
  static savedBrains(saved: Saved | null): Record<string, unknown> {
    if (saved?.brains) return saved.brains;
    return saved?.turns ? { claude: { session: saved.session, turns: saved.turns } } : {};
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
  say(text: string, images: unknown = [], look?: unknown): Promise<void> {
    this.queue = this.queue
      .then(() => this.turn(text, images, look))
      .catch((e) => {
        this.busy = false;
        console.error(`bmo: turn failed: ${e?.stack ?? e}`);
        this.broadcast({ type: 'error', message: 'Something went wrong in BMO.' });
      });
    return this.queue;
  }

  // the chat's Stop on the reply: what came so far stays
  abort(): void {
    this.stopper?.abort();
  }

  reset(): void {
    this.stopper?.abort();
    this.brains.reset();
    this.history = [];
    this.reply = '';
    this.busy = false;
    this.lastBrain = null;
    this.conv = 0;
    this.broadcast({ type: 'history', messages: [] });
    this.persist();
  }

  // another brain, speed or reply language: the next message goes on with it
  set(m: Record<string, unknown>): void {
    if (this.busy) {
      this.broadcast({ type: 'error', message: 'Wait for the reply to finish before switching.' });
      return;
    }
    if (typeof m.model === 'string') {
      // a chat from before the providers names a model only: the subscription's, else the current provider's
      const p = isProvider(m.provider)
        ? m.provider
        : CLAUDE_MODELS.some((x) => x.id === m.model)
          ? 'claude'
          : this.brains.current().provider;
      this.brains.select(p, m.model);
    }
    if (typeof m.fast === 'boolean') this.fast = m.fast;
    if (isReplyLang(m.chatLang)) this.chatLang = m.chatLang;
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

  // the daemon quits: the brains stop and the history is written at once
  close(): Promise<void> {
    this.stopper?.abort();
    this.brains.close();
    return this.persist(true);
  }

  isBusy(): boolean {
    return this.busy;
  }

  config(): Extract<ServerEvent, { type: 'config' }> {
    const cur = this.brains.current();
    return {
      type: 'config',
      provider: cur.provider,
      model: cur.model,
      fast: this.fast,
      chatLang: this.chatLang,
      tools: this.brains.info(cur.provider, cur.model).tools !== false,
      models: this.brains.menu(),
      pins: this.brains.settings.pins,
      providers: this.brains.providers(),
      overrides: this.brains.overrides(),
      failover: this.brains.settings.failover,
    };
  }

  private persist(now = false): Promise<void> {
    if (this.history.length > KEEP) this.history = this.history.slice(-KEEP);
    return this.writer.persist(now);
  }

  private async turn(raw: string, images: unknown, look: unknown): Promise<void> {
    let text = raw.trim();
    const { blocks, skipped } = await readImages(images);
    for (const p of skipped) this.broadcast({ type: 'error', message: `Picture skipped: ${p}` });
    if (!text && !blocks.length) return;
    const first = this.brains.current();
    let pictures: Picture[] = blocks.map((b) => ({ mediaType: b.source.media_type, data: b.source.data }));
    // a model that reads text only gets the text, and the user knows why
    if (pictures.length && this.brains.vision(first.provider, first.model) === false) {
      this.broadcast({
        type: 'error',
        message: `${first.model} cannot see pictures: ${text ? 'only the text went' : 'nothing was sent'}. Pick a model that sees them in the menu.`,
      });
      pictures = [];
      if (!text) return;
    }
    const at = Date.now();
    const n = pictures.length;
    const shown = text + (n ? `${text ? ' ' : ''}[${n} image${n > 1 ? 's' : ''}]` : '');
    // the pictures by path, never inlined in the history file
    const paths = n ? (images as unknown[]).filter((p): p is string => typeof p === 'string') : [];
    const before = this.history.slice();
    this.history.push({ role: 'user', text: shown, at, tools: [], ...(n ? { images: paths } : {}) });
    this.persist();
    this.broadcast({ type: 'user', text: shown, at });
    const hey = heyFace(text, look, this.heyed);
    if (hey) this.heyed = hey.face;
    if (hey?.face) this.broadcast({ type: 'hey' });
    // nothing but a greeting: BMO's hey is the whole answer, the model is not asked
    if (hey?.only && !n) {
      this.history.push({ role: 'bmo', text: 'hey', at: Date.now() });
      this.persist();
      this.broadcast({ type: 'done', text: 'hey', cmds: [] });
      this.touched();
      return;
    }
    text ||= '';
    this.busy = true;
    this.reply = '';
    this.acted = false;
    this.approvals.cmds = [];
    this.sentAt = Date.now();
    this.firstDelta = 0;
    const stopper = new AbortController();
    this.stopper = stopper;
    this.touched();
    const f = this.brains.settings.failover;
    const chain: ModelRef[] = [first];
    if (f.on)
      for (const r of f.chain) if (!chain.some((c) => c.provider === r.provider && c.model === r.model)) chain.push(r);
    const failed: string[] = [];
    let last: BrainError | null = null;
    for (const ref of chain) {
      const { provider: p, model } = ref;
      if (!this.brains.ready(p)) {
        const d = PROVIDER_DEFS[p];
        last = new BrainError(
          'auth',
          d.needsKey
            ? `No ${d.name} key yet. Add it in Settings › Provider.`
            : `Set the ${d.name} URL in Settings › Provider.`,
        );
        failed.push(chain.length > 1 ? `${label(p, model)}: ${last.message}` : last.message);
        continue;
      }
      try {
        const shown = this.brains.info(p, model).tools;
        const tools = await this.brains.tools(p, model);
        // a local model just asked whether it takes tools: the menu's badge follows
        if (shown === null && ref === first) this.broadcast(this.config());
        const skills = tools ? await loadSkills() : [];
        const sees = this.brains.vision(p, model) !== false;
        const carry = this.lastBrain && this.lastBrain !== p ? before : null;
        const end = await this.brains.brain(p).run(
          {
            model,
            text,
            pictures: sees ? pictures : [],
            instructions: systemPrompt(this.chatLang, { tools, skills }),
            tools,
            fast: this.fast,
            carry,
            signal: stopper.signal,
          },
          { delta: (t) => this.onDelta(t), tool: (name) => this.onTool(name) },
        );
        this.lastBrain = p;
        this.finish(end, ref, failed.length ? label(p, model) : undefined, carry ?? this.history);
        return;
      } catch (e) {
        last = e instanceof BrainError ? e : new BrainError('server', String((e as Error)?.message ?? e));
        if (stopper.signal.aborted) {
          this.finish({ text: '', tokensIn: null, tokensOut: null, cost: null, window: 0 }, ref, undefined, before);
          return;
        }
        failed.push(chain.length > 1 ? `${label(p, model)}: ${last.message}` : last.message);
        // words already shown, or the PC already touched: it is not asked again elsewhere
        if (this.reply || this.acted) break;
      }
    }
    this.stopper = null;
    this.busy = false;
    this.reply = '';
    this.persist();
    this.broadcast({
      type: 'error',
      message: failed.join(' · ') || 'No brain answered.',
      ...(last && FIXABLE.includes(last.kind) ? { fix: 'settings' as const } : {}),
    });
    this.touched();
  }

  // Every word of every brain's reply passes here, in order: the one place to hook the reply's text
  private onDelta(text: string): void {
    this.firstDelta ||= Date.now();
    this.reply += text;
    this.broadcast({ type: 'delta', text });
  }

  private onTool(name: string): void {
    this.acted = true;
    // the exchange's topic, after a reload too
    this.history.findLast((x) => x.role === 'user')?.tools?.push(name);
    this.broadcast({ type: 'tool', name });
  }

  // the turn's end: its numbers, the reply kept with its commands. by: who answered, when failover picked it
  private finish(end: TurnEnd, ref: ModelRef, by: string | undefined, context: Message[]): void {
    if (end.warning) this.broadcast({ type: 'error', message: end.warning });
    const text = this.reply.trim() || end.text;
    const estimated = end.tokensIn === null || end.tokensOut === null;
    const tokensIn = end.tokensIn ?? guessTokens(context.reduce((n, m) => n + m.text.length, 0) + 2000);
    const tokensOut = end.tokensOut ?? guessTokens(text.length);
    const price = this.brains.price(ref.provider, ref.model);
    const cost =
      end.cost ??
      (price && !estimated
        ? priceOf(price, { in: tokensIn, out: tokensOut, cacheRead: end.cacheRead, cacheWrite: end.cacheWrite })
        : price && price.in === 0 && price.out === 0
          ? 0
          : null);
    this.conv += cost ?? 0;
    // from the first word when the words streamed, else the whole turn (a reply that came in one piece)
    let secs = (Date.now() - (this.firstDelta || this.sentAt)) / 1000;
    if (secs < 0.5) secs = (Date.now() - this.sentAt) / 1000;
    const stats: Stats = {
      in: tokensIn,
      out: tokensOut,
      cost: cost ?? 0,
      conv: this.conv,
      tps: secs > 0.05 ? Math.round(tokensOut / secs) : 0,
      ctx: tokensIn + tokensOut,
      window: end.window || this.brains.window(ref.provider, ref.model),
      ...(cost === null ? { unpriced: true } : {}),
      ...(estimated ? { estimated: true } : {}),
    };
    const cmds: Cmd[] = this.approvals.cmds;
    if (text) this.history.push({ role: 'bmo', text, at: Date.now(), stats, cmds, ...(by ? { by } : {}) });
    this.persist();
    this.reply = '';
    this.busy = false;
    this.stopper = null;
    this.broadcast({ type: 'done', text, stats, cmds, ...(by ? { by } : {}) });
    this.approvals.cmds = [];
    this.touched();
  }
}

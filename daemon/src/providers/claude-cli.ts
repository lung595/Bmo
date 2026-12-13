// The Claude subscription as a brain: the `claude` CLI (session.ts) keeps the conversation itself and resumes
// it by id; this turns its events into a turn's promise. A change of model, speed or prompt restarts the process
// on the same session; a conversation that went on with another brain starts a new session from its text.
import { randomUUID } from 'node:crypto';
import type { Message } from '../../../shared/protocol.ts';
import { MCP_SERVER } from '../config.ts';
import { ClaudeSession, claudeArgs, type SessionHandlers, type TurnResult } from '../session.ts';
import { type Brain, BrainError, type Turn, type TurnEnd, type TurnEvents } from './types.ts';

export type ClaudeSaved = { session: string; turns: number };
// What the brain needs of the claude process (tests give a fake)
export type Cli = Pick<ClaudeSession, 'write'> & { stop(): unknown } & Partial<Pick<ClaudeSession, 'warm'>>;
export type CliFactory = (args: () => string[], on: SessionHandlers) => Cli;

// Earlier messages as a block the model reads before the new one (the replies carry their action log)
export function transcript(carry: Message[]): string {
  const lines = carry
    .filter((m) => m.text)
    .slice(-40)
    .map((m) => `${m.role === 'user' ? 'User' : 'BMO'}: ${m.text}`);
  return lines.length ? `(Our conversation so far:\n${lines.join('\n')})\n\n` : '';
}

// the same session going on (--session-id then --resume) keeps the process; anything else restarts it
const key = (a: string[]) => JSON.stringify(a.map((x) => (x === '--resume' ? '--session-id' : x)));

type Running = {
  events: TurnEvents;
  text: string;
  resolve: (end: TurnEnd) => void;
  reject: (e: Error) => void;
};

export class ClaudeCliBrain implements Brain {
  private session: string;
  private turns: number;
  private args: string[] = [];
  // the line last sent, sent again if the saved session is gone
  private pending = '';
  private running: Running | null = null;
  // the turn that runs, for a session started again
  private lastTurn: Turn | null = null;
  // claude said the saved session is gone while warming: the next turn starts a new one
  private lost = false;
  private readonly cli: Cli;
  private readonly mcpServer: string;

  constructor(
    saved: Partial<ClaudeSaved> | null,
    mcpServer = MCP_SERVER,
    cli: CliFactory = (args, on) => new ClaudeSession(args, on),
  ) {
    this.mcpServer = mcpServer;
    this.session = saved?.turns && saved.session ? saved.session : randomUUID();
    this.turns = saved?.turns ?? 0;
    this.cli = cli(() => this.args, {
      delta: (text) => {
        if (!this.running) return;
        this.running.text += text;
        this.running.events.delta(text);
      },
      tool: (name, input, id) => this.running?.events.tool(name, input, id),
      toolEnd: (id, ok, output) => this.running?.events.toolEnd(id, ok, output),
      result: (r) => this.onResult(r),
      resumeLost: () => {
        // claude's own copy of the saved conversation is gone: a new one starts and the message goes again.
        // Warming (no turn) changes nothing yet, so the saved session stays as it was until a message uses it
        if (!this.running) {
          this.lost = true;
          return;
        }
        this.session = randomUUID();
        this.turns = 0;
        this.args = this.argsFor(this.lastTurn);
        this.cli.write(this.pending);
      },
      exit: (message) => this.end(null, new BrainError('down', message)),
    });
  }

  run(turn: Turn, events: TurnEvents): Promise<TurnEnd> {
    // stopped before it began (a Stop or a clear while the prompt was made): its abort event is gone, claude gets nothing
    if (turn.signal.aborted)
      return Promise.resolve({ text: '', tokensIn: null, tokensOut: null, cost: null, window: 0 });
    if (turn.carry || this.lost) {
      this.cli.stop();
      this.session = randomUUID();
      this.turns = 0;
      this.lost = false;
    }
    this.lastTurn = turn;
    const args = this.argsFor(turn);
    if (key(args) !== key(this.args)) this.cli.stop();
    this.args = args;
    const text = (turn.carry ? transcript(turn.carry) : '') + turn.text;
    const content = turn.pictures.length
      ? [
          ...turn.pictures.map((p) => ({
            type: 'image',
            source: { type: 'base64', media_type: p.mediaType, data: p.data },
          })),
          { type: 'text', text: text || 'Regarde.' },
        ]
      : text;
    this.pending = `${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n`;
    return new Promise<TurnEnd>((resolve, reject) => {
      this.running = { events, text: '', resolve, reject };
      turn.signal.addEventListener(
        'abort',
        () => {
          // the process dies with the reply; its session resumes at the next message
          this.cli.stop();
          this.turns++;
          this.end({ text: this.running?.text ?? '', tokensIn: null, tokensOut: null, cost: null, window: 0 });
        },
        { once: true },
      );
      this.cli.write(this.pending);
    });
  }

  // the Island opened: the process starts with what the next turn will send, so that turn finds it running (its
  // MCP servers up); a turn that runs is left alone
  warm(turn: Pick<Turn, 'model' | 'instructions' | 'fast'>): void {
    if (this.running) return;
    const args = this.argsFor(turn);
    if (key(args) !== key(this.args)) this.cli.stop();
    this.args = args;
    this.cli.warm?.();
  }

  // the Island closed: the process stops between turns; the session resumes at the next message
  cool(): void {
    if (!this.running) this.cli.stop();
  }

  // resolves once the old process is gone, so it writes no more to the old session's transcript
  async reset(): Promise<void> {
    const gone = this.cli.stop();
    this.session = randomUUID();
    this.turns = 0;
    this.lost = false;
    await gone;
  }

  // claude keeps its own copy of the session and cannot drop one exchange of it
  forget(_at: number): boolean {
    return false;
  }

  snapshot(): ClaudeSaved {
    return { session: this.session, turns: this.turns };
  }

  close(): void {
    this.cli.stop();
  }

  private argsFor(turn: Pick<Turn, 'model' | 'instructions' | 'fast'> | null): string[] {
    return claudeArgs(turn?.model ?? '', this.mcpServer, {
      session: this.session,
      resume: this.turns > 0,
      fast: turn?.fast,
      system: turn?.instructions,
    });
  }

  private onResult(r: TurnResult): void {
    // on an error the result is the CLI's own message ("You've hit your weekly limit…"), not a reply: only
    // words the model really wrote count, so a refused turn stays an error and the failover can take it
    const written = this.running?.text.trim() ?? '';
    const text = written || (r.isError ? '' : r.result);
    this.turns++;
    if (r.isError && !text) {
      const kind =
        r.status === 429 || /limit|quota|rate/i.test(r.error)
          ? 'quota'
          : r.status === 401 || r.status === 403 || /log ?in|auth|credential/i.test(r.error)
            ? 'auth'
            : 'server';
      this.end(null, new BrainError(kind, `Claude: ${r.error}`));
      return;
    }
    this.end({
      text,
      tokensIn: r.tokensIn,
      tokensOut: r.tokensOut,
      cost: r.cost,
      window: r.contextWindow,
      ...(r.isError ? { warning: r.error } : {}),
    });
  }

  private end(ok: TurnEnd | null, err?: Error): void {
    const run = this.running;
    this.running = null;
    if (!run) return;
    if (ok) run.resolve(ok);
    else run.reject(err ?? new Error('failed'));
  }
}

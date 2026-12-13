// The `claude -p` process in stream-json mode: one conversation, kept across messages, read event by event.
import { type ChildProcessByStdio, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import { resultText } from './action-log.ts';
import { BRAIN_DIR } from './config.ts';
import { named, onPath } from './names.ts';
import { systemPrompt } from './prompt.ts';

// session: the conversation's id; resume picks it up again (after a model or speed change) instead of starting it;
// system: the prompt (else BMO's own in that language)
export function claudeArgs(
  model: string,
  mcpServer: string,
  o: { session?: string; resume?: boolean; fast?: boolean; lang?: string; system?: string } = {},
): string[] {
  return [
    '-p',
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--setting-sources',
    '',
    '--disable-slash-commands',
    '--tools',
    '',
    ...(o.session ? [o.resume ? '--resume' : '--session-id', o.session] : ['--no-session-persistence']),
    ...(o.fast ? ['--effort', 'low'] : []),
    '--mcp-config',
    JSON.stringify({ mcpServers: { 'bmo-pc': { command: process.execPath, args: [mcpServer] } } }),
    '--strict-mcp-config',
    '--allowedTools',
    'mcp__bmo-pc',
    '--system-prompt',
    o.system ?? systemPrompt(o.lang),
    '--model',
    model,
  ];
}

// The environment claude runs in: the user's, without the claude.ai connectors the CLI fetches for a signed-in account
// (--strict-mcp-config leaves them on): bmo-pc is BMO's only MCP server
export const claudeEnv = (env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv => ({
  ...env,
  ENABLE_CLAUDEAI_MCP_SERVERS: 'false',
});

// The end of a turn, as claude reports it. cost: this turn's share of what the process has cost so far
export type TurnResult = {
  isError: boolean;
  // the API's HTTP status behind an error (429 when a limit is hit), 0 when none was given
  status: number;
  error: string;
  result: string;
  cost: number;
  tokensIn: number;
  tokensOut: number;
  contextWindow: number;
};

export type SessionHandlers = {
  delta(text: string): void;
  tool(name: string, input: unknown, id: string): void;
  // a tool's outcome, by its call's id (is_error: it failed or was refused)
  toolEnd(id: string, ok: boolean, output: string): void;
  result(r: TurnResult): void;
  // claude's own copy of the conversation to resume is gone
  resumeLost(): void;
  // the process ended without being asked to
  exit(message: string): void;
};

type Claude = ChildProcessByStdio<Writable, Readable, Readable>;

export class ClaudeSession {
  private proc: Claude | null = null;
  // the processes stopped and not gone yet: once they are, nothing more is written to their sessions' files
  private exiting: Promise<unknown> = Promise.resolve();
  // the cost the CLI reports adds up from its own start
  private lastTotal = 0;
  private readonly args: () => string[];
  private readonly on: SessionHandlers;

  constructor(args: () => string[], on: SessionHandlers) {
    this.args = args;
    this.on = on;
  }

  // a line of stream-json input; the process starts with the current arguments if it does not run
  write(line: string): void {
    this.proc ??= this.start();
    this.proc.stdin.write(line);
  }

  // the process starts now with the current arguments, before any message: it starts its MCP servers and waits
  warm(): void {
    this.proc ??= this.start();
  }

  // resolves once every process stopped is gone (killed after 3 s if it lingers)
  stop(): Promise<unknown> {
    const p = this.proc;
    this.proc = null;
    if (p && p.exitCode === null && p.signalCode === null) {
      this.exiting = Promise.all([
        this.exiting,
        new Promise<void>((done) => {
          const force = setTimeout(() => p.kill('SIGKILL'), 3000).unref();
          const gone = () => {
            clearTimeout(force);
            done();
          };
          p.once('exit', gone).once('error', gone);
        }),
      ]);
      p.kill();
    }
    return this.exiting;
  }

  private start(): Claude {
    // through a link named bmo-brain: the user's own claude keeps its name in the process list
    const p = spawn(named('bmo-brain', onPath('claude') ?? 'claude'), this.args(), {
      cwd: BRAIN_DIR,
      env: claudeEnv(),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.lastTotal = 0;
    let err = '';
    p.stdin.on('error', () => {});
    // no claude on PATH: no exit event, only this
    p.on('error', () => {
      if (this.proc !== p) return;
      this.proc = null;
      this.on.exit('The claude command is not installed or not on PATH.');
    });
    p.stderr.on('data', (d) => {
      err = (err + d).slice(-2000);
    });
    createInterface({ input: p.stdout }).on('line', (line) => this.read(p, line));
    p.on('exit', (code) => {
      if (this.proc !== p) return; // stopped on purpose
      this.proc = null;
      this.on.exit(`claude quit (${code}) ${err.trim().split('\n').pop()}`);
    });
    return p;
  }

  private read(p: Claude, line: string): void {
    if (this.proc !== p) return; // stopped: what it still prints belongs to no turn
    // biome-ignore lint/suspicious/noExplicitAny: claude's stream-json events, read field by field
    let ev: any;
    try {
      ev = JSON.parse(line);
    } catch {
      return;
    }
    if (ev.type === 'stream_event' && ev.event?.delta?.type === 'text_delta') this.on.delta(ev.event.delta.text);
    else if (ev.type === 'assistant') {
      for (const b of ev.message?.content ?? [])
        if (b.type === 'tool_use') this.on.tool(String(b.name).replace(/^mcp__bmo-pc__/, ''), b.input, String(b.id));
    } else if (ev.type === 'user' && Array.isArray(ev.message?.content)) {
      for (const b of ev.message.content)
        if (b.type === 'tool_result') this.on.toolEnd(String(b.tool_use_id), b.is_error !== true, resultText(b));
    } else if (ev.type === 'result' && ev.startup_failure_reason === 'resume_target_not_found') {
      this.proc = null;
      p.kill();
      this.on.resumeLost();
    } else if (ev.type === 'result') {
      const u = ev.usage ?? {};
      const total = Number(ev.total_cost_usd) || 0;
      const cost = Math.max(0, total - this.lastTotal);
      this.lastTotal = total;
      this.on.result({
        isError: !!ev.is_error,
        status: Number(ev.api_error_status) || 0,
        error: String(ev.result || ev.subtype),
        result: String(ev.result ?? ''),
        cost,
        tokensIn: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0),
        tokensOut: u.output_tokens || 0,
        contextWindow:
          (Object.values(ev.modelUsage ?? {})[0] as { contextWindow?: number } | undefined)?.contextWindow || 0,
      });
    }
  }
}

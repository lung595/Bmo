// A brain on the Vercel AI SDK: Anthropic, OpenAI, OpenRouter and the OpenAI-compatible servers on the PC. The
// daemon keeps the conversation's messages itself (tool calls included) and saves them, pictures left out, so a
// restart goes on like the CLI's --resume. The tools are bmo-pc's, through the MCP client (pc-tools.ts).
import { isStepCount, type ModelMessage, streamText, type ToolSet } from 'ai';
import type { Message } from '../../../shared/protocol.ts';
import { explain } from './errors.ts';
import { languageModel, type ProviderDef } from './registry.ts';
import { type Brain, BrainError, type Turn, type TurnEnd, type TurnEvents } from './types.ts';

export type AiSaved = { messages: ModelMessage[] };
export type Endpoint = { key: string; url: string };

// Steps of one turn (a step: the model speaks or calls tools); enough for a few rounds of tools
const MAX_STEPS = 25;
// Messages kept: older ones go, cut where a user message starts so no tool result loses its call
const KEEP = 120;
// What a saved tool result keeps
const SAVED_OUT = 4000;

// The earlier conversation as plain text messages, for a brain that did not see it
export function plainMessages(carry: Message[]): ModelMessage[] {
  return carry
    .filter((m) => m.text.trim())
    .map((m) => (m.role === 'user' ? { role: 'user', content: m.text } : { role: 'assistant', content: m.text }));
}

function trim(messages: ModelMessage[]): ModelMessage[] {
  if (messages.length <= KEEP) return messages;
  let i = messages.length - KEEP;
  while (i < messages.length && messages[i].role !== 'user') i++;
  return messages.slice(i);
}

// For the file: pictures become a word, long tool results their end
function forDisk(m: ModelMessage): ModelMessage {
  if (m.role === 'user' && Array.isArray(m.content))
    return {
      ...m,
      content: m.content.map((p) => (p.type === 'text' ? p : { type: 'text' as const, text: '[picture]' })),
    };
  if (m.role === 'tool')
    return {
      ...m,
      content: m.content.map((p) => {
        if (p.type !== 'tool-result') return p;
        const o = p.output;
        if ((o.type === 'text' || o.type === 'error-text') && o.value.length > SAVED_OUT)
          return { ...p, output: { ...o, value: o.value.slice(-SAVED_OUT) } };
        if (o.type === 'content' || o.type === 'json' || o.type === 'error-json') {
          const s = JSON.stringify(o.value);
          if (s.length > SAVED_OUT) return { ...p, output: { type: 'text' as const, value: s.slice(-SAVED_OUT) } };
        }
        return p;
      }),
    };
  return m;
}

export class AiSdkBrain implements Brain {
  private messages: ModelMessage[];
  private readonly def: ProviderDef;
  private readonly endpoint: () => Promise<Endpoint>;
  private readonly tools: () => Promise<ToolSet>;

  constructor(
    def: ProviderDef,
    deps: { endpoint: () => Promise<Endpoint>; tools: () => Promise<ToolSet> },
    saved?: Partial<AiSaved> | null,
  ) {
    this.def = def;
    this.endpoint = deps.endpoint;
    this.tools = deps.tools;
    this.messages = Array.isArray(saved?.messages) ? saved.messages : [];
  }

  async run(turn: Turn, events: TurnEvents): Promise<TurnEnd> {
    const { key, url } = await this.endpoint();
    const name = this.def.name;
    if (this.def.needsKey && !key) throw new BrainError('auth', `No ${name} key yet. Add it in Settings › Provider.`);
    if (!url) throw new BrainError('down', `Set the ${name} server URL in Settings › Provider.`);
    if (turn.carry) this.messages = plainMessages(turn.carry);
    const user: ModelMessage = turn.pictures.length
      ? {
          role: 'user',
          content: [
            ...turn.pictures.map((p) => ({ type: 'file' as const, mediaType: p.mediaType, data: p.data })),
            { type: 'text' as const, text: turn.text || 'Look.' },
          ],
        }
      : { role: 'user', content: turn.text };
    let tools: ToolSet | undefined;
    if (turn.tools)
      try {
        tools = await this.tools();
      } catch {
        // no hands this time; the reply still comes
      }
    let text = '';
    let aborted = false;
    let failed: unknown = null;
    let usage: { in?: number; out?: number; cacheRead?: number; cacheWrite?: number } = {};
    const result = streamText({
      model: languageModel(this.def.id, turn.model, key, url),
      instructions: turn.instructions,
      messages: [...this.messages, user],
      ...(tools ? { tools, stopWhen: isStepCount(MAX_STEPS) } : {}),
      abortSignal: turn.signal,
      maxRetries: 1,
      // read from the stream below; the SDK's own logging would put the request (the chat) in the daemon's log
      onError: () => {},
      ...(turn.fast && this.def.kind === 'api' ? { reasoning: 'low' as const } : {}),
    });
    try {
      for await (const part of result.stream) {
        if (part.type === 'text-delta') {
          text += part.text;
          events.delta(part.text);
        } else if (part.type === 'tool-call') events.tool(part.toolName);
        else if (part.type === 'error') {
          failed = part.error;
          break;
        } else if (part.type === 'abort') aborted = true;
        else if (part.type === 'finish') {
          const u = part.totalUsage;
          usage = {
            in: u.inputTokens,
            out: u.outputTokens,
            cacheRead: u.inputTokenDetails?.cacheReadTokens,
            cacheWrite: u.inputTokenDetails?.cacheWriteTokens,
          };
        }
      }
    } catch (e) {
      failed = e;
    }
    if (turn.signal.aborted) aborted = true;
    if (failed && !aborted) throw explain(failed, this.def, { url, model: turn.model, key });
    if (aborted) {
      this.messages = trim([...this.messages, user, ...(text ? [{ role: 'assistant' as const, content: text }] : [])]);
      return { text, tokensIn: null, tokensOut: null, cost: null, window: 0 };
    }
    const response = await Promise.resolve(result.response).catch(() => null);
    this.messages = trim([
      ...this.messages,
      user,
      ...(response?.messages ?? (text ? [{ role: 'assistant' as const, content: text }] : [])),
    ]);
    return {
      text,
      tokensIn: usage.in ?? null,
      tokensOut: usage.out ?? null,
      cacheRead: usage.cacheRead,
      cacheWrite: usage.cacheWrite,
      cost: null,
      window: 0,
    };
  }

  reset(): void {
    this.messages = [];
  }

  snapshot(): AiSaved {
    return { messages: this.messages.map(forDisk) };
  }

  close(): void {}
}

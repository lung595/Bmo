// BMO's hands for the AI SDK brains: the same bmo-pc MCP server claude runs, started by the daemon over stdio
// once and kept while it runs. Its risky tools ask through the daemon's socket, so the approvals are the same.
import { randomUUID } from 'node:crypto';
import type { MCPClient } from '@ai-sdk/mcp';
import type { ToolSet } from 'ai';
import { MCP_SERVER } from '../config.ts';

export class PcTools {
  private client: Promise<MCPClient> | null = null;
  private listed: Promise<ToolSet> | null = null;
  private readonly server: string;

  constructor(server = MCP_SERVER) {
    this.server = server;
  }

  // the tools by name (run_shell, volume...); a server that died is started again at the next call
  tools(): Promise<ToolSet> {
    this.listed ??= (async () => {
      if (!this.client) {
        // the MCP client is loaded at the first call: a daemon that never needs bmo-pc never loads it
        const [{ createMCPClient }, { StdioMCPTransport }] = await Promise.all([
          import('@ai-sdk/mcp'),
          import('@ai-sdk/mcp/mcp-stdio'),
        ]);
        const transport = new StdioMCPTransport({
          command: process.execPath,
          args: [this.server],
          // all of it: the tools need XDG_RUNTIME_DIR (the socket), WAYLAND_DISPLAY, NIRI_SOCKET...
          env: Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined)),
          stderr: 'ignore',
        });
        // only this client's end drops it: an old one closing late leaves a newer one be
        const gone = () => {
          if (this.client === mine) this.drop();
        };
        const mine = createMCPClient({ transport, onUncaughtError: gone });
        this.client = mine;
        await mine;
        // the client only marks itself closed when the server exits: drop it, so the next call starts one again
        const was = transport.onclose;
        transport.onclose = () => {
          was?.();
          gone();
        };
      }
      return (await this.client).tools() as Promise<ToolSet>;
    })().catch((e) => {
      this.drop();
      throw e;
    });
    return this.listed;
  }

  // One tool called by the daemon itself (a quick command): its text, ok false when it failed or was refused
  async call(name: string, args: Record<string, unknown>): Promise<{ ok: boolean; text: string }> {
    const tool = (await this.tools())[name];
    if (!tool?.execute) return { ok: false, text: `no tool ${name}` };
    // the ToolSet types each tool's input from its schema; this one is checked by the server
    const run = tool.execute as unknown as (
      input: unknown,
      o: { toolCallId: string; messages: [] },
    ) => Promise<unknown>;
    const r = (await run(args, { toolCallId: randomUUID(), messages: [] })) as {
      content?: { type?: string; text?: string }[];
      isError?: boolean;
    };
    return {
      ok: r?.isError !== true,
      text: (r?.content ?? [])
        .filter((c) => c.type === 'text')
        .map((c) => c.text ?? '')
        .join('\n'),
    };
  }

  close(): void {
    const c = this.client;
    this.drop();
    c?.then((x) => x.close()).catch(() => {});
  }

  private drop(): void {
    this.client = null;
    this.listed = null;
  }
}

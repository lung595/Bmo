// BMO's hands for the AI SDK brains: the same bmo-pc MCP server claude runs, started by the daemon over stdio
// once and kept while it runs. Its risky tools ask through the daemon's socket, so the approvals are the same.
import { createMCPClient, type MCPClient } from '@ai-sdk/mcp';
import { StdioMCPTransport } from '@ai-sdk/mcp/mcp-stdio';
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
      this.client ??= createMCPClient({
        transport: new StdioMCPTransport({
          command: process.execPath,
          args: [this.server],
          // all of it: the tools need XDG_RUNTIME_DIR (the socket), WAYLAND_DISPLAY, NIRI_SOCKET...
          env: Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined)),
          stderr: 'ignore',
        }),
        onUncaughtError: () => this.drop(),
      });
      return (await this.client).tools() as Promise<ToolSet>;
    })().catch((e) => {
      this.drop();
      throw e;
    });
    return this.listed;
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

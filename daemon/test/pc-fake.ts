// A tiny bmo-pc for the tests: ping answers pong, die ends the server as a crash would
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

const s = new McpServer({ name: 'fake-pc', version: '1' });
s.registerTool('ping', { description: 'pong' }, async () => ({ content: [{ type: 'text', text: 'pong' }] }));
s.registerTool('die', { description: 'exits' }, async () => {
  setTimeout(() => process.exit(1), 50);
  return { content: [{ type: 'text', text: 'bye' }] };
});
await s.connect(new StdioServerTransport());

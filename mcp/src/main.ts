// bmo-pc, the MCP server: stdio by default (claude runs it so); `--http <port>` serves it on localhost.
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { serveHttp } from './http.ts';
import { buildServer } from './server.ts';

process.title = 'bmo-pc'; // the process list shows BMO PC (daemon/src/names.ts)

const i = process.argv.indexOf('--http');
if (i > 0) await serveHttp(Number(process.argv[i + 1] || 7879));
else await buildServer().connect(new StdioServerTransport());

// bmo-pc, the MCP server: stdio by default (claude runs it so); `--http <port>` serves it on localhost.
import { enableCompileCache } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';

// V8 keeps what it compiled between starts; only the modules imported after this line use it, hence the dynamic
// imports below
enableCompileCache?.(join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'heybmo/compile'));

process.title = 'bmo-pc'; // the process list shows BMO PC (daemon/src/names.ts)

const i = process.argv.indexOf('--http');
// the HTTP server (hono) only for --http
if (i > 0) await (await import('./http.ts')).serveHttp(Number(process.argv[i + 1] || 7879));
else {
  const [{ StdioServerTransport }, { buildServer }] = await Promise.all([
    import('@modelcontextprotocol/sdk/server/stdio.js'),
    import('./server.ts'),
  ]);
  await buildServer().connect(new StdioServerTransport());
}

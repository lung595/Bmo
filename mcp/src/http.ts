// bmo-pc over Streamable HTTP, on 127.0.0.1 only, behind a bearer token.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { buildServer } from './server.ts';

// The token keeps browser pages and other users' processes off the HTTP port.
async function token(): Promise<string> {
  const f = join(homedir(), '.local/share/heybmo/mcp-token');
  const t = await readFile(f, 'utf8').catch(() => '');
  if (t.trim()) return t.trim();
  const n = randomBytes(24).toString('hex');
  await mkdir(dirname(f), { recursive: true });
  await writeFile(f, n + '\n', { mode: 0o600 });
  await chmod(f, 0o600);
  return n;
}

export async function serveHttp(port: number): Promise<void> {
  const want = Buffer.from('Bearer ' + (await token()));
  const srv = createServer(async (req, res) => {
    const host = req.headers.host ?? '';
    const auth = Buffer.from(req.headers.authorization ?? '');
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) {
      res.writeHead(403).end('bad host');
      return;
    } // DNS rebinding
    if (auth.length !== want.length || !timingSafeEqual(auth, want)) {
      res.writeHead(401).end('bad token');
      return;
    }
    if (req.url !== '/mcp') {
      res.writeHead(404).end();
      return;
    }
    const server = buildServer(); // stateless: one server per request
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      transport.close();
      server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res);
  });
  // the bound port: port 0 takes a free one
  srv.listen(port, '127.0.0.1', () =>
    console.error('bmo-pc on http://127.0.0.1:' + (srv.address() as AddressInfo).port + '/mcp'),
  );
}

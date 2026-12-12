// bmo-pc: an MCP server that lets any AI control this PC.
// stdio by default; `--http <port>` serves Streamable HTTP on 127.0.0.1 only, behind a bearer token.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { execFile } from 'node:child_process';
import { readFile, writeFile, readdir, mkdir, chmod } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createConnection } from 'node:net';
import { createInterface } from 'node:readline';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { homedir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { z } from 'zod';

const HOME = homedir();
const OUT_MAX = 20000; // characters of command output handed back to the model

type Run = { code: number; out: string };
export function run(cmd: string, args: string[], opts: { timeout?: number; cwd?: string; input?: string } = {}): Promise<Run> {
  return new Promise((done) => {
    const child = execFile(cmd, args, { timeout: opts.timeout ?? 15000, cwd: opts.cwd, maxBuffer: 8 << 20 }, (err, stdout, stderr) => {
      const out = (stdout + (stderr ? (stdout ? '\n' : '') + stderr : '')).trim();
      done({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, out: out || (err && !stdout && !stderr ? String(err.message) : out) });
    });
    if (opts.input !== undefined) child.stdin?.end(opts.input);
  });
}

const text = (s: string, isError = false) => ({ content: [{ type: 'text' as const, text: s.length > OUT_MAX ? s.slice(0, OUT_MAX) + '\n[… cut]' : s }], isError });
const ok = (r: Run) => text(r.out || (r.code === 0 ? 'ok' : 'failed'), r.code !== 0);

// Every risky tool asks the human first, whichever AI called it: a card in the Island through Bmo's daemon,
// or a desktop notification with Oui/Non buttons when the daemon does not run. No answer in 2 minutes is a no.
const SOCK = join(process.env.XDG_RUNTIME_DIR || '/tmp', 'bmo.sock');
export function askIsland(title: string, detail: string, ms = 120000): Promise<boolean | null> {
  return new Promise((done) => {
    const id = randomBytes(6).toString('hex');
    const c = createConnection(SOCK);
    const t = setTimeout(() => { c.destroy(); done(false); }, ms);
    c.once('error', () => { clearTimeout(t); done(null); }); // no daemon (null), or it went away (already false below)
    c.once('close', () => { clearTimeout(t); done(false); });
    c.once('connect', () => c.write(JSON.stringify({ type: 'ask', id, title, detail: detail.slice(0, 4000) }) + '\n'));
    createInterface({ input: c }).on('error', () => {}).on('line', (l) => {
      let m: any;
      try { m = JSON.parse(l); } catch { return; }
      if (m.type === 'answer' && m.id === id) { clearTimeout(t); done(m.yes === true); c.end(); }
    });
  });
}
export async function confirm(title: string, detail: string): Promise<boolean> {
  if (process.env.BMO_CONFIRM === 'yes') return true; // tests only
  if (process.env.BMO_CONFIRM === 'no') return false;
  const island = await askIsland(title, detail);
  if (island !== null) return island;
  const r = await run('notify-send', ['-a', 'Bmo', '-u', 'critical', '-t', '60000', '--wait',
    '--action=yes=Oui', '--action=no=Non', title, detail.slice(0, 600)], { timeout: 65000 });
  return r.out.split('\n').pop() === 'yes';
}
const refused = text("Refusé par l'utilisateur.", true);

// Desktop entries, for open_app: only ids found here can be launched.
async function desktopEntries(): Promise<{ id: string; name: string }[]> {
  const dirs = [join(HOME, '.local/share'), ...(process.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':'),
    join(HOME, '.local/share/flatpak/exports/share'), '/var/lib/flatpak/exports/share'].map((d) => join(d, 'applications'));
  const seen = new Map<string, { id: string; name: string }>();
  for (const dir of dirs) {
    const files = await readdir(dir).catch(() => [] as string[]);
    for (const f of files) {
      if (!f.endsWith('.desktop') || seen.has(f)) continue;
      const body = await readFile(join(dir, f), 'utf8').catch(() => '');
      const main = body.split(/^\[(?!Desktop Entry\])/m)[0];
      if (/^NoDisplay=true/m.test(main) || /^Hidden=true/m.test(main)) continue;
      const name = main.match(/^Name=(.*)$/m)?.[1];
      if (name) seen.set(f, { id: f.slice(0, -8), name });
    }
  }
  return [...seen.values()];
}

const expand = (p: string) => resolve(p.replace(/^~(?=\/|$)/, HOME));

export function buildServer(): McpServer {
  const s = new McpServer({ name: 'bmo-pc', version: '0.1.0' });

  s.registerTool('media_control', {
    description: 'Control the media player (MPRIS, through DMS): play, pause, toggle, next, previous, stop, or list players.',
    inputSchema: { action: z.enum(['play', 'pause', 'playPause', 'next', 'previous', 'stop', 'list']) },
  }, async ({ action }) => ok(await run('dms', ['ipc', 'call', 'mpris', action])));

  s.registerTool('volume', {
    description: 'System output volume: status, set (0-100), up or down by a step, or toggle mute.',
    inputSchema: { action: z.enum(['status', 'set', 'up', 'down', 'mute']), value: z.number().int().min(0).max(100).optional() },
  }, async ({ action, value }) => {
    const fn = { status: 'status', set: 'setvolume', up: 'increment', down: 'decrement', mute: 'mute' }[action];
    const args = action === 'set' ? [String(value ?? 50)] : action === 'up' || action === 'down' ? [String(value ?? 5)] : [];
    return ok(await run('dms', ['ipc', 'call', 'audio', fn, ...args]));
  });

  s.registerTool('list_apps', {
    description: 'List installed desktop apps (id and name), filtered by an optional search word. Use the id with open_app.',
    inputSchema: { query: z.string().optional() },
    annotations: { readOnlyHint: true },
  }, async ({ query }) => {
    const q = query?.toLowerCase();
    const apps = (await desktopEntries()).filter((a) => !q || a.name.toLowerCase().includes(q) || a.id.toLowerCase().includes(q));
    return text(apps.map((a) => a.id + '\t' + a.name).join('\n') || 'no app found');
  });

  s.registerTool('open_app', {
    description: 'Launch an installed app by its desktop id (from list_apps).',
    inputSchema: { id: z.string() },
  }, async ({ id }) => {
    if (!(await desktopEntries()).some((a) => a.id === id)) return text('unknown app id: ' + id + ' (use list_apps)', true);
    return ok(await run('gtk-launch', [id]));
  });

  s.registerTool('list_windows', {
    description: 'List open windows in niri: id, app id, title, workspace, focused.',
    annotations: { readOnlyHint: true },
  }, async () => {
    const r = await run('niri', ['msg', '--json', 'windows']);
    if (r.code !== 0) return ok(r);
    const wins = JSON.parse(r.out) as { id: number; app_id: string; title: string; workspace_id: number; is_focused: boolean }[];
    return text(wins.map((w) => [w.id, w.app_id, w.title, 'ws ' + w.workspace_id, w.is_focused ? 'focused' : ''].join('\t')).join('\n') || 'no window');
  });

  s.registerTool('focus_window', {
    description: 'Focus a niri window by its id (from list_windows).',
    inputSchema: { id: z.number().int() },
  }, async ({ id }) => ok(await run('niri', ['msg', 'action', 'focus-window', '--id', String(id)])));

  s.registerTool('bmo_act', {
    description: "Move Bmo's own body in the Island: spin around, jump, dance, wave, nod or shake his head, with a face (mood). Harmless, no approval needed.",
    inputSchema: { move: z.enum(['spin', 'jump', 'dance', 'wave', 'nod', 'shake']).optional(), mood: z.enum(['happy', 'surprised', 'tired', 'content', 'wink']).optional() },
  }, async ({ move, mood }) => new Promise((done) => {
    const c = createConnection(SOCK);
    c.once('error', () => done(text("L'Island de Bmo n'est pas lancée.", true)));
    c.once('connect', () => c.end(JSON.stringify({ type: 'act', move, mood }) + '\n', () => done(text('ok'))));
  }));

  s.registerTool('run_shell', {
    description: 'Run a bash command on the PC. The user must approve it first. 60 s limit.',
    inputSchema: { command: z.string(), cwd: z.string().optional() },
    annotations: { destructiveHint: true },
  }, async ({ command, cwd }) => {
    if (!(await confirm('Bmo veut lancer une commande', command))) return refused;
    return ok(await run('bash', ['-c', command], { timeout: 60000, cwd: cwd ? expand(cwd) : HOME }));
  });

  s.registerTool('read_file', {
    description: 'Read a text file. The user must approve it first.',
    inputSchema: { path: z.string() },
    annotations: { readOnlyHint: true },
  }, async ({ path }) => {
    const p = expand(path);
    if (!(await confirm('Bmo veut lire un fichier', p))) return refused;
    return readFile(p, 'utf8').then((t) => text(t), (e) => text(String(e.message), true));
  });

  s.registerTool('write_file', {
    description: 'Create or overwrite a text file. The user must approve it first.',
    inputSchema: { path: z.string(), content: z.string() },
    annotations: { destructiveHint: true },
  }, async ({ path, content }) => {
    const p = expand(path);
    if (!(await confirm('Bmo veut écrire un fichier', p + '\n' + content.length + ' caractères'))) return refused;
    return mkdir(dirname(p), { recursive: true }).then(() => writeFile(p, content)).then(() => text('written ' + p), (e) => text(String(e.message), true));
  });

  return s;
}

// The token keeps browser pages and other users' processes off the HTTP port.
async function token(): Promise<string> {
  const f = join(HOME, '.local/share/bmo/mcp-token');
  const t = await readFile(f, 'utf8').catch(() => '');
  if (t.trim()) return t.trim();
  const n = randomBytes(24).toString('hex');
  await mkdir(dirname(f), { recursive: true });
  await writeFile(f, n + '\n', { mode: 0o600 });
  await chmod(f, 0o600);
  return n;
}

async function serveHttp(port: number) {
  const want = Buffer.from('Bearer ' + (await token()));
  createServer(async (req, res) => {
    const host = req.headers.host ?? '';
    const auth = Buffer.from(req.headers.authorization ?? '');
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) { res.writeHead(403).end('bad host'); return; } // DNS rebinding
    if (auth.length !== want.length || !timingSafeEqual(auth, want)) { res.writeHead(401).end('bad token'); return; }
    if (req.url !== '/mcp') { res.writeHead(404).end(); return; }
    const server = buildServer(); // stateless: one server per request
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => { transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res);
  }).listen(port, '127.0.0.1', () => console.error('bmo-pc on http://127.0.0.1:' + port + '/mcp'));
}

if (import.meta.main) {
  const i = process.argv.indexOf('--http');
  if (i > 0) await serveHttp(Number(process.argv[i + 1] || 7879));
  else await buildServer().connect(new StdioServerTransport());
}

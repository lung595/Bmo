// Bmo's brain. `node bmo.ts --serve` runs the daemon; `node bmo.ts "texte"` asks it something and prints the reply;
// `node bmo.ts --start` only makes sure the daemon runs.
// The daemon keeps one `claude -p` session (stream-json) and talks JSON lines to clients over a Unix socket:
//   in:  {"type":"say","text":"…"} | {"type":"reset"}
//        {"type":"listen","on":true,"lang":"fr|en|auto"} | {"type":"listen","on":false} (then transcribe) | {"type":"listen","cancel":true}
//   out: {"type":"history","messages":[{role,text,at}]} on connect (at: ms since epoch), then user | delta | tool | done | error,
//        listen{on} | level{rms,peak} every 40 ms | warn{warn: "low"|"clip"|null} | heard{text}, sent to every client.
//   asking the human (the bmo-pc tools): in {"type":"ask","id","title","detail"} from the tool, relayed to every other
//        client (and to those that connect later) while it waits, and the Island is opened; in {"type":"answer","id","yes"}
//        from the Island goes back to the tool, and every client gets {"type":"answered","id"}.
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer, createConnection, type Socket } from 'node:net';
import { createInterface } from 'node:readline';
import { mkdir, rm, open } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { Mic, transcribe, type Warn } from './voice.ts';

export const SOCK = join(process.env.XDG_RUNTIME_DIR || '/tmp', 'bmo.sock');
// After 10 minutes without a message the daemon quits, so nothing runs at rest; the next message starts it again
const IDLE_MS = Number(process.env.BMO_IDLE_MS) || 10 * 60 * 1000;
const LOG = join(homedir(), '.local/state/bmo/daemon.log');
const CWD = join(homedir(), '.local/share/bmo/brain'); // empty dir: no project CLAUDE.md gets loaded

const PROMPT = `Tu es Bmo, la petite console vivante d'Adventure Time, qui habite l'Island du bureau de l'utilisateur (Linux, niri, Dux Modular Shell).
Tu parles français, avec la voix joyeuse et un peu naïve de Bmo, mais tu restes utile et précis.
Tes réponses s'affichent dans une petite bulle : une à trois phrases, pas de markdown lourd, pas de tableau.
Tu contrôles le PC avec les outils bmo-pc. Les outils shell et fichiers demandent l'accord de l'utilisateur ; si c'est refusé, ne réessaie pas.`;

type Msg = { role: 'user' | 'bmo'; text: string; at: number };

export function claudeArgs(model: string, mcpServer: string): string[] {
  return ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
    '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence', '--tools', '',
    '--mcp-config', JSON.stringify({ mcpServers: { 'bmo-pc': { command: process.execPath, args: [mcpServer] } } }),
    '--strict-mcp-config', '--allowedTools', 'mcp__bmo-pc', '--system-prompt', PROMPT, '--model', model];
}

async function serve() {
  const clients = new Set<Socket>();
  let history: Msg[] = [];
  let claude: ChildProcess | null = null;
  let reply = '';
  let idle: ReturnType<typeof setTimeout> | undefined;
  const mic = new Mic();
  let lang = 'fr';
  let warned: Warn = null;

  const send = (ev: object) => { const line = JSON.stringify(ev) + '\n'; for (const c of clients) c.write(line); };
  const stop = () => { claude?.kill(); claude = null; };
  const reset = () => { stop(); history = []; reply = ''; send({ type: 'history', messages: [] }); };
  const touch = () => { clearTimeout(idle); idle = setTimeout(quit, IDLE_MS); };

  function start(): ChildProcess {
    const model = process.env.BMO_MODEL || 'claude-opus-5-5';
    const p = spawn('claude', claudeArgs(model, join(import.meta.dirname, '../mcp/server.ts')), { cwd: CWD, stdio: ['pipe', 'pipe', 'pipe'] });
    let err = '';
    p.stderr!.on('data', (d) => { err = (err + d).slice(-2000); });
    createInterface({ input: p.stdout! }).on('line', (line) => {
      let ev: any;
      try { ev = JSON.parse(line); } catch { return; }
      if (ev.type === 'stream_event' && ev.event?.delta?.type === 'text_delta') { reply += ev.event.delta.text; send({ type: 'delta', text: ev.event.delta.text }); }
      else if (ev.type === 'assistant') for (const b of ev.message?.content ?? []) { if (b.type === 'tool_use') send({ type: 'tool', name: String(b.name).replace(/^mcp__bmo-pc__/, '') }); }
      else if (ev.type === 'result') {
        if (ev.is_error) send({ type: 'error', message: String(ev.result || ev.subtype) });
        const text = reply.trim() || String(ev.result ?? '');
        if (text) history.push({ role: 'bmo', text, at: Date.now() });
        reply = '';
        send({ type: 'done', text });
        touch();
      }
    });
    p.on('exit', (code) => {
      if (claude !== p) return; // stopped on purpose
      claude = null;
      send({ type: 'error', message: 'claude a quitté (' + code + ') ' + err.trim().split('\n').pop() });
    });
    return p;
  }

  function say(text: string) {
    text = text.trim();
    if (!text) return;
    const at = Date.now();
    history.push({ role: 'user', text, at });
    send({ type: 'user', text, at });
    claude ??= start();
    claude.stdin!.write(JSON.stringify({ type: 'user', message: { role: 'user', content: text } }) + '\n');
    touch();
  }

  // Space held in the Island: record, stream the level, then hand back the text for review
  function listen(m: any) {
    touch();
    if (m.cancel) { mic.cancel(); send({ type: 'listen', on: false }); return; }
    if (m.on) {
      if (mic.on) return;
      if (typeof m.lang === 'string') lang = m.lang;
      warned = null;
      send({ type: 'warn', warn: null });
      mic.start((l, w) => {
        send({ type: 'level', rms: +l.rms.toFixed(4), peak: +l.peak.toFixed(4) });
        if (w !== warned) { warned = w; send({ type: 'warn', warn: w }); }
      }, (msg) => { send({ type: 'listen', on: false }); send({ type: 'error', message: msg }); });
      send({ type: 'listen', on: true });
      return;
    }
    if (!mic.on) return;
    mic.stop().then((pcm) => {
      send({ type: 'listen', on: false });
      const w = mic.judge.end();
      if (w !== warned) { warned = w; send({ type: 'warn', warn: w }); }
      return transcribe(pcm, lang);
    }).then((text) => send({ type: 'heard', text }), (e) => send({ type: 'error', message: e.message }));
  }

  // a second daemon (two starts at once) leaves the first one its socket
  if (await new Promise((done) => createConnection(SOCK).once('connect', function () { this.end(); done(true); }).once('error', () => done(false)))) {
    console.error('bmo: already running');
    process.exit(0);
  }
  await mkdir(CWD, { recursive: true });
  await rm(SOCK, { force: true });
  const asks = new Map<string, { ev: object; from: Socket }>();
  const answer = (id: string, yes: boolean) => {
    const a = asks.get(id);
    if (!a) return;
    asks.delete(id);
    a.from.write(JSON.stringify({ type: 'answer', id, yes }) + '\n');
    send({ type: 'answered', id });
  };
  const server = createServer((c) => {
    clients.add(c);
    c.write(JSON.stringify({ type: 'history', messages: history }) + '\n');
    for (const a of asks.values()) c.write(JSON.stringify(a.ev) + '\n');
    const gone = () => { clients.delete(c); for (const [id, a] of asks) if (a.from === c) { asks.delete(id); send({ type: 'answered', id }); } };
    c.on('close', gone).on('error', gone);
    // a client that drops (ECONNRESET) must not take the daemon down
    createInterface({ input: c }).on('error', () => {}).on('line', (line) => {
      let m: any;
      try { m = JSON.parse(line); } catch { return; }
      if (m.type === 'say' && typeof m.text === 'string') say(m.text);
      else if (m.type === 'reset') reset();
      else if (m.type === 'listen') listen(m);
      else if (m.type === 'ask' && typeof m.id === 'string') {
        const ev = { type: 'ask', id: m.id, title: String(m.title), detail: String(m.detail) };
        asks.set(m.id, { ev, from: c });
        for (const o of clients) if (o !== c) o.write(JSON.stringify(ev) + '\n');
        // the card is in the Island: open it
        spawn('dms', ['ipc', 'call', 'bmo', 'show'], { stdio: 'ignore' }).on('error', () => {});
      } else if (m.type === 'answer' && typeof m.id === 'string') answer(m.id, m.yes === true);
    });
  });
  server.listen(SOCK, () => console.error('bmo listening on ' + SOCK));
  function quit() { stop(); mic.cancel(); server.close(); rm(SOCK, { force: true }).finally(() => process.exit(0)); }
  process.on('SIGTERM', quit).on('SIGINT', quit);
  touch();
}

// Connects to the daemon, starting it (detached, so it outlives this command and DMS) when nothing answers
export async function connect(): Promise<Socket> {
  const tryOnce = () => new Promise<Socket | null>((done) => {
    const c = createConnection(SOCK);
    c.once('connect', () => done(c)).once('error', () => done(null));
  });
  let c = await tryOnce();
  if (c) return c;
  await mkdir(join(LOG, '..'), { recursive: true });
  const log = await open(LOG, 'a');
  spawn(process.execPath, [import.meta.filename, '--serve'], { detached: true, stdio: ['ignore', log.fd, log.fd] }).unref();
  await log.close();
  for (let i = 0; i < 30 && !c; i++) { await new Promise((r) => setTimeout(r, 100)); c = await tryOnce(); }
  if (!c) throw new Error('bmo: le démon ne démarre pas, voir ' + LOG);
  return c;
}

async function ask(text: string) {
  const c = await connect();
  c.on('error', (e) => { console.error('bmo: ' + e.message); process.exit(1); });
  c.write(JSON.stringify({ type: 'say', text }) + '\n');
  let mine = false; // ignore the end of a turn that was already running
  createInterface({ input: c }).on('line', (line) => {
    const ev = JSON.parse(line);
    if (ev.type === 'user' && ev.text === text.trim()) mine = true;
    else if (!mine) return;
    else if (ev.type === 'delta') process.stdout.write(ev.text);
    else if (ev.type === 'tool') process.stderr.write('[' + ev.name + '] ');
    else if (ev.type === 'error') console.error('\nbmo: ' + ev.message);
    else if (ev.type === 'done') { process.stdout.write('\n'); c.end(); }
  });
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args[0] === '--serve') await serve();
  else if (args[0] === '--start') (await connect()).end(); // starts the daemon if needed, for the Island
  else if (args.length) ask(args.join(' '));
  else { console.error('usage: bmo --serve | bmo "texte"'); process.exit(2); }
}

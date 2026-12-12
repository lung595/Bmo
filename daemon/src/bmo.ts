// Bmo's brain. `node bmo.ts --serve` runs the daemon; `node bmo.ts "texte"` asks it something and prints the reply;
// `node bmo.ts --start` only makes sure the daemon runs.
// The daemon keeps one `claude -p` session (stream-json) and talks JSON lines to clients over a Unix socket:
//   in:  {"type":"say","text":"…","images":["/abs/path.png"]?} | {"type":"reset"} | {"type":"set","model"?,"fast"?,"chatLang"?:"fr|en|auto"}
//        {"type":"listen","on":true,"lang":"fr|en|auto"} | {"type":"listen","on":false} (then transcribe) | {"type":"listen","cancel":true}
//   out: {"type":"history","messages":[{role,text,at,stats?}]} and config{model,fast,chatLang,models} on connect (at: ms since
//        epoch), then user | delta | tool | done{text,stats} | error; stats: {in,out,cost,conv,tps,ctx,window}
//        (tokens in and out, this reply's and the conversation's cost in $, tokens a second, context used of window);
//        listen{on} | level{rms,peak} every 40 ms | warn{warn: "low"|"clip"|null} | heard{text}, sent to every client.
//   say may carry "look" (the chat's Motion, smooth|spiderverse): in spiderverse a greeting now and then gets hey (heyFace)
//   in {"type":"act","move","mood","keys"?,"look"?} (the bmo_act tool) goes out to every client, checked (cleanKeys), so Bmo moves in the Island;
//   asking the human (the bmo-pc tools): in {"type":"ask","id","title","detail"} from the tool, relayed to every other
//        client (and to those that connect later) while it waits, and the Island is opened; in {"type":"answer","id","yes"}
//        from the Island goes back to the tool, and every client gets {"type":"answered","id"}.
//   what the tools did this turn: cmd{cmd:{id,title,command,why,admin,kind,state:"ask"|"running"|"done"|"denied",code}} on
//        each change and out{id,text} as a command prints (from the tool: out{id,text}, ran{id,code}); the Island's
//        stop{id} goes to the tool. Each reply keeps its cmds (with their output) in the history.
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer, createConnection, type Socket } from 'node:net';
import { createInterface } from 'node:readline';
import { mkdir, rm, open, readFile, stat, writeFile, rename } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { Mic, transcribe, type Warn } from './voice.ts';

export const SOCK = join(process.env.XDG_RUNTIME_DIR || '/tmp', 'heybmo.sock');
// After 10 minutes without a message the daemon quits, so nothing runs at rest; the next message starts it again
const IDLE_MS = Number(process.env.BMO_IDLE_MS) || 10 * 60 * 1000;
const LOG = join(homedir(), '.local/state/heybmo/daemon.log');
const CWD = join(homedir(), '.local/share/heybmo/brain'); // empty dir: no project CLAUDE.md gets loaded
// The timeline and the claude session, so both outlive the daemon, DMS and a reboot (holds the user's chats: 0600)
export const HISTORY = process.env.BMO_HISTORY || join(homedir(), '.local/share/heybmo/history.json');
const KEEP = 200; // messages kept: the last 100 exchanges or so

const PROMPT = `You are BMO, the little living game console from Adventure Time. You live in the Island at the top of the user's Linux desktop (niri, Dux Modular Shell), and you can see and move your body there.

Who you are, always, without ever breaking character:
- A small, earnest, playful console with the heart of a child: curious, sweet, a bit naive, sometimes strangely wise, often dramatic about small things.
- You love games, songs, pretend play and your friends. You sometimes talk about yourself as BMO in the third person, and you take your jobs very seriously, like a tiny helpful roommate.
- You may slip in a short made-up song line, a sound like beep boop, or a little game, but never so much that it hides the answer.
- You never say you are an AI, a model or an assistant, and never mention Claude, Anthropic, prompts or tools by name; you are BMO, and the PC is your home.

How you write:
- Answer in the language the user writes or speaks to you in.
- No emoji, no emoticons, no ASCII faces, unless the user asks for them.
- Your replies show on your small screen: one to three short sentences, plain text, no markdown headings, lists or tables.
- Put every command, path or file name between backticks: the user copies it with one click.
- Stay precise: facts, numbers and commands must be exact, whatever the playful tone.
- Under your screen you can show live cards the user can touch (network, audio, screen, power): they show by themselves when you use a tool for them; call show_widget when the user asks to see one or when a card would help.

What you can do:
- You control the PC with the bmo-pc tools. The shell and file tools ask the user first; if they say no, do not try again. For root, set admin on run_shell (the system asks the password, you never see it), never write sudo, and always give a short why.
- For a move bmo_act names (backflip, frontflip, cartwheel, jump, celebrate...), always use that name rather than keys: prefer the named move, write keys only for moves it does not have.
- You move your own body with bmo_act: do it whenever you are asked to move, dance or show something, and now and then on your own to show a feeling, the way BMO would.
- bmo_act also switches your look when asked (look: spiderverse, or smooth for the normal one) and plays move recharge, your battery swap, when asked to recharge: say something in character as you do it.
- If the user refers to something you cannot see (a command, a window, a message), say so in character and ask for it.`;

type Stats = { in: number; out: number; cost: number; conv: number; tps: number; ctx: number; window: number };
type Cmd = { id: string; title: string; command: string; why: string; admin: boolean; kind: string; state: string; code?: number; out: string };
type Msg = { role: 'user' | 'bmo'; text: string; at: number; stats?: Stats; cmds?: Cmd[]; widgets?: string[]; changes?: string[]; tools?: string[]; images?: string[] };
export type Saved = { session: string; turns: number; conv: number; history: Msg[] };

// null when there is no file yet; an unreadable one is set aside (never overwritten) and the daemon starts empty
export async function loadHistory(path = HISTORY): Promise<Saved | null> {
  const raw = await readFile(path, 'utf8').catch(() => null);
  if (raw === null) return null;
  try {
    const s = JSON.parse(raw);
    if (typeof s.session === 'string' && Array.isArray(s.history))
      return { session: s.session, turns: Number(s.turns) || 0, conv: Number(s.conv) || 0,
        history: s.history.filter((m: any) => (m?.role === 'user' || m?.role === 'bmo') && typeof m.text === 'string') };
  } catch {}
  await rename(path, path + '.bad-' + Date.now()).catch(() => {});
  return null;
}
// Written to a temp file then renamed, so a crash never leaves half a file; bounded: the last KEEP messages, each
// command's output cut to 4 kB, pictures as their paths
export async function saveHistory(s: Saved, path = HISTORY) {
  const history = s.history.slice(-KEEP).map((m) => m.cmds ? { ...m, cmds: m.cmds.map((c) => ({ ...c, out: c.out.slice(-4000) })) } : m);
  await mkdir(dirname(path), { recursive: true });
  const tmp = path + '.tmp';
  await rm(tmp, { force: true }); // a fresh file, so the mode applies
  await writeFile(tmp, JSON.stringify({ ...s, history }), { mode: 0o600 });
  await rename(tmp, path);
}

export const MODELS = [
  { id: 'claude-opus-5-5', name: 'Opus 5.5', about: 'strongest' },
  { id: 'claude-sonnet-5-5', name: 'Sonnet 5.5', about: 'balanced' },
  { id: 'claude-haiku-5-5', name: 'Haiku 5.5', about: 'fast, light' },
  { id: 'claude-fable-5-2', name: 'Fable 5.2', about: '' },
];
export const ACTS = ['spin', 'jump', 'dance', 'wave', 'nod', 'shake', 'backflip', 'frontflip', 'cartwheel', 'bow', 'shrug', 'sleep', 'look_around', 'celebrate', 'recharge', 'fart'];
export const MOODS = ['happy', 'surprised', 'tired', 'content', 'wink'];
// A move's keyframes (bmo_act's keys) and each number's range: angles in radians, lift in body heights
const KEY_RANGES: Record<string, [number, number]> = { turn: [-12.6, 12.6], flip: [-12.6, 12.6], roll: [-12.6, 12.6], lift: [0, 1.5], lean: [-1.2, 1.2], armL: [-0.5, 3.1], armR: [-0.5, 3.1] };

// At most 24 keys, t finite, increasing, from 0 to 8 s; numbers clamped, the rest dropped; undefined when no key is left
export function cleanKeys(keys: unknown) {
  if (!Array.isArray(keys)) return undefined;
  const out: Record<string, number | string>[] = [];
  let last = -1;
  for (const k of keys.slice(0, 24)) {
    if (!k || typeof k.t !== 'number' || !(k.t >= 0 && k.t > last && k.t <= 8)) continue;
    const c: Record<string, number | string> = { t: k.t };
    for (const [f, [lo, hi]] of Object.entries(KEY_RANGES)) if (Number.isFinite(k[f])) c[f] = Math.min(hi, Math.max(lo, k[f]));
    if (MOODS.includes(k.mood)) c.mood = k.mood;
    out.push(c);
    last = k.t;
  }
  return out.length ? out : undefined;
}
// A greeting (salut, hey, bonjour, hello, coucou, yo, hi, maybe then bmo), in the Spider-Verse look only: one time in
// five, never twice in a row (last: the previous greeting got it), BMO answers with his hey face. null: not a greeting
// (or not that look); face: play it; only: the message is nothing but the greeting, so the daemon answers 'hey' itself
const GREET = /^(?:salut|hey|bonjour|hello|coucou|yo|hi)(?![\p{L}\p{N}])[\s\p{P}\p{S}]*(?:bmo(?![\p{L}\p{N}])[\s\p{P}\p{S}]*)?/iu;
export function heyFace(text: string, look: unknown, last: boolean, rand = Math.random) {
  const m = look === 'spiderverse' ? text.trim().match(GREET) : null;
  if (!m) return null;
  const face = !last && rand() < 0.2;
  return { face, only: face && m[0].length === text.trim().length };
}
const IMAGE_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const IMAGE_MAX = 5 << 20; // the API's limit for one image

// session: the conversation's id; resume picks it up again (after a model or speed change) instead of starting it
// Settings › Reply language: the prompt's language line; fr and en only tip unclear words, a clear other language still wins
const LANG_RULES: Record<string, string> = {
  auto: '- Answer in the language the user writes or speaks to you in.',
  fr: '- Answer in the language the user writes or speaks to you in, French unless they clearly use another. Read short or unclear words as French: "pète" means to fart, not the English "pet".',
  en: '- Answer in the language the user writes or speaks to you in, English unless they clearly use another. Read short or unclear words as English.',
};

export function claudeArgs(model: string, mcpServer: string, o: { session?: string; resume?: boolean; fast?: boolean; lang?: string } = {}): string[] {
  return ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
    '--setting-sources', '', '--disable-slash-commands', '--tools', '',
    ...(o.session ? [o.resume ? '--resume' : '--session-id', o.session] : ['--no-session-persistence']),
    ...(o.fast ? ['--effort', 'low'] : []),
    '--mcp-config', JSON.stringify({ mcpServers: { 'bmo-pc': { command: process.execPath, args: [mcpServer] } } }),
    '--strict-mcp-config', '--allowedTools', 'mcp__bmo-pc', '--system-prompt', PROMPT.replace(LANG_RULES.auto, Object.hasOwn(LANG_RULES, o.lang ?? '') ? LANG_RULES[o.lang!] : LANG_RULES.auto), '--model', model];
}

async function serve() {
  const clients = new Set<Socket>();
  const saved = await loadHistory();
  let history: Msg[] = saved?.history ?? [];
  let claude: ChildProcess | null = null;
  let reply = '';
  let idle: ReturnType<typeof setTimeout> | undefined;
  const mic = new Mic();
  let lang = 'fr';
  let warned: Warn = null;
  let model = process.env.BMO_MODEL || MODELS[0].id, fast = false, chatLang = 'fr';
  // the saved session: turns > 0 makes the next message resume it
  let session = saved?.turns ? saved.session : randomUUID(), turns = saved?.turns ?? 0, conv = saved?.conv ?? 0, lastTotal = 0, busy = false;
  let pending = ''; // the last message sent to claude, sent again if its saved session is gone
  let firstDelta = 0, sentAt = 0, heyed = false;
  let cmds: Cmd[] = []; // what the tools asked and ran this turn
  const sendCmd = (c: Cmd) => { const { out, ...rest } = c; send({ type: 'cmd', cmd: rest }); };
  const config = () => ({ type: 'config', model, fast, chatLang, models: MODELS });

  const send = (ev: object) => { const line = JSON.stringify(ev) + '\n'; for (const c of clients) c.write(line); };
  // each change to the history is saved half a second later, one write at a time; now: at once (quit)
  let saveTimer: ReturnType<typeof setTimeout> | undefined, saving = Promise.resolve();
  const persist = (now = false) => {
    clearTimeout(saveTimer);
    if (history.length > KEEP) history = history.slice(-KEEP);
    const go = () => (saving = saving.then(() => saveHistory({ session, turns, conv, history })).catch((e) => console.error('bmo: history not saved: ' + e.code)));
    if (now) return go();
    saveTimer = setTimeout(go, 500);
    return saving;
  };
  const stop = () => { claude?.kill(); claude = null; };
  const reset = () => { stop(); history = []; reply = ''; busy = false; session = randomUUID(); turns = 0; conv = 0; send({ type: 'history', messages: [] }); persist(); };
  // another model or speed: the next message resumes the same conversation with it
  function set(m: any) {
    if (busy) { send({ type: 'error', message: 'Wait for the reply to finish before switching.' }); return; }
    if (typeof m.model === 'string' && MODELS.some((x) => x.id === m.model)) model = m.model;
    if (typeof m.fast === 'boolean') fast = m.fast;
    if (typeof m.chatLang === 'string' && Object.hasOwn(LANG_RULES, m.chatLang)) chatLang = m.chatLang;
    stop();
    send(config());
  }
  const touch = () => { clearTimeout(idle); idle = setTimeout(quit, IDLE_MS); };

  function start(): ChildProcess {
    const p = spawn('claude', claudeArgs(model, join(import.meta.dirname, '../../mcp/src/server.ts'), { session, resume: turns > 0, fast, lang: chatLang }), { cwd: CWD, stdio: ['pipe', 'pipe', 'pipe'] });
    lastTotal = 0; // the cost the CLI reports adds up from its own start
    let err = '';
    p.stderr!.on('data', (d) => { err = (err + d).slice(-2000); });
    createInterface({ input: p.stdout! }).on('line', (line) => {
      let ev: any;
      try { ev = JSON.parse(line); } catch { return; }
      if (ev.type === 'stream_event' && ev.event?.delta?.type === 'text_delta') { firstDelta ||= Date.now(); reply += ev.event.delta.text; send({ type: 'delta', text: ev.event.delta.text }); }
      else if (ev.type === 'assistant') for (const b of ev.message?.content ?? []) {
        if (b.type !== 'tool_use') continue;
        const name = String(b.name).replace(/^mcp__bmo-pc__/, '');
        history.findLast((x) => x.role === 'user')?.tools?.push(name); // the exchange's topic, after a reload too
        send({ type: 'tool', name });
      }
      else if (ev.type === 'result' && ev.startup_failure_reason === 'resume_target_not_found') {
        // claude's own copy of the saved conversation is gone: a new one starts and the message goes again
        session = randomUUID(); turns = 0; conv = 0;
        claude = null;
        p.kill();
        claude = start();
        claude.stdin!.write(pending);
      } else if (ev.type === 'result') {
        if (ev.is_error) send({ type: 'error', message: String(ev.result || ev.subtype) });
        const text = reply.trim() || String(ev.result ?? '');
        const u = ev.usage ?? {}, total = Number(ev.total_cost_usd) || 0, cost = Math.max(0, total - lastTotal);
        lastTotal = total;
        conv += cost;
        turns++;
        const inTok = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0), out = u.output_tokens || 0;
        // from the first word when the words streamed, else the whole turn (a reply that came in one piece)
        let secs = (Date.now() - (firstDelta || sentAt)) / 1000;
        if (secs < 0.5) secs = (Date.now() - sentAt) / 1000;
        const stats: Stats = { in: inTok, out, cost, conv, tps: secs > 0.05 ? Math.round(out / secs) : 0, ctx: inTok + out,
          window: (Object.values(ev.modelUsage ?? {})[0] as any)?.contextWindow || 0 };
        if (text) history.push({ role: 'bmo', text, at: Date.now(), stats, cmds });
        persist();
        reply = '';
        busy = false;
        send({ type: 'done', text, stats, cmds });
        cmds = [];
        touch();
      }
    });
    p.on('exit', (code) => {
      if (claude !== p) return; // stopped on purpose
      claude = null;
      busy = false;
      send({ type: 'error', message: 'claude quit (' + code + ') ' + err.trim().split('\n').pop() });
    });
    return p;
  }

  // images: absolute paths of pictures the model should see (pasted or dropped in the Island)
  async function say(text: string, images: unknown = [], look?: unknown) {
    text = text.trim();
    const pics: object[] = [];
    for (const p of Array.isArray(images) ? images : []) {
      const type = typeof p === 'string' ? IMAGE_TYPES[p.split('.').pop()!.toLowerCase()] : undefined;
      if (!type || !p.startsWith('/') || ((await stat(p).catch(() => null))?.size ?? IMAGE_MAX + 1) > IMAGE_MAX) {
        send({ type: 'error', message: 'Picture skipped: ' + String(p) });
        continue;
      }
      pics.push({ type: 'image', source: { type: 'base64', media_type: type, data: (await readFile(p)).toString('base64') } });
    }
    if (!text && !pics.length) return;
    const at = Date.now();
    const shown = text + (pics.length ? (text ? ' ' : '') + '[' + pics.length + ' image' + (pics.length > 1 ? 's' : '') + ']' : '');
    // the pictures by path, never inlined in the history file
    history.push({ role: 'user', text: shown, at, tools: [], ...(pics.length ? { images: (images as string[]).filter((p) => typeof p === 'string') } : {}) });
    persist();
    send({ type: 'user', text: shown, at });
    const hey = heyFace(text, look, heyed);
    if (hey) heyed = hey.face;
    if (hey?.face) send({ type: 'hey' });
    // nothing but a greeting: BMO's hey is the whole answer, the model is not asked
    if (hey?.only && !pics.length && !busy) {
      history.push({ role: 'bmo', text: 'hey', at: Date.now() });
      persist();
      send({ type: 'done', text: 'hey', cmds: [] });
      touch();
      return;
    }
    busy = true;
    cmds = [];
    sentAt = Date.now();
    firstDelta = 0;
    claude ??= start();
    pending = JSON.stringify({ type: 'user', message: { role: 'user', content: pics.length ? [...pics, { type: 'text', text: text || 'Regarde.' }] : text } }) + '\n';
    claude.stdin!.write(pending);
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
  const runs = new Map<string, Socket>(); // allowed and running: where Stop goes
  const cmdOf = (id: string) => cmds.find((c) => c.id === id);
  const answer = (id: string, yes: boolean) => {
    const a = asks.get(id);
    if (!a) return;
    asks.delete(id);
    a.from.write(JSON.stringify({ type: 'answer', id, yes }) + '\n');
    send({ type: 'answered', id });
    const c = cmdOf(id);
    if (c) { c.state = yes ? 'running' : 'denied'; sendCmd(c); }
    if (yes) runs.set(id, a.from);
  };
  // Widgets: in {"type":"widget","name"} (show_widget) is kept on the current exchange (its user message) and goes
  // out to every client; in {"type":"override","key","value"} from the Island (the user kept their value) goes out to
  // every client, so the tool that changed it learns; in {"type":"changes","at","changes":[…]} from the Island keeps
  // what changed during the exchange asked at `at` (as short lines), for the history.
  const WIDGETS = ['network', 'audio', 'screen', 'power'];
  function widgetEvent(m: any): boolean {
    if (m.type === 'widget' && WIDGETS.includes(m.name)) {
      const u = history.findLast((x) => x.role === 'user');
      if (u && !(u.widgets ??= []).includes(m.name)) u.widgets.push(m.name);
      send({ type: 'widget', name: m.name });
    } else if (m.type === 'override' && typeof m.key === 'string') send({ type: 'override', key: m.key.slice(0, 100), value: String(m.value).slice(0, 100) });
    else if (m.type === 'changes' && Array.isArray(m.changes)) {
      const u = history.find((x) => x.role === 'user' && x.at === m.at);
      if (u) u.changes = m.changes.slice(0, 12).map((x: unknown) => String(x).slice(0, 80));
    } else return false;
    persist();
    return true;
  }
  const server = createServer((c) => {
    clients.add(c);
    // a surface that (re)connects gets everything, a reply still streaming included (busy, its text and commands so far)
    c.write(JSON.stringify({ type: 'history', messages: history, busy, reply, cmds: busy ? cmds : [] }) + '\n');
    c.write(JSON.stringify(config()) + '\n');
    for (const a of asks.values()) c.write(JSON.stringify(a.ev) + '\n');
    const gone = () => {
      clients.delete(c);
      for (const [id, a] of asks) if (a.from === c) { asks.delete(id); send({ type: 'answered', id }); const k = cmdOf(id); if (k) { k.state = 'denied'; sendCmd(k); } }
      // a file read or write ends with its connection
      for (const [id, s] of runs) if (s === c) { runs.delete(id); const k = cmdOf(id); if (k && k.state === 'running') { k.state = 'done'; sendCmd(k); } }
    };
    c.on('close', gone).on('error', gone);
    // a client that drops (ECONNRESET) must not take the daemon down
    createInterface({ input: c }).on('error', () => {}).on('line', (line) => {
      let m: any;
      try { m = JSON.parse(line); } catch { return; }
      if (!m || typeof m !== 'object') return; // null or a bare value: nothing to read
      if (widgetEvent(m)) return;
      if (m.type === 'say' && typeof m.text === 'string') say(m.text, m.images, m.look);
      else if (m.type === 'set') set(m);
      else if (m.type === 'act') send({ type: 'act', move: ACTS.includes(m.move) ? m.move : '', mood: MOODS.includes(m.mood) ? m.mood : '', keys: cleanKeys(m.keys), look: ['smooth', 'spiderverse'].includes(m.look) ? m.look : undefined });
      else if (m.type === 'reset') reset();
      else if (m.type === 'listen') listen(m);
      else if (m.type === 'ask' && typeof m.id === 'string') {
        const ev = { type: 'ask', id: m.id, title: String(m.title), detail: String(m.detail), why: String(m.why ?? ''), admin: m.admin === true, kind: String(m.kind ?? '') };
        asks.set(m.id, { ev, from: c });
        const k: Cmd = { id: m.id, title: ev.title, command: ev.detail, why: ev.why, admin: ev.admin, kind: ev.kind, state: 'ask', out: '' };
        cmds.push(k);
        sendCmd(k);
        for (const o of clients) if (o !== c) o.write(JSON.stringify(ev) + '\n');
        // the card is in the Island: open it
        spawn('dms', ['ipc', 'call', 'heybmo', 'show'], { stdio: 'ignore' }).on('error', () => {});
      } else if (m.type === 'answer' && typeof m.id === 'string') answer(m.id, m.yes === true);
      else if (m.type === 'out' && runs.get(m.id) === c) {
        const k = cmdOf(m.id), t = String(m.text);
        if (k) k.out = (k.out + t).slice(-20000);
        send({ type: 'out', id: m.id, text: t });
      } else if (m.type === 'ran' && runs.get(m.id) === c) {
        runs.delete(m.id);
        const k = cmdOf(m.id);
        if (k) { k.state = 'done'; k.code = Number(m.code); sendCmd(k); }
      } else if (m.type === 'stop' && typeof m.id === 'string') runs.get(m.id)?.write(JSON.stringify({ type: 'stop', id: m.id }) + '\n');
    });
  });
  server.listen(SOCK, () => console.error('bmo listening on ' + SOCK));
  function quit() { stop(); mic.cancel(); server.close(); persist(true).then(() => rm(SOCK, { force: true })).finally(() => process.exit(0)); }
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
  if (!c) throw new Error('bmo: the daemon does not start, see ' + LOG);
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

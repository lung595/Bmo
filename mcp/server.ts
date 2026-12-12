// bmo-pc: an MCP server that lets any AI control this PC.
// stdio by default; `--http <port>` serves Streamable HTTP on 127.0.0.1 only, behind a bearer token.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { execFile, spawn } from 'node:child_process';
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
const SOCK = join(process.env.XDG_RUNTIME_DIR || '/tmp', 'heybmo.sock');
// One talk with the Island for a tool call: ask (the card shows the command, why, admin or not), then
// stream what it prints; the Island's Stop comes back here. null: no daemon runs.
type Island = { ask(): Promise<boolean>; out(t: string): void; done(code: number): void; onStop(f: () => void): void; close(): void };
export function openIsland(card: { title: string; detail: string; why?: string; admin?: boolean; kind?: string }, ms = 120000): Promise<Island | null> {
  return new Promise((res) => {
    const id = randomBytes(6).toString('hex');
    const c = createConnection(SOCK);
    let answer: ((yes: boolean) => void) | null = null, stop = () => {};
    const say = (o: object) => { if (!c.destroyed) c.write(JSON.stringify({ ...o, id }) + '\n'); };
    c.once('error', () => { res(null); answer?.(false); });
    c.once('close', () => answer?.(false)); // the daemon went away: no
    createInterface({ input: c }).on('error', () => {}).on('line', (l) => {
      let m: any;
      try { m = JSON.parse(l); } catch { return; }
      if (m.id !== id) return;
      if (m.type === 'answer') { const a = answer; answer = null; a?.(m.yes === true); }
      else if (m.type === 'stop') stop();
    });
    c.once('connect', () => res({
      ask: () => new Promise((r) => {
        const t = setTimeout(() => { answer = null; r(false); }, ms);
        answer = (y) => { clearTimeout(t); r(y); };
        say({ type: 'ask', title: card.title, detail: card.detail.slice(0, 4000), why: card.why ?? '', admin: !!card.admin, kind: card.kind ?? '' });
      }),
      out: (t) => say({ type: 'out', text: t }),
      done: (code) => { say({ type: 'ran', code }); c.end(); },
      onStop: (f) => { stop = f; },
      close: () => c.end(),
    }));
  });
}
export async function askIsland(title: string, detail: string, ms = 120000, kind = ''): Promise<boolean | null> {
  const io = await openIsland({ title, detail, kind }, ms);
  if (!io) return null;
  const yes = await io.ask();
  io.close();
  return yes;
}
// Runs a command, handing each piece of its output to the Island as it comes; Stop or the time limit ends it
function stream(cmd: string, args: string[], cwd: string, io: Island | null, ms = 600000): Promise<Run> {
  return new Promise((done) => {
    const p = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const take = (b: Buffer) => { const t = b.toString(); out = (out + t).slice(-2 * OUT_MAX); io?.out(t); };
    p.stdout!.on('data', take);
    p.stderr!.on('data', take);
    const t = setTimeout(() => p.kill('SIGTERM'), ms);
    io?.onStop(() => p.kill('SIGTERM'));
    p.on('error', (e) => { out += String(e.message); });
    p.on('close', (code) => { clearTimeout(t); io?.done(code ?? 1); done({ code: code ?? 1, out: out.trim() }); });
  });
}
export async function confirm(title: string, detail: string, kind = ''): Promise<boolean> {
  if (process.env.BMO_CONFIRM === 'yes') return true; // tests only
  if (process.env.BMO_CONFIRM === 'no') return false;
  const island = await askIsland(title, detail, 120000, kind);
  if (island !== null) return island;
  const r = await run('notify-send', ['-a', 'Bmo', '-u', 'critical', '-t', '60000', '--wait',
    '--action=yes=Allow', '--action=no=Deny', title, detail.slice(0, 600)], { timeout: 65000 });
  return r.out.split('\n').pop() === 'yes';
}
const refused = text("Denied by the user.", true);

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

// ── Widgets: the live cards under Bmo's screen in the Island ──
// The user always wins: while they hold a control in a card (or up to 2 s after letting go), the Island puts their
// value back when something else changes it, and says so ({"type":"override","key","value"} through the daemon).
// A change made by a tool listens a moment for that, so Bmo learns the user overrode him. key 'brightness' also
// hears 'brightness:<device>'.
export async function change(key: string, act: () => Promise<Run>, ms = 800) {
  const c = await new Promise<ReturnType<typeof createConnection> | null>((res) => { const s = createConnection(SOCK); s.once('connect', () => res(s)).once('error', () => res(null)); });
  let kept: string | null = null;
  if (c) createInterface({ input: c }).on('error', () => {}).on('line', (l) => {
    try { const m = JSON.parse(l); if (m.type === 'override' && (m.key === key || m.key.startsWith(key + ':'))) kept = String(m.value); } catch {}
  });
  const r = await act();
  if (c) { await new Promise((w) => setTimeout(w, ms)); c.destroy(); }
  if (kept !== null) return text('The user was adjusting this control and kept it at ' + kept + ': they override you. Do not set it again unless they ask.');
  return ok(r);
}
// A line to the daemon, for the Island (false: no daemon)
const tell = (ev: object) => new Promise<boolean>((done) => {
  const c = createConnection(SOCK);
  c.once('error', () => done(false));
  c.once('connect', () => c.end(JSON.stringify(ev) + '\n', () => done(true)));
});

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
    const go = () => run('dms', ['ipc', 'call', 'audio', fn, ...args]);
    return action === 'status' ? ok(await go()) : change(action === 'mute' ? 'mute' : 'volume', go);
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

  const MOODS = ['happy', 'surprised', 'tired', 'content', 'wink'] as const;
  const num = (d: string) => z.number().optional().describe(d);
  s.registerTool('bmo_act', {
    description: "Move Bmo's own body in the Island, with a face (mood): a ready move, or any other move you invent as keyframes (keys). Harmless, no approval needed.",
    inputSchema: {
      move: z.enum(['spin', 'jump', 'dance', 'wave', 'nod', 'shake', 'backflip', 'frontflip', 'cartwheel', 'bow', 'shrug', 'sleep', 'look_around', 'celebrate', 'recharge', 'fart']).optional()
        .describe('recharge: his battery swap scene (when the user asks him to recharge); fart: he turns around and lets one go (when asked)'),
      mood: z.enum(MOODS).optional(),
      look: z.enum(['smooth', 'spiderverse']).optional().describe("His drawing style, kept as the user's setting: smooth (the normal look) or spiderverse (comic)"),
      keys: z.array(z.object({
        t: z.number().describe('Seconds from the start; increasing; the last at most 8'),
        turn: num('Turn about his upright axis, radians (+ to his left); about -12.6..12.6'),
        flip: num('Somersault about his left-right axis through his middle, radians: + forward (frontflip 6.28), - backward (backflip -6.28)'),
        roll: num('Cartwheel about his front-back axis through his middle, radians (+ his top goes to his left); a full one is 6.28'),
        lift: num('Gap between his lowest point and the floor, in body heights, 0..1.5 (0.15-0.25 is a good jump; more leaves the picture)'),
        lean: num('Lean from the hips, radians, -1.2..1.2 (+ forward, a bow is about 0.6)'),
        armL: num('Left arm raise angle, radians: 0.45 rest at his side, 1.5 straight out, 2.8 up'),
        armR: num('Right arm raise angle, radians, like armL'),
        mood: z.enum(MOODS).optional().describe('His face from this key on'),
      })).max(24).optional().describe('A move of your own, keyframe by keyframe (at most 24); it replaces move. Each field is optional per key; '
        + 'the face blends smoothly between the keys that have it and comes back to rest (the nearest full turn) half a second after the last key; he never goes through the floor. '
        + 'Use anticipation (a small crouch before), then the action, a little follow-through. Example backflip: '
        + '[{"t":0.3,"lift":0,"flip":0.12,"armL":0.1,"armR":0.1},{"t":0.45,"lift":0.15,"flip":-0.3,"armL":2.8,"armR":2.8},'
        + '{"t":0.75,"lift":0.25,"flip":-3.1},{"t":1.05,"lift":0.15,"flip":-5.6},{"t":1.25,"lift":0,"flip":-6.28,"armL":1.3,"armR":1.3}]'),
    },
  }, async ({ move, mood, keys, look }) => new Promise((done) => {
    const c = createConnection(SOCK);
    c.once('error', () => done(text("Bmo's Island is not running.", true)));
    c.once('connect', () => c.end(JSON.stringify({ type: 'act', move, mood, keys, look }) + '\n', () => done(text('ok'))));
  }));

  s.registerTool('run_shell', {
    description: 'Run a bash command on the PC. The user sees the exact command and why, approves it, and watches its output live (they can stop it). '
      + 'For root, set admin: the system asks the password in its own dialog, you never see it; do not write sudo. 10 min limit.',
    inputSchema: {
      command: z.string(),
      why: z.string().describe('One short sentence for the user: what this command does and why.'),
      admin: z.boolean().optional().describe('Run as root (pkexec): the user types the password in a system dialog.'),
      cwd: z.string().optional(),
    },
    annotations: { destructiveHint: true },
  }, async ({ command, why, admin, cwd }) => {
    // a sudo written anyway becomes admin: sudo has no terminal to ask the password in
    const su = command.match(/^\s*sudo\s+((?:-\S+\s+)*)([\s\S]*)$/);
    if (su) { admin = true; command = su[2]; }
    const title = admin ? 'Bmo wants to run a command as admin' : 'Bmo wants to run a command';
    const dir = cwd ? expand(cwd) : HOME;
    let io: Island | null = null;
    if (process.env.BMO_CONFIRM) { if (!(await confirm(title, command))) return refused; }
    else if ((io = await openIsland({ title, detail: command, why, admin, kind: 'shell' }))) { if (!(await io.ask())) { io.close(); return refused; } }
    else if (!(await confirm(title, command))) return refused;
    // pkexec runs bash as root in the same folder: the command goes as an argument, never pasted into a string
    const r = admin ? await stream('pkexec', ['bash', '-c', 'cd "$1" && eval "$2"', 'bmo', dir, command], HOME, io)
      : await stream('bash', ['-c', command], dir, io);
    return ok(r);
  });

  s.registerTool('read_file', {
    description: 'Read a text file. The user must approve it first.',
    inputSchema: { path: z.string() },
    annotations: { readOnlyHint: true },
  }, async ({ path }) => {
    const p = expand(path);
    if (!(await confirm('Bmo wants to read a file', p, 'read'))) return refused;
    return readFile(p, 'utf8').then((t) => text(t), (e) => text(String(e.message), true));
  });

  s.registerTool('write_file', {
    description: 'Create or overwrite a text file. The user must approve it first.',
    inputSchema: { path: z.string(), content: z.string() },
    annotations: { destructiveHint: true },
  }, async ({ path, content }) => {
    const p = expand(path);
    if (!(await confirm('Bmo wants to write a file', p + '\n' + content.length + ' characters', 'write'))) return refused;
    return mkdir(dirname(p), { recursive: true }).then(() => writeFile(p, content)).then(() => text('written ' + p), (e) => text(String(e.message), true));
  });

  // ── Widgets ──
  s.registerTool('show_widget', {
    description: "Show a live card under Bmo's screen in the Island, that the user can touch: network (Wi-Fi, Bluetooth), audio (volume, output, music), screen (brightness, night mode) or power (battery, power profile). Harmless, no approval needed.",
    inputSchema: { name: z.enum(['network', 'audio', 'screen', 'power']) },
  }, async ({ name }) => (await tell({ type: 'widget', name })) ? text('ok') : text("Bmo's Island is not running.", true));

  s.registerTool('audio_output', {
    description: 'Sound output devices: list them (the default one is marked), or set the default by its name from the list.',
    inputSchema: { action: z.enum(['list', 'set']), name: z.string().optional() },
  }, async ({ action, name }) => {
    const r = await run('pactl', ['-f', 'json', 'list', 'sinks']), def = (await run('pactl', ['get-default-sink'])).out;
    if (r.code !== 0) return ok(r);
    const sinks = JSON.parse(r.out) as { name: string; description: string }[];
    if (action === 'list') return text(sinks.map((x) => (x.name === def ? '* ' : '  ') + x.name + '\t' + x.description).join('\n') || 'no output');
    if (!sinks.some((x) => x.name === name)) return text('unknown output: ' + name + ' (use list)', true);
    return change('output', () => run('pactl', ['set-default-sink', name!]));
  });

  s.registerTool('wifi', {
    description: 'Wi-Fi (NetworkManager): status, on, off, list the networks around, connect to one by its name (with a password only if the user gave it to you; '
      + 'without one, a new secured network asks the user in the Wi-Fi card), or disconnect. Off and disconnect ask the user first: they can cut you off.',
    inputSchema: { action: z.enum(['status', 'on', 'off', 'list', 'connect', 'disconnect']), ssid: z.string().optional(), password: z.string().optional() },
  }, async ({ action, ssid, password }) => {
    if (action === 'status' || action === 'list') {
      const radio = (await run('nmcli', ['radio', 'wifi'])).out;
      const r = await run('nmcli', ['-t', '-f', 'IN-USE,SSID,SIGNAL,SECURITY', 'device', 'wifi', 'list']);
      if (r.code !== 0) return ok(r);
      const lines = r.out.split('\n').filter((l) => action === 'list' || l.startsWith('*'));
      // the Wi-Fi cards and the wired link, so an unmanaged card or a cable is not read as "not connected"
      const devs = (await run('nmcli', ['-t', '-f', 'DEVICE,TYPE,STATE,CONNECTION', 'device'])).out.split('\n').filter((l) => /^[^:]+:wifi:|^[^:]+:ethernet:connected/.test(l));
      return text('Wi-Fi ' + radio + '\n' + (devs.join('\n') || 'no Wi-Fi card') + '\n' + (lines.join('\n') || 'not connected'));
    }
    if (action === 'on') return change('wifi', () => run('nmcli', ['radio', 'wifi', 'on']));
    if (action === 'connect') {
      if (!ssid) return text('connect needs ssid', true);
      const r = await run('nmcli', ['device', 'wifi', 'connect', ssid, ...(password ? ['password', password] : [])], { timeout: 45000 });
      if (r.code !== 0 && !password && /secret|password/i.test(r.out)) {
        await tell({ type: 'widget', name: 'network' });
        return text(ssid + ' needs a password: the user can type it in the Wi-Fi card under your screen.', true);
      }
      return ok(r);
    }
    if (!(await confirm(action === 'off' ? 'Bmo wants to turn Wi-Fi off' : 'Bmo wants to disconnect Wi-Fi', 'This can cut Bmo off until it is back.'))) return refused;
    if (action === 'off') return change('wifi', () => run('nmcli', ['radio', 'wifi', 'off']));
    const dev = (await run('nmcli', ['-t', '-f', 'DEVICE,TYPE,STATE', 'device'])).out.split('\n').map((l) => l.split(':')).find((d) => d[1] === 'wifi' && d[2] === 'connected');
    return dev ? ok(await run('nmcli', ['device', 'disconnect', dev[0]])) : text('Wi-Fi is not connected');
  });

  s.registerTool('screen', {
    description: 'The screens: status (brightness of each screen, night mode), set the brightness (0-100) of one screen by its device name from status, or of the main one; '
      + 'night mode on or off; or the night colour temperature (1000-6000 K, lower is warmer).',
    inputSchema: { action: z.enum(['status', 'brightness', 'night_on', 'night_off', 'temperature']), value: z.number().int().min(0).max(6000).optional(), device: z.string().optional() },
  }, async ({ action, value, device }) => {
    const dms = (...a: string[]) => () => run('dms', ['ipc', 'call', ...a]);
    if (action === 'status') return text((await dms('brightness', 'list')()).out + '\n' + (await dms('brightness', 'status')()).out + '\n' + (await dms('night', 'status')()).out);
    if (action === 'brightness') return value === undefined || value > 100 ? text('brightness needs value 0-100', true) : change('brightness' + (device ? ':' + device : ''), dms('brightness', 'set', String(value), device ?? ''));
    if (action === 'temperature') return value === undefined || value < 1000 ? text('temperature needs value 1000-6000', true) : change('temperature', dms('night', 'setTargetTemp', String(value)));
    return change('night', dms('night', action === 'night_on' ? 'enable' : 'disable'));
  });

  s.registerTool('power_profile', {
    description: 'Battery and power: status (battery level and state if there is a battery, and the power profile), or set the power profile.',
    inputSchema: { action: z.enum(['status', 'set']), profile: z.enum(['power-saver', 'balanced', 'performance']).optional() },
  }, async ({ action, profile }) => {
    if (action === 'set') return profile ? change('profile', () => run('dms', ['ipc', 'call', 'powerprofile', 'set', profile])) : text('set needs profile', true);
    const bat = (await run('sh', ['-c', 'for b in /sys/class/power_supply/BAT*; do [ -e "$b" ] || continue; echo "battery $(cat $b/capacity)% $(cat $b/status)"; done 2>/dev/null'])).out;
    return text((bat.includes('%') ? bat : 'no battery') + '\nprofile: ' + (await run('dms', ['ipc', 'call', 'powerprofile', 'status'])).out);
  });

  s.registerTool('bluetooth', {
    description: 'Bluetooth: status (on or off, and the paired devices with their address, connected or not, battery), on, off, or connect or disconnect a paired device by its address.',
    inputSchema: { action: z.enum(['status', 'on', 'off', 'connect', 'disconnect']), address: z.string().regex(/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/i).optional() },
  }, async ({ action, address }) => {
    if (action === 'on' || action === 'off') return change('bluetooth', () => run('bluetoothctl', ['power', action]));
    if (action !== 'status') return address ? ok(await run('bluetoothctl', [action, address], { timeout: 30000 })) : text(action + ' needs address', true);
    const show = (await run('bluetoothctl', ['show'])).out.match(/Powered: (\w+)/)?.[1] ?? 'no adapter';
    const out = ['Bluetooth powered: ' + show];
    for (const l of (await run('bluetoothctl', ['devices', 'Paired'])).out.split('\n')) {
      const m = l.match(/^Device (\S+) (.*)$/);
      if (!m) continue;
      const info = (await run('bluetoothctl', ['info', m[1]])).out;
      out.push([m[1], m[2], /Connected: yes/.test(info) ? 'connected' : 'not connected', info.match(/Battery Percentage: \S+ \((\d+)\)/)?.[1]?.concat('%') ?? ''].join('\t').trim());
    }
    return text(out.join('\n'));
  });

  return s;
}

// The token keeps browser pages and other users' processes off the HTTP port.
async function token(): Promise<string> {
  const f = join(HOME, '.local/share/heybmo/mcp-token');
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

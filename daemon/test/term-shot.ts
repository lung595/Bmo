// Screenshots of the bmo terminal as a real terminal shows it: bmo runs in a pty (Python's pty) against a fake
// daemon on a temp socket, the fake terminal answers his start's questions as kitty (pictures) or Alacritty (none)
// would, a scripted exchange plays, test/vt.ts replays what bmo wrote and Firefox draws it as a PNG.
//   node daemon/test/term-shot.ts <cols> <rows> <kitty|wezterm|none> <out dir> [live|end|idle|dance]
// idle and dance print his CPU and bytes a second over 20 s instead of a page.
// Nothing paid: the replies are written here. His frames must be drawn first (bmo --frames).
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { readLines, writeLine } from '../src/json-lines.ts';
import { Vt } from './vt.ts';

const [cols, rows] = [Number(process.argv[2] ?? 120), Number(process.argv[3] ?? 36)];
const kind = process.argv[4] ?? 'kitty';
const outDir = process.argv[5] ?? '.';
const moment = process.argv[6] ?? 'live';
const name = `${moment}-${cols}-${kind === 'none' ? 'octants' : kind}`;

// what each terminal answers at start: kitty (pictures, read from files, animations), wezterm (pictures sent as
// bytes, one placement a frame), none (Alacritty: octants)
const ANSWERS: Record<string, string> = {
  kitty:
    '\x1b_Gi=31;OK\x1b\\\x1b_Gi=32;OK\x1b\\\x1b[6;20;10t\x1b]11;rgb:1010/1313/1414\x1b\\\x1b[1;1R\x1bP>|kitty(0.39.1)\x1b\\\x1b[?62;22c',
  wezterm:
    '\x1b_Gi=31;OK\x1b\\\x1b_Gi=32;EBADF\x1b\\\x1b[6;20;10t\x1b]11;rgb:1010/1313/1414\x1b\\\x1b[1;1R\x1bP>|WezTerm 20240203\x1b\\\x1b[?65c',
  none: '\x1b]11;rgb:1010/1313/1414\x1b\\\x1b[1;1R\x1b[?6c',
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const run = mkdtempSync(join(tmpdir(), 'bmo-shot-'));
let client: Socket | null = null;
const got: Record<string, unknown>[] = [];
const server = createServer((s) => {
  client = s;
  readLines(s, (m) => got.push(m));
});
server.listen(join(run, 'heybmo.sock'));
await once(server, 'listening');
const send = (m: object) => writeLine(client as Socket, m);

const vt = new Vt(cols, rows);
let raw = '';
const main = join(import.meta.dirname, '../src/term/main.ts');
// a pty of cols x rows around bmo, its bytes passed through as they come
const PTY = `
import os, pty, sys, select, fcntl, termios, struct
pid, fd = pty.fork()
if pid == 0:
    os.execvp(sys.argv[3], sys.argv[3:])
fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', int(sys.argv[2]), int(sys.argv[1]), 0, 0))
os.kill(pid, 28)
while True:
    r, _, _ = select.select([fd, 0], [], [])
    if fd in r:
        try:
            d = os.read(fd, 65536)
        except OSError:
            break
        if not d:
            break
        os.write(1, d)
    if 0 in r:
        d = os.read(0, 65536)
        if d:
            os.write(fd, d)
os.waitpid(pid, 0)
`;
const p = spawn('python3', ['-I', '-c', PTY, String(cols), String(rows), process.execPath, main], {
  env: { ...process.env, XDG_RUNTIME_DIR: run, TERM: 'xterm-256color', COLORTERM: 'truecolor', LANG: 'fr_FR.UTF-8' },
  stdio: ['pipe', 'pipe', 'inherit'],
});
const exited = once(p, 'exit');
let answered = false;
// a character cut between two reads is kept for the next
const utf8 = new StringDecoder('utf8');
let bytes = 0;
p.stdout.on('data', (d: Buffer) => {
  bytes += d.length;
  const s = utf8.write(d);
  raw += s;
  vt.write(s);
  if (!answered && raw.includes('\x1b[c')) {
    answered = true;
    setTimeout(() => p.stdin.write(ANSWERS[kind] ?? ANSWERS.none), 20);
  }
});
const until = async (ok: () => boolean, what: string) => {
  for (let i = 0; i < 500 && !ok(); i++) await sleep(20);
  if (!ok()) {
    console.error(vt.text().join('\n'), JSON.stringify(raw.slice(-400)));
    throw new Error(`waited for ${what}`);
  }
};
const step = (s: string) => process.env.SHOT_DEBUG && console.error(`step: ${s}`);
const key = async (s: string, ms = 120) => {
  step(JSON.stringify(s));
  p.stdin.write(s);
  await sleep(ms);
};

const t0 = Date.parse('2026-12-14T14:02:00Z');
await until(() => client !== null, 'bmo to connect');
send({
  type: 'history',
  messages: [
    {
      role: 'user',
      text: 'fais un salto',
      at: t0,
      did: [{ name: 'mcp__bmo-pc__bmo_act', input: '{"move":"backflip"}', ok: true }],
    },
    {
      role: 'bmo',
      text: '[BMO did: bmo_act {"move":"backflip"} → ok]\n\nEt hop ! Un salto arrière, atterrissage parfait.',
      at: t0 + 4000,
      by: 'claude-haiku-5-5 · auto',
    },
  ],
});
send({
  type: 'config',
  provider: 'claude',
  model: 'claude-sonnet-5-5',
  fast: false,
  chatLang: 'fr',
  voice: 'off',
  voiceReady: true,
  models: [{ provider: 'claude', id: 'claude-sonnet-5-5', name: 'Sonnet 5.5', about: '', tools: true, vision: true }],
  providers: [{ id: 'claude', name: 'Claude', kind: 'cli', ready: true }],
});
send({ type: 'trust', level: 'readonly' });
await until(() => vt.text().some((l) => l.includes('Write to BMO')), 'the input');
await sleep(300);
// idle, dance: what bmo costs while he stands there or dances (busy) over 20 s: his CPU time (from /proc) and
// the bytes he writes a second
if (moment === 'idle' || moment === 'dance') {
  if (moment === 'dance') send({ type: 'user', text: 'danse', at: Date.now(), session: 's' });
  await sleep(1500);
  // the screen as he stands or dances, then the measure
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, `${name}.html`), vt.html(`bmo ${cols} x ${rows} ${kind}`, 0));
  const { readFileSync } = await import('node:fs');
  const kid = Number(readFileSync(`/proc/${p.pid}/task/${p.pid}/children`, 'utf8').trim());
  const ticks = () => {
    const f = readFileSync(`/proc/${kid}/stat`, 'utf8').split(') ')[1].split(' ');
    return Number(f[11]) + Number(f[12]);
  };
  const before = ticks();
  const from = bytes;
  await sleep(20000);
  const cpu = (((ticks() - before) / 100 / 20) * 100).toFixed(1);
  console.log(`${name}: ${cpu}% of a core, ${Math.round((bytes - from) / 20)} bytes/s over 20 s`);
  p.kill();
  process.exit(0);
}
await key('corrige la faute dans le README et lance les tests');
await key('\r', 200);
send({ type: 'user', text: 'corrige la faute dans le README et lance les tests', at: t0 + 60000, session: 's' });
send({ type: 'delta', text: 'Je regarde le **README** : il y a une faute à la ligne 42.\n\n' });
await sleep(150);
const diff = [
  '--- a/README.md',
  '+++ b/README.md',
  '@@ -41,3 +41,3 @@',
  ' ## Installation',
  '-Lance `npm instal` puis `bmo`.',
  '+Lance `npm install` puis `bmo`.',
  ' Le daemon démarre seul.',
].join('\n');
send({ type: 'tool', name: 'mcp__bmo-pc__run_shell', input: '{"command":"git diff README.md"}', id: 't1' });
send({
  type: 'cmd',
  cmd: {
    id: 'c1',
    title: 'Run a command',
    command: 'git diff README.md',
    why: '',
    admin: false,
    kind: 'shell',
    state: 'running',
  },
});
send({ type: 'out', id: 'c1', text: `${diff}\n` });
send({
  type: 'cmd',
  cmd: {
    id: 'c1',
    title: 'Run a command',
    command: 'git diff README.md',
    why: '',
    admin: false,
    kind: 'shell',
    state: 'done',
    code: 0,
    auto: true,
  },
});
send({ type: 'toolDone', id: 't1', ok: true });
await sleep(200);
// Ctrl+O: every card of the exchange open, the diff shown
await key('\x0f');
send({ type: 'delta', text: 'Corrigé. Maintenant les tests, il me faut ton accord :' });
send({
  type: 'ask',
  id: 'a1',
  title: 'run a command',
  detail: 'npm test',
  why: 'Pour vérifier que rien ne casse.',
  admin: false,
  kind: 'shell',
  rule: 'npm test',
});
await until(() => vt.text().some((l) => l.includes('Always allow')), 'the card');
await sleep(700);
const shoot = async (file: string, back: number) => {
  mkdirSync(outDir, { recursive: true });
  const html = join(outDir, `${file}.html`);
  writeFileSync(html, vt.html(`bmo ${cols} x ${rows} ${kind}`, back));
  writeFileSync(join(outDir, `${file}.raw`), raw);
};
if (moment === 'live') await shoot(name, 0);
await key('\r', 300);
await until(() => got.some((m) => m.type === 'answer'), 'the answer');
send({
  type: 'cmd',
  cmd: {
    id: 'a1',
    title: 'Run a command',
    command: 'npm test',
    why: '',
    admin: false,
    kind: 'shell',
    state: 'running',
  },
});
send({ type: 'out', id: 'a1', text: '> heybmo@0.1.0 test\n# pass 330\n# fail 0\n' });
send({
  type: 'cmd',
  cmd: {
    id: 'a1',
    title: 'Run a command',
    command: 'npm test',
    why: '',
    admin: false,
    kind: 'shell',
    state: 'done',
    code: 0,
  },
});
send({ type: 'delta', text: '\n\nLes 330 tests passent.' });
send({
  type: 'done',
  text: '',
  cmds: [],
  stats: { in: 29300, out: 224, cost: 0.001, conv: 0.004, tps: 78, ctx: 6100, window: 200000 },
});
await sleep(800);
await key('\x04', 800);
step('exit?');
const stuck = setTimeout(() => {
  if (process.env.SHOT_DEBUG) console.error(vt.text().join('\n'));
  p.kill();
}, 3000);
await exited;
clearTimeout(stuck);
if (moment === 'end') await shoot(name, Math.min(vt.scrollback.length, 30));
server.close();
console.log(name, vt.placements.length, 'placements left,', vt.images.size, 'pictures kept');
process.exit(0);

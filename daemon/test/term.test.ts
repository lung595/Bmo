// The terminal's BMO (src/term) against a fake daemon on a temp socket and a fake terminal that answers the
// start's questions as kitty (pictures) or Alacritty (none) would: the live block, a card answered, the exchange
// left as text, the pictures deleted at exit, Ctrl+C, a resize, plain text when piped.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createConnection, createServer, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough, Writable } from 'node:stream';
import { test } from 'node:test';
import { encodePng } from '../../shared/png.ts';
import { readLines, writeLine } from '../src/json-lines.ts';
import type { Options } from '../src/term/app.ts';
import { askLive } from '../src/term/ask.ts';
import { chatLive } from '../src/term/chat.ts';
import type { Clip, Clips, Frame } from '../src/term/frames.ts';
import { Stage } from '../src/term/stage.ts';
import { Vt } from './vt.ts';

const dir = mkdtempSync(join(tmpdir(), 'bmo-term-'));
const pngPath = join(dir, 'f.png');
writeFileSync(pngPath, encodePng({ width: 2, height: 2, data: new Uint8Array(16).fill(200) }));

// Two frames a clip, dots of one colour each (L 56 x 80, M 42 x 60): he moves between them
const fill = (n: number, v: number): Frame => {
  const f = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) f.set([v, 100, 50, 255], i * 4);
  return f;
};
const clip = (v: number, loop = true): Clip => ({
  loop,
  fps: 12,
  frames: [fill(56 * 80, v), fill(56 * 80, v + 40)],
  m: [fill(42 * 60, v), fill(42 * 60, v + 40)],
  png: [pngPath, `${pngPath}`],
});
const fakeClips = (): Clips => {
  const c = clip(40);
  return { get: (n) => (['idle', 'busy', 'talk', 'wave', 'mood:tired'].includes(n) ? c : null) };
};

test("the daemon's acts play his clips over his state, a move as many times as asked, then he is back", () => {
  const named: Record<string, number> = {
    idle: 8,
    busy: 16,
    backflip: 24,
    'mood:happy': 32,
    'skate:ollie': 40,
    skate: 48,
  };
  const clips: Clips = { get: (n) => (n in named ? { ...clip(named[n], false), frames: [fill(1, named[n])] } : null) };
  const stage = new Stage(clips);
  const playing = () => {
    const s = stage.next(0);
    return s.clip.frames[s.i][0];
  };
  assert.equal(playing(), 8);
  stage.busy = true;
  assert.equal(playing(), 16);
  stage.hear({ type: 'act', move: 'backflip', mood: '', times: 2 });
  stage.hear({ type: 'act', move: '', mood: 'happy' });
  stage.hear({ type: 'act', move: 'skate', mood: '', tricks: ['ollie'] });
  stage.hear({ type: 'act', move: 'skate', mood: '', tricks: ['kickflip'] });
  // a move not drawn is skipped
  stage.hear({ type: 'act', move: 'moonwalk', mood: '' });
  assert.deepEqual([playing(), playing(), playing(), playing(), playing(), playing()], [24, 24, 32, 40, 48, 16]);
  // a card came: what was queued goes, he waits
  stage.hear({ type: 'act', move: 'backflip', mood: '' });
  stage.stop();
  assert.equal(playing(), 16);
});

// A fake daemon: each client's messages, and the socket to answer it
async function fakeDaemon(path: string) {
  const got: Record<string, unknown>[] = [];
  let client: Socket | null = null;
  const server = createServer((s) => {
    client = s;
    readLines(s, (m) => got.push(m));
  });
  server.listen(path);
  await once(server, 'listening');
  const until = async (ok: () => boolean, what = 'waited too long') => {
    for (let i = 0; i < 300 && !ok(); i++) await new Promise((r) => setTimeout(r, 10));
    assert.ok(ok(), what);
  };
  return {
    got,
    until,
    send: async (m: object) => {
      await until(() => client !== null);
      writeLine(client as unknown as Socket, m);
    },
    close: () => server.close(),
  };
}

const KITTY = '\x1b_Gi=31;OK\x1b\\\x1b[6;20;10t\x1b]11;rgb:1010/1313/1414\x1b\\\x1b[5;1R\x1b[?62;22c';
// kitty itself: pictures read from files, its name (it plays animations)
const KITTY_FULL =
  '\x1b_Gi=31;OK\x1b\\\x1b_Gi=32;OK\x1b\\\x1b[6;20;10t\x1b]11;rgb:1010/1313/1414\x1b\\\x1b[5;1R\x1bP>|kitty(0.39.1)\x1b\\\x1b[?62;22c';
const ALACRITTY = '\x1b]11;rgb:1d1d/1f1f/2121\x1b\\\x1b[5;1R\x1b[?6c';

// A terminal of cols x rows that answers the start's questions
function fakeTerm(cols: number, rows: number, answers: string) {
  const input = new PassThrough() as unknown as NodeJS.ReadStream & PassThrough;
  let written = '';
  const output = new Writable({
    write(chunk, _enc, done) {
      const s = chunk.toString();
      written += s;
      if (s.includes('\x1b[c')) setTimeout(() => input.write(answers), 5);
      done();
    },
  }) as unknown as NodeJS.WriteStream;
  output.columns = cols;
  output.rows = rows;
  return { term: { input, output }, written: () => written };
}

async function setup(cols = 120, rows = 36, answers = KITTY) {
  const path = join(mkdtempSync(join(tmpdir(), 'bmo-term-')), 'd.sock');
  const daemon = await fakeDaemon(path);
  const sock = createConnection(path);
  await once(sock, 'connect');
  return { daemon, sock, ...fakeTerm(cols, rows, answers) };
}
const opts: Options = { colors: 'truecolor', art: null, still: false, cwd: '/home/me/projet' };
const CONFIG = {
  type: 'config',
  provider: 'claude',
  model: 'claude-sonnet-5-5',
  fast: false,
  chatLang: 'fr',
  voice: 'off',
  voiceReady: true,
  models: [{ provider: 'claude', id: 'claude-sonnet-5-5', name: 'Sonnet 5.5', about: '', tools: true, vision: true }],
  providers: [{ id: 'claude', name: 'Claude', kind: 'cli', ready: true }],
};

test('bmo "…": BMO as a picture in a kitty terminal while he answers; at the end the exchange stays as text, the pictures go', async () => {
  const { daemon, sock, term, written } = await setup();
  const exit = askLive('quelle heure', sock, term, fakeClips(), opts);
  await daemon.until(() => daemon.got.some((m) => m.type === 'say'));
  assert.deepEqual(daemon.got[0], { type: 'say', text: 'quelle heure', cwd: '/home/me/projet' });
  await daemon.send({ type: 'user', text: 'quelle heure', at: 1, session: 's' });
  await daemon.send({ type: 'delta', text: 'Il est ' });
  await daemon.send({ type: 'delta', text: '3 h.' });
  await daemon.until(() => written().includes('Il est 3 h.'));
  // his frame sent once as a PNG, then placed over 28 x 20 cells
  await daemon.until(() => written().includes('a=p,'), 'placed');
  assert.match(written(), /\x1b_Ga=t,f=100,i=\d+,q=2,m=0;iVBOR/);
  assert.match(written(), /\x1b_Ga=p,i=\d+,p=1,c=28,r=20,C=1,q=2\x1b\\/);
  await daemon.send({ type: 'done', text: 'Il est 3 h.', cmds: [] });
  assert.equal(await exit, 0);
  const out = written();
  const end = out.slice(out.lastIndexOf('\x1b[J'));
  // the pictures deleted for good, then the exchange as text: the time, your words, the reply
  assert.match(out, /\x1b_Ga=d,d=I,i=\d+,q=2\x1b\\[\s\S]*\x1b\[J/);
  assert.match(end, /> quelle heure/);
  assert.match(end, /Il est 3 h\./);
  assert.ok(end.endsWith('\x1b[0m\x1b[?25h\x1b[?2026l\x1b[<u\x1b[?2004l'), JSON.stringify(end.slice(-80)));
  daemon.close();
});

test("in kitty each clip goes once as an animation, by its files' paths, and the terminal plays it: nothing more is written", async () => {
  const { daemon, sock, term, written } = await setup(120, 36, KITTY_FULL);
  const exit = askLive('danse', sock, term, fakeClips(), opts);
  await daemon.until(() => written().includes('a=p,'), 'placed');
  const out = written();
  const path = Buffer.from(pngPath).toString('base64');
  assert.ok(out.includes(`q=2,t=f;${path}`), 'the first frame by its path');
  assert.match(out, /\x1b_Ga=f,f=100,i=\d+,z=83,q=2,t=f;/);
  assert.match(out, /\x1b_Ga=a,i=\d+,c=1,s=3,v=1,q=2/);
  assert.ok(!out.includes('iVBOR'), 'no PNG bytes through the pty');
  // while the same clip plays, no frame is written
  const placed = (written().match(/a=p,/g) ?? []).length;
  await new Promise((r) => setTimeout(r, 400));
  assert.equal((written().match(/a=p,/g) ?? []).length, placed);
  await daemon.send({ type: 'user', text: 'danse', at: 1, session: 's' });
  await daemon.send({ type: 'done', text: 'Voilà.', cmds: [] });
  assert.equal(await exit, 0);
  assert.match(written(), /\x1b_Ga=d,d=I,i=\d+,q=2/);
  daemon.close();
});

test('in a terminal without pictures (Alacritty) he is drawn in octants', async () => {
  const { daemon, sock, term, written } = await setup(120, 36, ALACRITTY);
  const exit = askLive('salut', sock, term, fakeClips(), opts);
  await daemon.until(() => written().includes('\u{1fb82}') || /[\u{1cd00}-\u{1cde5}█]/u.test(written()), 'octants');
  assert.ok(!written().includes('a=p,'));
  await daemon.send({ type: 'user', text: 'salut', at: 1, session: 's' });
  await daemon.send({ type: 'done', text: 'Salut !', cmds: [] });
  assert.equal(await exit, 0);
  daemon.close();
});

test('a card in bmo "…" is answered with y; its answer goes to the daemon', async () => {
  const { daemon, sock, term, written } = await setup();
  const exit = askLive('mets à jour', sock, term, fakeClips(), opts);
  await daemon.send({ type: 'user', text: 'mets à jour', at: 1, session: 's' });
  await daemon.send({
    type: 'ask',
    id: 'c1',
    title: 'run a command',
    detail: 'sudo dnf upgrade',
    why: 'updates',
    admin: true,
    kind: 'shell',
    rule: '',
  });
  await daemon.until(() => written().includes('BMO asks'));
  await new Promise((r) => setTimeout(r, 450));
  term.input.write('y');
  await daemon.until(() => daemon.got.some((m) => m.type === 'answer'));
  assert.deepEqual(daemon.got.at(-1), { type: 'answer', id: 'c1', yes: true });
  await daemon.send({ type: 'done', text: 'Fait.', cmds: [] });
  assert.equal(await exit, 0);
  daemon.close();
});

test('Ctrl+C stops the reply, keeps what came and gives the terminal back', async () => {
  const { daemon, sock, term, written } = await setup();
  const exit = askLive('raconte', sock, term, fakeClips(), opts);
  await daemon.send({ type: 'user', text: 'raconte', at: 1, session: 's' });
  await daemon.send({ type: 'delta', text: 'Il était' });
  await daemon.until(() => written().includes('Il était'));
  term.input.write('\x03');
  assert.equal(await exit, 130);
  await daemon.until(() => daemon.got.some((m) => m.type === 'abort'));
  const out = written();
  assert.match(out.slice(out.lastIndexOf('\x1b[J')), /Il était/);
  daemon.close();
});

test('the chat: the last exchange in the panel, a message sent from the folder, the earlier exchange committed above', async () => {
  const { daemon, sock, term, written } = await setup(120, 36, ALACRITTY);
  const exit = chatLive(sock, term, fakeClips(), opts);
  await daemon.send({
    type: 'history',
    messages: [
      {
        role: 'user',
        text: 'fais un salto',
        at: 1000,
        did: [{ name: 'bmo_act', input: '{"move":"backflip"}', ok: true }],
      },
      { role: 'bmo', text: '[BMO did: bmo_act {"move":"backflip"} → ok]\nEt hop !', at: 1001 },
    ],
  });
  await daemon.send(CONFIG);
  await daemon.send({ type: 'trust', level: 'readonly' });
  await daemon.until(() => written().includes('FAIS UN SALTO'));
  const first = written();
  assert.match(first, /▸ .*bmo_act/);
  assert.ok(!first.includes('BMO did'));
  assert.match(first, /Sonnet 5\.5 ▾/);
  assert.match(first, /reads auto/);
  assert.match(first, /Write to BMO…/);
  // a slash menu, then a message
  term.input.write('/vo');
  await daemon.until(() => written().includes('When BMO speaks aloud'));
  term.input.write('\x15');
  term.input.write('liste les fichiers\r');
  await daemon.until(() => daemon.got.some((m) => m.type === 'say'));
  assert.deepEqual(
    daemon.got.find((m) => m.type === 'say'),
    { type: 'say', text: 'liste les fichiers', cwd: '/home/me/projet' },
  );
  const before = written().length;
  await daemon.send({ type: 'user', text: 'liste les fichiers', at: 2000, session: 's' });
  await daemon.send({ type: 'tool', name: 'mcp__bmo-pc__run_shell', input: '{"command":"ls"}', id: 't1' });
  await daemon.send({
    type: 'cmd',
    cmd: { id: 'c1', title: 'Run', command: 'ls', why: '', admin: false, kind: 'shell', state: 'running' },
  });
  await daemon.send({ type: 'out', id: 'c1', text: 'a.txt\nb.txt\n' });
  await daemon.send({
    type: 'cmd',
    cmd: {
      id: 'c1',
      title: 'Run',
      command: 'ls',
      why: '',
      admin: false,
      kind: 'shell',
      state: 'done',
      code: 0,
      auto: true,
    },
  });
  await daemon.send({ type: 'delta', text: 'Deux fichiers.' });
  await daemon.until(() => written().slice(before).includes('Deux fichiers.'));
  const after = written().slice(before);
  // the earlier exchange went into the scrollback, as you wrote it
  assert.match(after, /> fais un salto/);
  assert.match(after, /▸ .*\$ ls/);
  await daemon.send({ type: 'done', text: 'Deux fichiers.', cmds: [] });
  // Ctrl+D on an empty field: he goes, the last exchange stays
  term.input.write('\x04');
  assert.equal(await exit, 0);
  const end = written()
    .slice(written().lastIndexOf('\x1b[J'))
    .replace(/\x1b\[[\d;]*m/g, '');
  assert.match(end, /> liste les fichiers/);
  assert.match(end, /\$ ls .*auto/);
  assert.match(end, /BMO · 1 exchange/);
  daemon.close();
});

test('a permission card in the chat: keys of the first 400 ms do nothing, Enter allows; Esc denies the next', async () => {
  const { daemon, sock, term, written } = await setup(80, 24, ALACRITTY);
  const exit = chatLive(sock, term, fakeClips(), opts);
  await daemon.send({ type: 'history', messages: [] });
  await daemon.send({ type: 'user', text: 'lance les tests', at: 1, session: 's' });
  await daemon.send({
    type: 'ask',
    id: 'a1',
    title: 'run a command',
    detail: 'npm test',
    why: '',
    admin: false,
    kind: 'shell',
    rule: 'npm test',
  });
  await daemon.send({
    type: 'ask',
    id: 'a2',
    title: 'run a command',
    detail: 'npm run check',
    why: '',
    admin: false,
    kind: 'shell',
    rule: '',
  });
  await daemon.until(() => written().includes('npm test'));
  // no pictures here: the small face in half blocks
  assert.ok(written().includes('▀') && !written().includes('a=p,'));
  term.input.write('\r');
  await new Promise((r) => setTimeout(r, 450));
  assert.ok(!daemon.got.some((m) => m.type === 'answer'));
  term.input.write('\r');
  await daemon.until(() => daemon.got.some((m) => m.type === 'answer'));
  assert.deepEqual(daemon.got.at(-1), { type: 'answer', id: 'a1', yes: true });
  await daemon.until(() => written().includes('npm run check'));
  await new Promise((r) => setTimeout(r, 450));
  term.input.write('\x1b');
  await daemon.until(() => daemon.got.filter((m) => m.type === 'answer').length === 2);
  assert.deepEqual(daemon.got.at(-1), { type: 'answer', id: 'a2', yes: false });
  await daemon.send({ type: 'done', text: 'Fait.', cmds: [] });
  term.input.write('\x04');
  assert.equal(await exit, 0);
  daemon.close();
});

test('at 80 x 24 a card under a long reply shows from its top; at exit no picture stays, the exchange is text', async () => {
  const { daemon, sock, term, written } = await setup(80, 24, KITTY);
  const exit = chatLive(sock, term, fakeClips(), opts);
  await daemon.send({ type: 'history', messages: [] });
  await daemon.send({ type: 'user', text: 'lance les tests', at: 1, session: 's' });
  await daemon.send({ type: 'delta', text: Array.from({ length: 30 }, (_, i) => `ligne ${i}`).join('\n\n') });
  await daemon.send({
    type: 'ask',
    id: 'a1',
    title: 'run a command',
    detail: 'npm test',
    why: '',
    admin: false,
    kind: 'shell',
    rule: '',
  });
  await daemon.until(() => written().includes('npm test'));
  // the small face is a picture over its 16 x 5 cells, no half block
  await daemon.until(() => written().includes(',c=16,r=5,'), 'the face placed');
  assert.match(written(), /\x1b_Ga=t,f=100,i=\d+,q=2,m=[01];iVBOR/);
  assert.ok(!written().includes('▀'));
  const vt = new Vt(80, 24);
  vt.write(written());
  assert.ok(
    vt.text().some((l) => l.includes('BMO asks · run a command')),
    vt.text().join('\n'),
  );
  await new Promise((r) => setTimeout(r, 450));
  term.input.write('n');
  await daemon.send({ type: 'done', text: '', cmds: [] });
  term.input.write('\x04');
  assert.equal(await exit, 0);
  vt.write(written().slice(vt.length));
  assert.equal(vt.placements.length, 0);
  assert.ok([...vt.scrolled(), ...vt.text()].some((l) => l.includes('> lance les tests')));
  daemon.close();
});

test('a resize erases the block and draws it whole again at the new size', async () => {
  const { daemon, sock, term, written } = await setup(120, 36, ALACRITTY);
  const exit = chatLive(sock, term, fakeClips(), opts);
  await daemon.send({ type: 'history', messages: [] });
  await daemon.until(() => written().includes('BEEP!'));
  const before = written().length;
  term.output.columns = 80;
  term.output.rows = 24;
  term.output.emit('resize');
  await daemon.until(() => written().slice(before).includes('BEEP!'));
  const after = written().slice(before);
  assert.match(after, /\x1b\[\d+;1H\x1b\[J/);
  // 80 columns: the small face and its words
  assert.match(after, /BMO.* · idle/);
  term.input.write('\x04');
  assert.equal(await exit, 0);
  daemon.close();
});

test('piped, bmo prints plain text: no escape, no BMO', async () => {
  // the daemon's socket where the command looks for it (isolate.ts points XDG_RUNTIME_DIR to a temp folder)
  const path = join(process.env.XDG_RUNTIME_DIR as string, 'heybmo.sock');
  const daemon = await fakeDaemon(path);
  const p = spawn(process.execPath, [join(import.meta.dirname, '../src/term/main.ts'), 'quelle', 'heure'], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, COLORTERM: 'truecolor' },
  });
  let out = '';
  p.stdout.on('data', (d) => {
    out += d;
  });
  await daemon.until(() => daemon.got.some((m) => m.type === 'say'));
  await daemon.send({ type: 'user', text: 'quelle heure', at: 1, session: 's' });
  await daemon.send({ type: 'delta', text: 'Il est 3 h.' });
  await daemon.send({ type: 'done', text: 'Il est 3 h.', cmds: [] });
  const [code] = await once(p, 'exit');
  assert.equal(code, 0);
  assert.equal(out, 'Il est 3 h.\n');
  daemon.close();
});

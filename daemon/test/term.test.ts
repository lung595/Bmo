// The terminal's BMO (src/term): frames to cells, the redraw of what changed, plain text when piped, the inline
// region that leaves only the reply, the card's [y/N], a resize and Ctrl+C. A fake daemon on a temp socket.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { createConnection, createServer, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough, Writable } from 'node:stream';
import { test } from 'node:test';
import { readLines, writeLine } from '../src/json-lines.ts';
import { askLive, SHOW } from '../src/term/ask.ts';
import { cellsOf, paint, wrap } from '../src/term/cells.ts';
import type { Clips, Frame } from '../src/term/frames.ts';
import { Stage } from '../src/term/stage.ts';

const RED = [255, 0, 0, 255];
const BLUE = [0, 0, 255, 255];
const NONE = [0, 0, 0, 0];
const frame = (...px: number[][]): Frame => Uint8Array.from(px.flat());

test('a frame becomes half blocks: top pixel the foreground, bottom one the background, transparent the terminal', () => {
  // 2 x 2: red over blue, then transparent over red
  assert.deepEqual(cellsOf(frame(RED, NONE, BLUE, RED), 2, 2, 'truecolor'), [
    '\x1b[38;2;255;0;0;48;2;0;0;255m▀',
    '\x1b[0;38;2;255;0;0m▄',
  ]);
  assert.deepEqual(cellsOf(frame(NONE, NONE), 1, 2, 'truecolor'), ['\x1b[0m ']);
  // 256 colours: the cube's pure red and blue
  assert.deepEqual(cellsOf(frame(RED, BLUE), 1, 2, '256'), ['\x1b[38;5;196;48;5;21m▀']);
});

test('a redraw writes only the cells that changed, and parks the cursor back at the top left', () => {
  const a = ['A', 'B', 'C', 'D'].map((g) => `\x1b[0m${g}`);
  const b = [...a];
  b[3] = '\x1b[0mX';
  assert.equal(paint(a, b, 2), '\x1b[1B\x1b[2G\x1b[0mX\x1b[0m\x1b[1A\r');
  assert.equal(paint(a, a, 2), '');
  // all of it the first time, the colours of a run written once
  assert.equal(paint(null, a, 2, 3), '\x1b[4G\x1b[0mAB\x1b[1B\x1b[4GCD\x1b[0m\x1b[1A\r');
});

test('the reply wraps at spaces, a long word is cut', () => {
  assert.deepEqual(wrap('le chat dort ici', 7), ['le chat', 'dort', 'ici']);
  assert.deepEqual(wrap('abcdefghij\nx', 4), ['abcd', 'efgh', 'ij', 'x']);
});

// Two frames a clip, 2 x 2 pixels: he moves between them
const fakeClips = (): Clips => {
  const c = { frames: [frame(RED, RED, BLUE, BLUE), frame(BLUE, BLUE, RED, RED)], loop: true };
  return { width: 2, height: 2, get: (n) => (['idle', 'busy', 'talk', 'wave'].includes(n) ? c : null) };
};

test("the daemon's acts play his clips over his state, a move as many times as asked, then he is back", () => {
  // one frame a clip, each its own colour: the cell says which clip plays
  const named: Record<string, number> = {
    idle: 8,
    busy: 16,
    backflip: 24,
    'mood:happy': 32,
    'skate:ollie': 40,
    skate: 48,
  };
  const clips: Clips = {
    width: 1,
    height: 2,
    get: (n) => (n in named ? { loop: false, frames: [frame([named[n], 0, 0, 255], [0, 0, 0, 255])] } : null),
  };
  const stage = new Stage(clips, 'truecolor');
  const playing = () => /38;2;(\d+);/.exec(stage.next(0)[0])?.[1];
  assert.equal(playing(), '8');
  stage.busy = true;
  assert.equal(playing(), '16');
  stage.hear({ type: 'act', move: 'backflip', mood: '', times: 2 });
  stage.hear({ type: 'act', move: '', mood: 'happy' });
  stage.hear({ type: 'act', move: 'skate', mood: '', tricks: ['ollie'] });
  stage.hear({ type: 'act', move: 'skate', mood: '', tricks: ['kickflip'] });
  // a move not drawn is skipped
  stage.hear({ type: 'act', move: 'moonwalk', mood: '' });
  assert.deepEqual(
    [playing(), playing(), playing(), playing(), playing(), playing()],
    ['24', '24', '32', '40', '48', '16'],
  );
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
  const until = async (ok: () => boolean) => {
    for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 10));
    assert.ok(ok(), 'waited too long');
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

function fakeTerm() {
  const input = new PassThrough() as unknown as NodeJS.ReadStream & PassThrough;
  let written = '';
  const output = new Writable({
    write(chunk, _enc, done) {
      written += chunk.toString();
      done();
    },
  }) as unknown as NodeJS.WriteStream;
  output.columns = 40;
  output.rows = 10;
  return { term: { input, output }, written: () => written };
}

async function setup() {
  const path = join(mkdtempSync(join(tmpdir(), 'bmo-term-')), 'd.sock');
  const daemon = await fakeDaemon(path);
  const sock = createConnection(path);
  await once(sock, 'connect');
  const t = fakeTerm();
  return { daemon, sock, ...t };
}

test('bmo "…" plays him inline while he answers, then erases him: only the reply stays', async () => {
  const { daemon, sock, term, written } = await setup();
  const exit = askLive('quelle heure', sock, term, fakeClips(), 'truecolor');
  await daemon.until(() => daemon.got.some((m) => m.type === 'say'));
  assert.deepEqual(daemon.got[0], { type: 'say', text: 'quelle heure' });
  await daemon.send({ type: 'user', text: 'quelle heure', at: 1, session: 's' });
  await daemon.send({ type: 'delta', text: 'Il est ' });
  await daemon.send({ type: 'delta', text: '3 h.' });
  await daemon.until(() => written().includes('Il est 3 h.'));
  await daemon.send({ type: 'done', text: 'Il est 3 h.', cmds: [] });
  assert.equal(await exit, 0);
  const out = written();
  assert.ok(out.includes('▀'), 'he was drawn');
  // the end: the region erased from its top, the reply, the cursor back
  assert.ok(out.endsWith(`\x1b[0m\x1b[JIl est 3 h.\n${SHOW}`), JSON.stringify(out.slice(-60)));
  daemon.close();
});

test("a tool's card is a [y/N] question in the terminal, its answer goes to the daemon", async () => {
  const { daemon, sock, term, written } = await setup();
  const exit = askLive('mets à jour', sock, term, fakeClips(), 'truecolor');
  await daemon.send({ type: 'user', text: 'mets à jour', at: 1, session: 's' });
  await daemon.send({ type: 'ask', id: 'c1', title: 'Run a command', detail: 'sudo dnf upgrade', why: 'updates' });
  await daemon.until(() => written().includes('Allow? [y/N] '));
  term.input.write('y');
  await daemon.until(() => daemon.got.some((m) => m.type === 'answer'));
  assert.deepEqual(daemon.got.at(-1), { type: 'answer', id: 'c1', yes: true });
  assert.ok(written().includes('sudo dnf upgrade\n'));
  await daemon.send({ type: 'done', text: 'Fait.', cmds: [] });
  assert.equal(await exit, 0);
  daemon.close();
});

test('a resize erases the region and draws him whole again', async () => {
  const { daemon, sock, term, written } = await setup();
  const exit = askLive('salut', sock, term, fakeClips(), 'truecolor');
  await daemon.until(() => written().includes('▀'));
  const before = written().length;
  term.output.emit('resize');
  const after = written().slice(before);
  // erased, then every cell drawn (both of the row)
  assert.ok(after.startsWith('\x1b[0m\x1b[J'));
  assert.equal((after.match(/▀/g) ?? []).length, 2);
  await daemon.send({ type: 'user', text: 'salut', at: 1, session: 's' });
  await daemon.send({ type: 'done', text: 'Salut !', cmds: [] });
  assert.equal(await exit, 0);
  daemon.close();
});

test('Ctrl+C stops the reply, keeps what came and gives the terminal back', async () => {
  const { daemon, sock, term, written } = await setup();
  const exit = askLive('raconte', sock, term, fakeClips(), 'truecolor');
  await daemon.send({ type: 'user', text: 'raconte', at: 1, session: 's' });
  await daemon.send({ type: 'delta', text: 'Il était' });
  await daemon.until(() => written().includes('Il était'));
  term.input.write('\x03');
  assert.equal(await exit, 130);
  await daemon.until(() => daemon.got.some((m) => m.type === 'abort'));
  assert.ok(written().endsWith(`Il était\n${SHOW}`));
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

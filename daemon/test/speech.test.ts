// BMO's voice through the daemon: a fake `claude` streams replies with a <say> block cut mid-tag, a fake Piper
// worker (BMO_PIPER) and a fake pw-play on PATH write what they get to logs, and nothing makes a sound.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';

// the replies, by the message's text: chunks, with a pause in ms before a chunk written as a number
const CLAUDE = `#!/usr/bin/env node
const REPLIES = {
  wifi: ['<s', 'ay>Hi! BMO is he', 're. The Wi-Fi is on.</s', 'ay>', 400, '\\n\\nSalut ! ', 'Le Wi-Fi est activé.'],
  long: ['<say>Step one of the big plan is done. ', 'Step two of the big plan is done. ', 300, 'Step three of the big plan is done. ', 300, 'Step four of the big plan is done. ', 300, 'Step five of the big plan is done.</say> Un deux trois.'],
  en: ['Your Wi-Fi is on. Run \`nmcli\` to see it.'],
  fr: ['Ton Wi-Fi est activé, tout va bien.'],
  open: ['<say>BMO forgot to close it.'],
};
const out = (o) => console.log(JSON.stringify(o));
let queue = Promise.resolve();
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  const t = JSON.parse(l).message.content;
  queue = queue.then(async () => {
    let all = '';
    for (const c of REPLIES[t] || [t]) {
      if (typeof c === 'number') { await new Promise((r) => setTimeout(r, c)); continue; }
      all += c;
      out({ type: 'stream_event', event: { delta: { type: 'text_delta', text: c } } });
    }
    out({ type: 'result', result: all, total_cost_usd: 0, usage: {} });
  });
});
`;
// Piper: one chunk per sentence, 300 ms of silence each, a few phonemes; what it was asked goes to piper.log
const PIPER = `#!/usr/bin/env node
const fs = require('fs'), log = (s) => fs.appendFileSync(process.env.LOG_DIR + '/piper.log', s + '\\n');
const out = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
out({ type: 'ready', sr: 22050 });
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l);
  if (m.type === 'cancel') return log('cancel');
  log(m.text);
  const pcm = Buffer.alloc(22050 * 2 * 0.3).toString('base64');
  const ph = [['^', 0, 0.04], ['m', 0.04, 0.06], ['a', 0.1, 0.1], ['.', 0.2, 0.1]];
  setTimeout(() => {
    for (const s of m.text.split(/(?<=[.!?])\\s+/)) out({ type: 'chunk', id: m.id, pcm, phonemes: ph });
    out({ type: 'done', id: m.id });
  }, 10);
});
`;
// pw-play: its pid and arguments, then the bytes it got; it "plays" until its input ends
const PWPLAY = `#!/usr/bin/env node
const fs = require('fs'), log = (s) => fs.appendFileSync(process.env.LOG_DIR + '/pw-play.log', s + '\\n');
log('start ' + process.pid + ' ' + process.argv.slice(2).join(' '));
// a file to play (a recorded line): it "plays" for 200 ms
const file = process.argv.slice(2).find((a) => a.endsWith('.wav'));
if (file) setTimeout(() => { log('end ' + process.pid + ' file'); process.exit(0); }, 200);
let n = 0;
process.stdin.on('data', (d) => { n += d.length; });
process.stdin.on('end', () => setTimeout(() => { log('end ' + process.pid + ' ' + n); process.exit(0); }, 50));
`;
const PWREC = `#!/usr/bin/env node
const t = setInterval(() => process.stdout.write(Buffer.alloc(1280)), 40);
process.on('SIGINT', () => { clearInterval(t); process.exit(0); });
`;

async function daemon(extra: Record<string, string> = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-s-'));
  for (const [name, body] of [
    ['claude', CLAUDE],
    ['piper', PIPER],
    ['pw-play', PWPLAY],
    ['pw-record', PWREC],
  ]) {
    await writeFile(join(dir, name), body);
    await chmod(join(dir, name), 0o755);
  }
  const env = {
    ...process.env,
    PATH: dir + ':' + process.env.PATH,
    XDG_RUNTIME_DIR: dir,
    BMO_HISTORY: join(dir, 'history.json'),
    BMO_PIPER: join(dir, 'piper'),
    XDG_CONFIG_HOME: join(dir, 'config'),
    XDG_CACHE_HOME: join(dir, 'cache'),
    XDG_DATA_HOME: join(dir, 'data'),
    BMO_WHISPER: '/bin/false',
    BMO_VOICE_LATENCY_MS: '30', // not this machine's output, whatever it is
    LOG_DIR: dir,
    ...extra,
  };
  const d = spawn(process.execPath, [join(import.meta.dirname, '../src/main.ts'), '--serve'], {
    env,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  await new Promise((r) => d.stderr!.once('data', r));
  const c = createConnection(join(dir, 'heybmo.sock')).on('error', () => {});
  const evs: any[] = [];
  const waiters: (() => void)[] = [];
  createInterface({ input: c }).on('line', (l) => {
    evs.push({ ...JSON.parse(l), t: performance.now() });
    for (const w of waiters.splice(0)) w();
  });
  let seen = 0;
  // the next event of this type from where the last wait stopped
  const next = (type: string, pred: (e: any) => boolean = () => true): Promise<any> =>
    new Promise((r) => {
      const look = () => {
        while (seen < evs.length) {
          const e = evs[seen++];
          if (e.type === type && pred(e)) return r(e);
        }
        waiters.push(look);
      };
      look();
    });
  const send = (o: object) => c.write(JSON.stringify(o) + '\n');
  const read = (f: string) => readFile(join(dir, f), 'utf8').catch(() => '');
  const lines = async (f: string) => (await read(f)).split('\n').filter((s) => s);
  const mark = () => evs.length;
  const turn = async (o: object) => {
    const from = mark();
    send({ type: 'say', ...o });
    const done = await next('done');
    return { done, evs: evs.slice(from) };
  };
  const stop = () => {
    c.end();
    d.kill();
  };
  return { dir, evs, next, send, lines, turn, mark, stop };
}

// killed: SIGKILL on its way, or dead (a zombie its parent has not reaped yet, or gone): it can play nothing more
const killed = (pid: number) => {
  try {
    const s = readFileSync(`/proc/${pid}/status`, 'utf8');
    const mask = (k: string) => BigInt(`0x${s.match(new RegExp(`^${k}:\\s*([0-9a-f]+)`, 'm'))?.[1] ?? '0'}`);
    return /^State:\s*[ZX]/m.test(s) || ((mask('SigPnd') | mask('ShdPnd')) & 0x100n) !== 0n;
  } catch {
    return true;
  }
};
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('the block is said, sentence by sentence, before the screen text; never shown nor kept', async () => {
  const b = await daemon();
  try {
    await b.next('config');
    // Dictation (the default): a typed message is not said
    const typed = await b.turn({ text: 'wifi' });
    assert.equal(typed.done.text, 'Salut ! Le Wi-Fi est activé.');
    assert.equal(
      typed.evs
        .filter((e) => e.type === 'delta')
        .map((e) => e.text)
        .join(''),
      'Salut ! Le Wi-Fi est activé.',
    );
    assert.ok(!typed.evs.some((e) => e.type === 'mouth' || e.type === 'speaking'));
    assert.deepEqual(await b.lines('piper.log'), []);

    // a dictated one is, and his voice starts before the screen's text comes (the fake waits 400 ms between)
    const said = await b.turn({ text: 'wifi', dictated: true });
    assert.equal(said.done.text, 'Salut ! Le Wi-Fi est activé.');
    const firstMouth = said.evs.findIndex((e) => e.type === 'mouth');
    const firstDelta = said.evs.findIndex((e) => e.type === 'delta');
    assert.ok(firstMouth >= 0 && firstMouth < firstDelta, 'speaks before the text shows');
    // short sentences wait to go with the next ones, until eight words (four for the first, so the voice starts sooner)
    assert.deepEqual(await b.lines('piper.log'), ['Hi! Beemo is here.', 'The Wi-Fi is on.']);
    for (const e of said.evs.filter((x) => x.type === 'delta')) assert.doesNotMatch(e.text, /<|say>/);

    // the mouth: one track per sentence, each starting when the one before ends
    await b.next('speaking', (e) => e.on === false);
    const mouths = b.evs.filter((e) => e.type === 'mouth');
    assert.equal(mouths.length, 3);
    // (the lips shut 66 ms before the a, a little ahead of the m's own time)
    assert.deepEqual(mouths[0].shapes, [
      [0, 'rest', 1],
      [34, 'closed', 1],
      [100, 'open', 1],
      [200, 'rest', 1],
    ]);
    assert.equal(mouths[0].len, 300);
    assert.equal(mouths[1].at, mouths[0].at + 300);
    assert.equal(mouths[2].at, mouths[1].at + 300);
    assert.ok(Math.abs(mouths[0].at - Date.now()) < 5000, 'on the epoch clock');
    // pw-play got both sentences and ended on its own
    const play = await b.lines('pw-play.log');
    assert.match(play[0], /^start \d+ --raw --rate 22050 --channels 1 --format s16/);
    // (50 ms of silence first: his mouth is ahead of his voice)
    assert.match(play.at(-1)!, /^end \d+ 41896$/);

    // the history keeps the screen's text only, and so does a chat that connects later
    // (written 500 ms after the last change)
    const history = async () => JSON.parse(await readFile(join(b.dir, 'history.json'), 'utf8').catch(() => '{}'));
    for (let i = 0; i < 150 && (await history()).history?.length !== 4; i++) await wait(20);
    const saved = await history();
    assert.deepEqual(
      saved.history.map((m: any) => m.text),
      ['wifi', 'Salut ! Le Wi-Fi est activé.', 'wifi', 'Salut ! Le Wi-Fi est activé.'],
    );
    const c2 = createConnection(join(b.dir, 'heybmo.sock'));
    const h = await new Promise<any>((r) => createInterface({ input: c2 }).once('line', (l) => r(JSON.parse(l))));
    c2.end();
    assert.doesNotMatch(JSON.stringify(h), /say>/);
  } finally {
    b.stop();
  }
});

test('Off, Dictation, Always; gag and fall lines; the fallback without a block', async () => {
  const b = await daemon();
  try {
    await b.next('config');
    b.send({ type: 'set', voice: 'always' });
    assert.equal((await b.next('config')).voice, 'always');
    await b.turn({ text: 'wifi' });
    assert.equal((await b.lines('piper.log')).length, 2, 'always: a typed message is said');
    await b.next('speaking', (e) => !e.on);

    // a fall's line, while nothing else is said
    b.send({ type: 'speak', text: 'Hey! No pushing BMO!' });
    await b.next('speaking', (e) => !e.on);
    assert.equal((await b.lines('piper.log')).at(-1), 'Hey! No pushing Beemo!');

    // a message read aloud from the chat's menu: said whole, sentence by sentence, past a gag line's 200 characters
    const read = ['one', 'two', 'three', 'four', 'five'].map(
      (n) => `Part ${n} of the message read aloud goes on for a while.`,
    );
    b.send({ type: 'speak', text: read.join(' ') });
    await b.next('speaking', (e) => !e.on);
    assert.deepEqual((await b.lines('piper.log')).slice(-5), read);

    // no block: a short English first sentence is said alone, French says nothing
    await b.turn({ text: 'en' });
    await b.next('speaking', (e) => !e.on);
    assert.equal((await b.lines('piper.log')).at(-1), 'Your Wi-Fi is on.');
    const before = (await b.lines('piper.log')).length;
    await b.turn({ text: 'fr' });
    await wait(100);
    assert.equal((await b.lines('piper.log')).length, before);
    // a block never closed: said, and its text is the reply's too so the screen is not empty
    const open = await b.turn({ text: 'open' });
    assert.equal(open.done.text, 'BMO forgot to close it.');
    await b.next('speaking', (e) => !e.on);
    assert.equal((await b.lines('piper.log')).at(-1), 'Beemo forgot to close it.');

    // Off: nothing, not even a gag
    b.send({ type: 'set', voice: 'off' });
    assert.equal((await b.next('config')).voice, 'off');
    const n = (await b.lines('piper.log')).length;
    await b.turn({ text: 'wifi', dictated: true });
    const plays = (await b.lines('pw-play.log')).length;
    b.send({ type: 'speak', text: 'Hey!' });
    // (a pw-play started by mistake logs once Node has booted)
    await wait(300);
    assert.equal((await b.lines('piper.log')).length, n);
    assert.equal((await b.lines('pw-play.log')).length, plays, 'off: the recorded hey is not played');

    // the voice changes during a reply without stopping the session
    b.send({ type: 'set', voice: 'dictation' });
    const cf = await b.next('config');
    assert.equal(cf.voice, 'dictation');
    assert.equal(cf.voiceReady, true);
    assert.ok(!b.evs.some((e) => e.type === 'error'), JSON.stringify(b.evs.filter((e) => e.type === 'error')));
  } finally {
    b.stop();
  }
});

// he goes quiet at once: pw-play is killed before he says he stopped, the rest of the reply is not said
for (const [how, msg] of [
  ['typing', { type: 'hush' }],
  ['talking', { type: 'listen', on: true }],
  ['a new message', { type: 'say', text: 'fr' }],
] as const)
  test(`interrupted by ${how}`, async () => {
    const b = await daemon();
    try {
      await b.next('config');
      b.send({ type: 'say', text: 'long', dictated: true });
      await b.next('speaking', (e) => e.on);
      while (!(await b.lines('pw-play.log')).length) await wait(5);
      const pid = Number((await b.lines('pw-play.log'))[0].split(' ')[1]);
      assert.ok(alive(pid));
      const t0 = performance.now();
      b.send(msg);
      // the daemon kills it and says he stopped in one step: killed by then, however loaded the PC (a time limit
      // measured the scheduler: 220 ms at worst under load, the kill itself first)
      await b.next('speaking', (e) => !e.on);
      assert.ok(killed(pid), 'pw-play still playing when he said he stopped');
      const ms = performance.now() - t0;
      // only a stop put off to the end of the sentence takes this long
      assert.ok(ms < 1000, `he stopped ${ms.toFixed(1)} ms after the message`);
      console.log(`# ${how}: he stopped ${ms.toFixed(1)} ms after the message`);
      await b.next('done');
      await wait(100);
      const said = await b.lines('piper.log');
      assert.ok(said.includes('cancel'));
      assert.ok(
        !said.includes('Step four of the big plan is done.') && !said.includes('Step five of the big plan is done.'),
        said.join('|'),
      );
      assert.equal((await b.lines('pw-play.log')).filter((l) => l.startsWith('start')).length, 1);
      if (how === 'talking') b.send({ type: 'listen', cancel: true });
    } finally {
      b.stop();
    }
  });

// "Hey!" is a recording (assets/voice/hey.wav), played as it is: Piper is not asked, a hush cuts it
test('a recorded line is played from its file, and hushed like a said one', async () => {
  const b = await daemon();
  try {
    await b.next('config');
    b.send({ type: 'set', voice: 'always' });
    await b.next('config');
    b.send({ type: 'speak', text: 'Hey!' });
    await b.next('speaking', (e) => e.on);
    const starts = async () => (await b.lines('pw-play.log')).filter((l) => l.startsWith('start'));
    while (!(await starts()).length) await wait(5);
    const start = (await starts())[0];
    assert.match(start, /assets\/voice\/hey\.wav$/);
    assert.ok(!(await b.lines('piper.log')).includes('Hey!'), 'Piper is not asked for a recorded line');
    await b.next('speaking', (e) => !e.on);

    // cut at once by a hush
    b.send({ type: 'speak', text: 'Hey!' });
    await b.next('speaking', (e) => e.on);
    while ((await starts()).length < 2) await wait(5);
    const pid = Number((await starts()).at(-1)!.split(' ')[1]);
    b.send({ type: 'hush' });
    await b.next('speaking', (e) => !e.on);
    await wait(30);
    assert.equal(alive(pid), false);
  } finally {
    b.stop();
  }
});

// A song is a recording too (assets/voice/songs): its act and its mouth go out as it starts, a hush cuts it; with
// Voice off the face sings it alone
test('a song plays its take with its act and mouth; a hush stops it; Voice off: the act alone', async () => {
  const b = await daemon();
  try {
    await b.next('config');
    b.send({ type: 'set', voice: 'always' });
    await b.next('config');
    b.send({ type: 'sing', song: 'we-wish-you' });
    const sing = await b.next('sing');
    assert.equal(sing.id, 'we-wish-you');
    const mouth = await b.next('mouth');
    assert.equal(mouth.at, sing.at);
    assert.deepEqual(mouth.shapes[0], [0, 'rest']);
    const starts = async () => (await b.lines('pw-play.log')).filter((l) => l.startsWith('start'));
    while (!(await starts()).length) await wait(5);
    assert.match((await starts())[0], /assets\/voice\/songs\/we-wish-you\.flac$/);
    const pid = Number((await starts())[0].split(' ')[1]);
    b.send({ type: 'hush' });
    await b.next('speaking', (e) => !e.on);
    await wait(30);
    assert.equal(alive(pid), false);

    b.send({ type: 'set', voice: 'off' });
    await b.next('config');
    b.send({ type: 'sing', song: 'random' });
    assert.ok((await b.next('sing')).id);
    await b.next('mouth');
    // (a pw-play started by mistake logs once Node has booted)
    await wait(300);
    assert.equal((await starts()).length, 1, 'no sound with Voice off');
  } finally {
    b.stop();
  }
});

// The winter sweater's line is a recording too (assets/voice/warm.wav), said at the end of the scene
test('the sweater line plays its recording', async () => {
  const b = await daemon();
  try {
    await b.next('config');
    b.send({ type: 'set', voice: 'always' });
    await b.next('config');
    b.send({ type: 'speak', text: 'BMO is so warm!' });
    await b.next('speaking', (e) => e.on);
    // its mouth: warm.json's marks on the recording's own length (38208 frames at 24 kHz)
    const m = await b.next('mouth');
    assert.equal(m.len, 1592);
    assert.ok(m.shapes.some(([, s]: [number, string]) => s !== 'rest'));
    await b.next('speaking', (e) => !e.on);
    const played = (await b.lines('pw-play.log')).filter((l) => l.startsWith('start'));
    assert.equal(played.length, 1);
    assert.match(played[0], /assets\/voice\/warm\.wav$/);
    assert.deepEqual(await b.lines('piper.log'), []);
  } finally {
    b.stop();
  }
});

// The rizz line is a recording too (assets/voice/rizz.wav), with either engine. Without its file Piper says it, from
// the words it says right: written as shown, "needy, huh?" comes out "needy health?" (speech.ts PIPER_SAYS)
test('the rizz line plays its recording; without it, Piper gets words it says right', async () => {
  for (const clips of ['', '/nonexistent/clips']) {
    const b = await daemon(clips ? { BMO_VOICE_CLIPS: clips } : {});
    try {
      await b.next('config');
      b.send({ type: 'set', voice: 'always' });
      await b.next('config');
      b.send({ type: 'speak', text: 'Feeling needy, huh?' });
      await b.next('speaking', (e) => e.on);
      await b.next('speaking', (e) => !e.on);
      const played = (await b.lines('pw-play.log')).filter((l) => l.startsWith('start'));
      const asked = await b.lines('piper.log');
      if (clips) {
        assert.deepEqual(asked, ['Feeling needy... huh?']);
        assert.ok(!played.some((l) => l.endsWith('.wav')));
      } else {
        assert.equal(played.length, 1);
        assert.match(played[0], /assets\/voice\/rizz\.wav$/);
        assert.deepEqual(asked, []);
      }
    } finally {
      b.stop();
    }
  }
});

// PipeWire's report of the output (a fake pw-dump), asked as he starts to speak: on earphones that hold the sound
// 1 s his mouth is timed that much later than on a wired output, and it is not sent to rest before the sound is out
test('his mouth follows the output: later on a Bluetooth one, and until its sound is heard', async () => {
  const timing = async (ns: number) => {
    const b = await daemon({ BMO_VOICE_LATENCY_MS: '' });
    try {
      const dump = [
        {
          type: 'PipeWire:Interface:Metadata',
          props: { 'metadata.name': 'default' },
          metadata: [{ key: 'default.audio.sink', value: { name: 'out' } }],
        },
        {
          id: 5,
          info: {
            props: { 'media.class': 'Audio/Sink', 'node.name': 'out' },
            params: { Latency: [{ direction: 'Input', minNs: ns, maxNs: ns }] },
          },
        },
      ];
      await writeFile(join(b.dir, 'pw-dump'), `#!/bin/sh\ncat <<'EOF'\n${JSON.stringify(dump)}\nEOF\n`);
      await chmod(join(b.dir, 'pw-dump'), 0o755);
      await b.next('config');
      b.send({ type: 'set', voice: 'always' });
      await b.next('config');
      // the first line asks PipeWire; the second is timed on its answer
      let mouth: any, off: any;
      for (const text of ['One.', 'Two.']) {
        b.send({ type: 'speak', text });
        mouth = await b.next('mouth');
        off = await b.next('speaking', (e) => !e.on);
      }
      return { ahead: mouth.at - (performance.timeOrigin + mouth.t), tail: off.t - mouth.t };
    } finally {
      b.stop();
    }
  };
  const wired = await timing(10e6);
  const buds = await timing(1000e6);
  // 990 ms more held by the output: the mouth's track that much later, and the rest that much later too. Each run
  // is a daemon of its own, timed by when the test read its events: a margin wide enough for a loaded PC
  const later = buds.ahead - wired.ahead;
  assert.ok(later > 800, `the mouth is ${later.toFixed(0)} ms later`);
  assert.ok(buds.tail - wired.tail > 800, `at rest ${(buds.tail - wired.tail).toFixed(0)} ms later`);
  console.log(`# wired: mouth ${wired.ahead.toFixed(0)} ms ahead; Bluetooth 1 s: ${buds.ahead.toFixed(0)} ms`);
});

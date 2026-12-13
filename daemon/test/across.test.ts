// The brains, the voice and the history together: an AI SDK brain (the fake OpenAI server) whose replies carry
// the <say> block, a fake Piper and pw-play that write what they get to logs, deletions that reach the brain's
// own messages, and Stop that silences him.
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { type Client, type Daemon, type FakeServer, fakeOpenAI, startDaemon } from './fakes.ts';

// Piper: one chunk of 300 ms per text, logged; pw-play: its pid, then plays until its input ends
const PIPER = `#!/usr/bin/env node
const fs = require('fs'), log = (s) => fs.appendFileSync(process.env.LOG_DIR + '/piper.log', s + '\\n');
const out = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
out({ type: 'ready', sr: 22050 });
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l);
  if (m.type === 'cancel') return log('cancel');
  log(m.text);
  const pcm = Buffer.alloc(22050 * 2 * 0.3).toString('base64');
  setTimeout(() => {
    out({ type: 'chunk', id: m.id, pcm, phonemes: [['a', 0, 0.2]] });
    out({ type: 'done', id: m.id });
  }, 10);
});
`;
const PWPLAY = `#!/usr/bin/env node
const fs = require('fs'), log = (s) => fs.appendFileSync(process.env.LOG_DIR + '/pw-play.log', s + '\\n');
log('start ' + process.pid);
process.stdin.on('data', () => {});
process.stdin.on('end', () => setTimeout(() => process.exit(0), 50));
`;

const KEY = 'sk-test-SECRET-0123456789-1a2b';
let ai: FakeServer;
before(async () => {
  ai = await fakeOpenAI();
});
after(() => ai.close());

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const lastBody = () => ai.seen.filter((s) => s.body?.stream).at(-1)!.body;

// a daemon with his voice (fake), on the fake OpenAI with a key
async function onOpenAI(dir?: string): Promise<{ d: Daemon; c: Client; lines: (f: string) => Promise<string[]> }> {
  dir ??= await mkdtemp(join(tmpdir(), 'bmo-x-'));
  await mkdir(join(dir, 'bin'), { recursive: true });
  await writeFile(join(dir, 'piper'), PIPER);
  await writeFile(join(dir, 'bin', 'pw-play'), PWPLAY);
  await chmod(join(dir, 'piper'), 0o755);
  await chmod(join(dir, 'bin', 'pw-play'), 0o755);
  const d = await startDaemon({
    dir,
    extra: { BMO_PIPER: join(dir, 'piper'), LOG_DIR: dir, BMO_VOICE_LATENCY_MS: '30' },
  });
  const c = await d.client();
  await c.next('config');
  c.send({ type: 'setUrl', provider: 'openai', url: `${ai.url}/v1` });
  await c.next('config');
  c.send({ type: 'setKey', provider: 'openai', key: KEY });
  await c.next('config');
  c.send({ type: 'set', provider: 'openai', model: 'model-a' });
  await c.next('config');
  const lines = async (f: string) =>
    (await readFile(join(dir, f), 'utf8').catch(() => '')).split('\n').filter((s) => s);
  return { d, c, lines };
}

test('an AI SDK brain: its <say> block is said, never shown nor kept in the timeline', async () => {
  ai.script([{ text: ['<s', 'ay>Hi from the ', 'cloud.</s', 'ay>', 'Salut ', "d'en haut !"] }]);
  const { d, c, lines } = await onOpenAI();
  try {
    c.send({ type: 'set', voice: 'always' });
    assert.equal((await c.next('config')).voice, 'always');
    c.send({ type: 'say', text: 'hello' });
    const done = await c.next('done');
    assert.equal(done.text, "Salut d'en haut !");
    for (const e of c.evs.filter((x) => x.type === 'delta')) assert.doesNotMatch(e.text, /<|say>/);
    await c.next('speaking');
    assert.deepEqual(await lines('piper.log'), ['Hi from the cloud.']);
    // the prompt asks every brain for the block
    assert.match(lastBody().messages[0].content, /<say mood=/);
    await d.stop();
    const saved = JSON.parse(await readFile(join(d.dir, 'history.json'), 'utf8'));
    assert.deepEqual(
      saved.history.map((m: { text: string }) => m.text),
      ['hello', "Salut d'en haut !"],
    );
    // the brain's own messages keep what the model wrote, block included, so it goes on writing it
    assert.match(JSON.stringify(saved.brains.openai), /<say>Hi from the cloud.<\/say>/);
  } finally {
    await d.stop();
  }
});

test('delete with an AI SDK brain: the exchange leaves its messages, the conversation goes on, after a restart too', async () => {
  ai.script([
    { text: ['First.'] },
    { text: ['Second.'] },
    { text: ['Third.'] },
    { text: ['Fourth.'] },
    { text: ['Fifth.'] },
  ]);
  const { d, c } = await onOpenAI();
  let d2: Daemon | null = null;
  try {
    const users: { at: number; session: string }[] = [];
    for (const text of ['one', 'two', 'three']) {
      c.send({ type: 'say', text });
      users.push(await c.next('user'));
      await c.next('done');
    }
    c.send({ type: 'delete', at: users[1].at });
    assert.deepEqual(await c.next('deleted'), { type: 'deleted', at: users[1].at, busy: false });
    c.send({ type: 'say', text: 'four' });
    const four = await c.next('user');
    await c.next('done');
    const contents = () =>
      lastBody()
        .messages.slice(1)
        .map((m: { content: unknown }) => m.content);
    assert.deepEqual(contents(), ['one', 'First.', 'three', 'Third.', 'four']);
    // not a new conversation: the brain could forget it
    assert.equal(four.session, users[0].session);
    await d.stop();
    const saved = JSON.parse(await readFile(join(d.dir, 'history.json'), 'utf8'));
    assert.equal(saved.forget, false);
    assert.doesNotMatch(JSON.stringify(saved), /Second\./);
    // a restarted daemon goes on without it
    d2 = await startDaemon({ dir: d.dir });
    const c2 = await d2.client();
    await c2.next('config');
    c2.send({ type: 'say', text: 'five' });
    assert.equal((await c2.next('done')).text, 'Fifth.');
    assert.deepEqual(contents(), ['one', 'First.', 'three', 'Third.', 'four', 'Fourth.', 'five']);
  } finally {
    await d.stop();
    await d2?.stop();
  }
});

test('delete the reply that streams on an AI SDK brain: it stops and the brain never keeps it', async () => {
  ai.script([{ text: ['Kept.'] }, { text: ['Never '], hang: true }, { text: ['After.'] }]);
  const { d, c } = await onOpenAI();
  try {
    c.send({ type: 'say', text: 'keep' });
    await c.next('user');
    await c.next('delta');
    await c.next('done');
    c.send({ type: 'say', text: 'drop' });
    const u = await c.next('user');
    await c.next('delta');
    c.send({ type: 'delete', at: u.at });
    assert.equal((await c.next('deleted')).busy, false);
    c.send({ type: 'say', text: 'after' });
    assert.equal((await c.next('done')).text, 'After.');
    assert.deepEqual(
      lastBody()
        .messages.slice(1)
        .map((m: { content: unknown }) => m.content),
      ['keep', 'Kept.', 'after'],
    );
  } finally {
    await d.stop();
  }
});

test('Stop silences him: the reply and his voice stop together', async () => {
  ai.script([
    {
      text: ['<say>Step one of the big plan is done. ', 'Step two of the big plan is done. ', 'Step three is here. '],
      hang: true,
    },
  ]);
  const { d, c, lines } = await onOpenAI();
  try {
    c.send({ type: 'say', text: 'count', dictated: true });
    await c.next('speaking');
    while (!(await lines('pw-play.log')).length) await wait(5);
    const pid = Number((await lines('pw-play.log'))[0].split(' ')[1]);
    assert.ok(alive(pid));
    const t0 = performance.now();
    c.send({ type: 'abort' });
    while (alive(pid) && performance.now() - t0 < 2000) await wait(1);
    assert.ok(performance.now() - t0 < 200, 'pw-play is gone at once');
    assert.equal((await c.next('speaking')).on, false);
    await c.next('done');
    await wait(100);
    assert.ok((await lines('piper.log')).includes('cancel'));
    assert.equal((await lines('pw-play.log')).length, 1, 'nothing more is played');
  } finally {
    await d.stop();
  }
});

// The lasagnes, end to end: a daemon in a sandbox with Sands installed (its README and QML), a fake dms that answers
// as Sands does, the real bmo-pc, and a fake model server. Before: the small model ran "add 30", Sands said "No
// timer", the chat showed a check. Now: the guides are made at start, the failed call is a red row, the big model
// takes the turn with the guide, starts the timer and reads it back. And the quick command does it with no model.
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { type Client, type Daemon, type FakeServer, fakeOpenAI, startDaemon } from './fakes.ts';
import { makeDesk } from './guides-desk.ts';

const STATUS =
  '{"count":1,"ringing":false,"timers":[{"id":1,"label":"Lasagnes","phase":"running","remaining":1800,"total":1800}]}';
// Sands as dms answers for it; status shows a timer once one was started
const DMS = `here=$(dirname "$0")
case "$*" in
  "ipc show") printf 'target smartTimer\n  function start(text: string): string\n  function stop(): string\n  function add(minutes: int): string\n  function status(): string\n' ;;
  "--version") echo "dms 2.1.2" ;;
  "ipc call smartTimer add 30") echo "No timer" ;;
  "ipc call smartTimer start 30 min lasagnes") touch "$here/started"; echo "Started: 30 min - Lasagnes" ;;
  "ipc call smartTimer status") if [ -e "$here/started" ]; then echo '${STATUS}'; else echo '{"count":0,"ringing":false,"timers":[]}'; fi ;;
esac
`;

let ai: FakeServer;
before(async () => {
  ai = await fakeOpenAI();
});
after(() => ai.close());

// a daemon on the fake model server: the small model and the big one, Sands in the plugins folder, the cards said
// yes to as they come
async function desk(quick: boolean): Promise<{ d: Daemon; c: Client }> {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-lasagnes-'));
  const sands = (await makeDesk()).plugins;
  await mkdir(join(dir, 'config', 'dms', 'plugins'), { recursive: true });
  await cp(join(sands, 'smartTimer'), join(dir, 'config', 'dms', 'plugins', 'smartTimer'), { recursive: true });
  await mkdir(join(dir, 'config', 'heybmo'), { recursive: true });
  await writeFile(
    join(dir, 'config', 'heybmo', 'providers.json'),
    JSON.stringify({
      provider: 'openai',
      model: 'model-a',
      urls: { openai: `${ai.url}/v1/` },
      speed: {
        quick,
        profile: false,
        warm: false,
        routing: { on: true, small: { provider: 'openai', model: 'model-small' } },
      },
    }),
  );
  // no claude here: a summary would never reach a real model
  const d = await startDaemon({
    dir,
    speed: true,
    dms: DMS,
    claude: '#!/bin/sh\nexit 1\n',
    extra: { BMO_GUIDES: 'on' },
  });
  // slower when every test runs at once
  for (let i = 0; i < 800 && !d.log().includes('guides ready'); i++) await new Promise((r) => setTimeout(r, 25));
  assert.match(d.log(), /bmo: guides ready \(1 targets\)/);
  const c = await d.client();
  await c.next('config');
  c.send({ type: 'setKey', provider: 'openai', key: 'sk-test-0123456789' });
  await c.next('config');
  void (async () => {
    while (c.socket.readyState === 'open') {
      const a = await c.next('ask', 500).catch(() => null);
      if (a) c.send({ type: 'answer', id: a.id, yes: true });
    }
  })();
  return { d, c };
}
const dmsLog = async (d: Daemon) =>
  (await readFile(join(d.dir, 'bin', 'dms.log'), 'utf8'))
    .split('\n')
    // the calls to Sands (a card opens the Island: heybmo show)
    .filter((l) => l.startsWith('ipc call smartTimer'));

test('the lasagnes: add 30 fails red, the big model takes the turn with the guide, starts, reads back', async () => {
  const t0 = Date.now();
  ai.script((req) => {
    if (req.body.model === 'model-small')
      return {
        text: ['Je lance le minuteur. '],
        calls: [{ name: 'dms_ipc', args: { target: 'smartTimer', function: 'add', args: [30] } }],
      };
    // the big model: the right call, then the answer once the tool said it started
    return req.body.messages.at(-1).role === 'tool'
      ? { text: ["C'est parti : 30 min pour les lasagnes."] }
      : { calls: [{ name: 'dms_ipc', args: { target: 'smartTimer', function: 'start', args: ['30 min lasagnes'] } }] };
  });
  const { d, c } = await desk(false);
  try {
    c.send({ type: 'say', text: 'mets un minuteur de 30 minutes pour les lasagnes' });
    const done = await c.next('done', 30000);
    const ms = Date.now() - t0;
    assert.equal(done.by, 'model-a · after model-small failed');
    // one clean reply: the big model's replaces the small one's words
    assert.equal(done.text, "C'est parti : 30 min pour les lasagnes.");
    // the rows: the failed one red with Sands' words, the good one with the state read back
    assert.deepEqual(
      done.cmds.map((x: any) => [x.command, x.failed]),
      [
        ['dms ipc call smartTimer add 30', 'No timer'],
        ["dms ipc call smartTimer start '30 min lasagnes'", undefined],
      ],
    );
    assert.match(done.cmds[1].out, /Started: 30 min - Lasagnes\s+Read back with status: \{"count":1/);
    assert.deepEqual(await dmsLog(d), [
      'ipc call smartTimer add 30',
      'ipc call smartTimer start 30 min lasagnes',
      'ipc call smartTimer status',
    ]);
    // what each model read: the targets in the prompt, the failure and its guide for the big one
    const asked = ai.seen.filter((s) => s.body?.stream);
    assert.deepEqual(
      asked.map((s) => s.body.model),
      ['model-small', 'model-a', 'model-a'],
    );
    assert.match(
      asked[0].body.messages[0].content,
      /- smartTimer \(Sands: An hourglass timer for the bar\.\): start, stop, add, status/,
    );
    assert.ok(asked[0].body.tools.some((t: any) => t.function.name === 'dms_ipc'));
    const takeOver = JSON.stringify(asked[1].body.messages.at(-1).content);
    assert.match(takeOver, /a PC call failed: dms_ipc .*add.* → FAILED: No timer\. Nothing was done/);
    assert.match(takeOver, /start\(text: string\) — same syntax as the launcher/);
    console.error(`lasagnes by the models: ${ms} ms`);
  } finally {
    await d.stop();
  }
});

test('the lasagnes as a quick command: Sands started from its guide, read back, no model', async () => {
  ai.script([{ text: ['no model should answer'] }]);
  const before = ai.seen.length;
  const { d, c } = await desk(true);
  try {
    const t0 = Date.now();
    c.send({ type: 'say', text: 'mets un minuteur de 30 minutes pour les lasagnes' });
    const done = await c.next('done', 30000);
    const ms = Date.now() - t0;
    assert.equal(done.text, "C'est parti : 30 min pour les lasagnes.");
    assert.equal(done.cmds[0].command, "dms ipc call smartTimer start '30 min lasagnes'");
    assert.equal(done.cmds[0].failed, undefined);
    assert.deepEqual(await dmsLog(d), ['ipc call smartTimer start 30 min lasagnes', 'ipc call smartTimer status']);
    assert.equal(ai.seen.filter((s) => s.body?.stream).length - before, 0);
    console.error(`lasagnes as a quick command: ${ms} ms`);
  } finally {
    await d.stop();
  }
});

// Several brains around one conversation: Anthropic's API, switching between brains (the text carries over),
// failover, pictures to a model that cannot see, huge model lists, local models without tools, models.dev's
// prices from the cache, the provider test, and the keys' file when no keyring answers.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { type Client, type FakeServer, fakeAnthropic, fakeOpenAI, startDaemon } from './fakes.ts';

// a claude CLI that answers "cli: <what it got>" and logs each line it reads
const FAKE_CLAUDE = `#!/usr/bin/env node
const fs = require('fs');
if (process.argv[2] === '--version') { console.log('9.9.9 (Claude Code)'); process.exit(0); }
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  fs.appendFileSync(process.env.CLI_LOG, l + '\\n');
  const c = JSON.parse(l).message.content;
  const t = (typeof c === 'string' ? c : c.map((b) => b.text || '[img]').join(' ')).split('\\n\\n').pop();
  const out = (o) => console.log(JSON.stringify(o));
  out({ type: 'stream_event', event: { delta: { type: 'text_delta', text: 'cli: ' + t.slice(-20) } } });
  out({ type: 'result', result: 'x', total_cost_usd: 0.02, usage: { input_tokens: 10, output_tokens: 5 }, modelUsage: { m: { contextWindow: 200000 } } });
});
`;

let oa: FakeServer;
let an: FakeServer;
before(async () => {
  oa = await fakeOpenAI();
  an = await fakeAnthropic();
});
after(async () => {
  await oa.close();
  await an.close();
});

const streamed = (f: FakeServer) => f.seen.filter((s) => s.body?.stream);

async function setup(c: Client, p: string, url: string, key?: string) {
  c.send({ type: 'setUrl', provider: p, url });
  await c.next('config');
  if (key) {
    c.send({ type: 'setKey', provider: p, key });
    await c.next('config');
  }
}

test('Anthropic: streams and calls tools through its own API', async () => {
  an.script([{ text: ['Hi '], calls: [{ name: 'bmo_act', args: { move: 'nod' } }] }, { text: ['there.'] }]);
  const d = await startDaemon();
  try {
    const c = await d.client();
    await c.next('config');
    await setup(c, 'anthropic', `${an.url}/v1`, 'sk-ant-test-abcdefgh');
    c.send({ type: 'set', provider: 'anthropic', model: 'claude-x' });
    await c.next('config');
    c.send({ type: 'say', text: 'nod' });
    assert.equal((await c.next('tool', 20000)).name, 'bmo_act');
    const done = await c.next('done', 20000);
    assert.equal(done.text, 'Hi there.');
    const req = an.seen.at(-1)!;
    assert.equal(req.headers['x-api-key'], 'sk-ant-test-abcdefgh');
    assert.match(JSON.stringify(req.body.system), /You are BMO/);
    // the automatic prompt cache: the next turn reads the tools, the prompt and the messages back
    assert.deepEqual(req.body.cache_control, { type: 'ephemeral' });
    assert.equal(req.body.messages.at(-1).content[0].type, 'tool_result');
    // two steps (the tool call, then the words): their tokens add up
    assert.equal(done.stats.in, 4000);
  } finally {
    await d.stop();
  }
});

test('switching brains mid-conversation: the next one gets the earlier messages as text', async () => {
  oa.script([{ text: ['From OpenAI.'] }]);
  an.script([{ text: ['From Anthropic.'] }]);
  const dir = await mkdtemp(join(tmpdir(), 'bmo-p-'));
  const d2 = await startDaemon({ dir, claude: FAKE_CLAUDE, extra: { CLI_LOG: join(dir, 'cli.log') } });
  try {
    const c = await d2.client();
    await c.next('config');
    await setup(c, 'openai', `${oa.url}/v1`, 'sk-openai-abcdefgh');
    await setup(c, 'anthropic', `${an.url}/v1`, 'sk-ant-abcdefgh');
    c.send({ type: 'set', provider: 'openai', model: 'model-a' });
    await c.next('config');
    c.send({ type: 'say', text: 'first question' });
    await c.next('done');
    c.send({ type: 'set', provider: 'anthropic', model: 'claude-x' });
    await c.next('config');
    c.send({ type: 'say', text: 'second question' });
    assert.equal((await c.next('done')).text, 'From Anthropic.');
    const msgs = an.seen.at(-1)!.body.messages;
    assert.deepEqual(
      msgs.map((m: any) => [m.role, typeof m.content === 'string' ? m.content : m.content[0].text]),
      [
        ['user', 'first question'],
        ['assistant', 'From OpenAI.'],
        ['user', 'second question'],
      ],
    );
    // then the subscription: a new claude session, told the conversation so far
    c.send({ type: 'set', provider: 'claude', model: 'claude-opus-5-5' });
    await c.next('config');
    c.send({ type: 'say', text: 'third' });
    const done = await c.next('done');
    assert.equal(done.text, 'cli: third');
    assert.equal(done.stats.cost, 0.02);
    const line = (await readFile(join(dir, 'cli.log'), 'utf8')).trim().split('\n').at(-1)!;
    const sent = JSON.parse(line).message.content;
    assert.match(
      sent,
      /Our conversation so far:\nUser: first question\nBMO: From OpenAI\.\nUser: second question\nBMO: From Anthropic\.\)\n\nthird$/,
    );
    // and back to OpenAI: its own old messages are replaced by the whole conversation
    oa.script([{ text: ['Back.'] }]);
    c.send({ type: 'set', provider: 'openai', model: 'model-a' });
    await c.next('config');
    c.send({ type: 'say', text: 'fourth' });
    await c.next('done');
    assert.deepEqual(
      streamed(oa)
        .at(-1)!
        .body.messages.slice(1)
        .map((m: any) => m.content),
      ['first question', 'From OpenAI.', 'second question', 'From Anthropic.', 'third', 'cli: third', 'fourth'],
    );
  } finally {
    await d2.stop();
  }
});

test('failover: off, the error only; on, the next brain answers and the reply says which', async () => {
  oa.script((req) =>
    req.headers.authorization === 'Bearer sk-bad-key-000000' ? { status: 401 } : { text: ['Local here.'] },
  );
  const d = await startDaemon();
  try {
    const c = await d.client();
    await c.next('config');
    await setup(c, 'openai', `${oa.url}/v1`, 'sk-bad-key-000000');
    await setup(c, 'lmstudio', `${oa.url}/v1`);
    c.send({ type: 'set', provider: 'openai', model: 'model-a' });
    await c.next('config');
    c.send({ type: 'say', text: 'hello' });
    assert.match((await c.next('error')).message, /^OpenAI refused the key/);
    // a chain: OpenRouter without a key is skipped, LM Studio answers
    c.send({
      type: 'failover',
      on: true,
      chain: [
        { provider: 'openrouter', model: 'x/y' },
        { provider: 'lmstudio', model: 'qwen-local' },
      ],
    });
    const cf = await c.next('config');
    assert.equal(cf.failover.on, true);
    c.send({ type: 'say', text: 'hello again' });
    const done = await c.next('done');
    assert.equal(done.text, 'Local here.');
    assert.equal(done.by, 'LM Studio · qwen-local');
    // local: no cost, but not unknown
    assert.equal(done.stats.cost, 0);
    assert.equal(done.stats.unpriced, undefined);
    c.send({ type: 'reset' });
    await c.next('history');
    const c2 = await d.client();
    assert.deepEqual((await c2.next('history')).messages, []);
    // all of them fail: every reason, in order
    c.send({ type: 'setUrl', provider: 'lmstudio', url: 'http://127.0.0.1:9/v1' });
    await c.next('config');
    c.send({ type: 'say', text: 'anyone?' });
    const e = await c.next('error', 20000);
    assert.match(
      e.message,
      /OpenAI · model-a: OpenAI refused the key.* · OpenRouter · x\/y: No OpenRouter key yet.* · LM Studio · qwen-local: LM Studio is not running at http:\/\/127\.0\.0\.1:9\/v1\./,
    );
  } finally {
    await d.stop();
  }
});

test('models: a huge list, pinned ones in the menu, a picture to a model that cannot see', async () => {
  oa.models = {
    data: Array.from({ length: 5000 }, (_, i) => ({
      id: `vendor/model-${i}`,
      name: `Model ${i}`,
      context_length: 32000 + i,
      pricing: { prompt: '0.000001', completion: '0.000002' },
      supported_parameters: i % 2 ? ['tools'] : [],
      architecture: { input_modalities: ['text'] },
    })),
  };
  oa.script([{ text: ['Text only.'] }]);
  const d = await startDaemon();
  try {
    const c = await d.client();
    await c.next('config');
    await setup(c, 'openrouter', `${oa.url}/v1`, 'sk-or-v1-abcdefgh');
    c.send({ type: 'models', provider: 'openrouter' });
    const list = await c.next('models', 20000);
    assert.equal(list.models.length, 5000);
    assert.deepEqual(list.models[7], {
      provider: 'openrouter',
      id: 'vendor/model-7',
      name: 'Model 7',
      about: '',
      tools: true,
      vision: false,
      window: 32007,
      price: { in: 1, out: 2 },
    });
    c.send({ type: 'pin', provider: 'openrouter', model: 'vendor/model-8', on: true });
    const cf = await c.next('config');
    assert.deepEqual(
      cf.models.map((m: any) => `${m.provider}/${m.id}`),
      [
        'claude/claude-opus-5-5',
        'claude/claude-sonnet-5-5',
        'claude/claude-haiku-5-5',
        'claude/claude-fable-5-2',
        'openrouter/vendor/model-8',
      ],
    );
    assert.equal(cf.models[4].tools, false);
    c.send({ type: 'set', provider: 'openrouter', model: 'vendor/model-8' });
    assert.equal((await c.next('config')).tools, false);
    // no tools: none sent, and the prompt says his hands are asleep
    const pic = join(d.dir, 'p.png');
    await writeFile(pic, Buffer.from('89504e470d0a1a0a', 'hex'));
    c.send({ type: 'say', text: 'what is this', images: [pic] });
    assert.match((await c.next('error')).message, /vendor\/model-8 cannot see pictures: only the text went/);
    const done = await c.next('done');
    assert.equal(done.text, 'Text only.');
    const body = streamed(oa).at(-1)!.body;
    assert.equal(body.tools, undefined);
    assert.match(body.messages[0].content, /your hands are asleep/);
    assert.equal(body.messages.at(-1).content, 'what is this');
    // priced from the list: 1000 in at $1/M, 50 out at $2/M
    assert.equal(+done.stats.cost.toFixed(6), 0.0011);
    assert.equal(done.stats.window, 32008);
    // forced on
    c.send({ type: 'toolsOverride', provider: 'openrouter', model: 'vendor/model-8', value: 'on' });
    assert.equal((await c.next('config')).tools, true);
  } finally {
    oa.models = null;
    await d.stop();
  }
});

test('local models: a tools probe once, kept; models.dev prices from its cache when offline', async () => {
  // models.dev, served once
  let devHits = 0;
  const dev = createServer((_q, r) => {
    devHits++;
    r.end(
      JSON.stringify({
        openai: {
          models: {
            'model-a': {
              name: 'Model A',
              tool_call: true,
              modalities: { input: ['text', 'image'] },
              limit: { context: 400000 },
              cost: { input: 2, output: 8 },
            },
          },
        },
      }),
    );
  });
  await new Promise<void>((r) => dev.listen(0, '127.0.0.1', () => r()));
  const devUrl = `http://127.0.0.1:${(dev.address() as any).port}/api.json`;
  // a rate limit first: nothing is kept, the next message asks again
  let tinyProbes = 0;
  oa.script((req) =>
    !req.body.stream && req.body.model === 'tiny'
      ? tinyProbes++
        ? { status: 400, error: 'tiny does not support tools' }
        : { status: 429, error: 'slow down' }
      : { text: ['ok'] },
  );
  const d = await startDaemon({ extra: { BMO_MODELS_DEV_URL: devUrl } });
  try {
    const c = await d.client();
    await c.next('config');
    await setup(c, 'ollama', `${oa.url}/v1`);
    c.send({ type: 'set', provider: 'ollama', model: 'tiny' });
    await c.next('config');
    c.send({ type: 'say', text: 'a' });
    await c.next('done');
    c.send({ type: 'say', text: 'b' });
    await c.next('done');
    const probes = oa.seen.filter((s) => s.body && !s.body.stream && s.body.model === 'tiny');
    assert.equal(probes.length, 2);
    assert.equal(streamed(oa).at(-1)!.body.tools, undefined);
    // the menu learnt it at the first message
    const probedConfig = c.evs.filter((e) => e.type === 'config').at(-1);
    assert.equal(probedConfig.tools, false);
    assert.equal(probedConfig.models.find((m: any) => m.id === 'tiny').tools, false);
    const cf = d.client();
    assert.equal((await (await cf).next('config')).tools, false);
    assert.deepEqual(JSON.parse(await readFile(join(d.dir, 'cache/heybmo/probes.json'), 'utf8')), {
      'ollama/tiny': false,
    });
    // models.dev was fetched and kept
    await stat(join(d.dir, 'cache/heybmo/models.dev.json'));
  } finally {
    await d.stop();
  }
  dev.close();
  assert.equal(devHits, 1);
  // offline now: the copy on disk prices OpenAI's model-a
  oa.script([{ text: ['priced'] }]);
  const d2 = await startDaemon({ dir: d.dir, extra: { BMO_MODELS_DEV_URL: 'http://127.0.0.1:9/none' } });
  try {
    const c = await d2.client();
    await c.next('config');
    await setup(c, 'openai', `${oa.url}/v1`, 'sk-openai-abcdefgh');
    c.send({ type: 'set', provider: 'openai', model: 'model-a' });
    const cf = await c.next('config');
    assert.equal(cf.models.at(-1).name, 'Model A');
    c.send({ type: 'say', text: 'cost?' });
    const done = await c.next('done');
    // 1000 in at $2/M, 50 out at $8/M
    assert.equal(+done.stats.cost.toFixed(6), 0.0024);
    assert.equal(done.stats.window, 400000);
  } finally {
    await d2.stop();
  }
});

test('testProvider and the keys file without a keyring', async () => {
  const d = await startDaemon({ claude: FAKE_CLAUDE, keyringDown: true });
  try {
    const c = await d.client();
    await c.next('config');
    c.send({ type: 'testProvider', provider: 'claude' });
    assert.deepEqual(await c.next('tested'), {
      type: 'tested',
      provider: 'claude',
      ok: true,
      message: 'The claude command answers (9.9.9 (Claude Code)).',
    });
    c.send({ type: 'testProvider', provider: 'openai' });
    assert.match((await c.next('tested')).message, /Add your OpenAI key first/);
    await setup(c, 'openai', `${oa.url}/v1`, 'sk-file-key-abcdefgh');
    c.send({ type: 'testProvider', provider: 'openai' });
    const t = await c.next('tested');
    assert.deepEqual([t.ok, t.message], [true, 'OpenAI answers: 0 models.']);
    oa.models = 401;
    c.send({ type: 'testProvider', provider: 'openai' });
    assert.match((await c.next('tested')).message, /OpenAI refused the key \(401\)/);
    oa.models = null;
    await setup(c, 'ollama', `${oa.url}/v1`);
    c.send({ type: 'testProvider', provider: 'ollama' });
    assert.equal((await c.next('tested')).message, `Ollama answers at ${oa.url}/v1: 1 model.`);
    c.send({ type: 'setKey', provider: 'openai', key: 'no' });
    assert.equal((await c.next('tested')).message, 'That does not look like a key.');
    const file = join(d.dir, 'config/heybmo/keys.json');
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { openai: 'sk-file-key-abcdefgh' });
  } finally {
    oa.models = null;
    await d.stop();
  }
});

// a claude CLI that says one word and never finishes, until it is killed
const HANGING_CLAUDE = `#!/usr/bin/env node
require('readline').createInterface({ input: process.stdin }).on('line', () => {
  console.log(JSON.stringify({ type: 'stream_event', event: { delta: { type: 'text_delta', text: 'Thinking hard' } } }));
});
setInterval(() => {}, 1000);
`;

test('abort on the subscription: the CLI stops, the words so far stay', async () => {
  const d = await startDaemon({ claude: HANGING_CLAUDE });
  try {
    const c = await d.client();
    await c.next('config');
    c.send({ type: 'say', text: 'think' });
    await c.next('delta');
    c.send({ type: 'abort' });
    const done = await c.next('done');
    assert.equal(done.text, 'Thinking hard');
    assert.equal(done.stats.estimated, true);
  } finally {
    await d.stop();
  }
});

test('a picture to a model that sees: sent as an image part', async () => {
  oa.script([{ text: ['A dot.'] }]);
  const d = await startDaemon();
  try {
    const c = await d.client();
    await c.next('config');
    await setup(c, 'lmstudio', `${oa.url}/v1`);
    c.send({ type: 'set', provider: 'lmstudio', model: 'vision-local' });
    await c.next('config');
    const pic = join(d.dir, 'p.png');
    await writeFile(pic, Buffer.from('89504e470d0a1a0a', 'hex'));
    c.send({ type: 'say', text: 'what is this', images: [pic] });
    assert.equal((await c.next('done')).text, 'A dot.');
    const content = streamed(oa).at(-1)!.body.messages.at(-1).content;
    assert.equal(content[0].type, 'image_url');
    assert.match(content[0].image_url.url, /^data:image\/png;base64,iVBORw0KGgo/);
    assert.deepEqual(content[1], { type: 'text', text: 'what is this' });
    // the history keeps the path, never the picture
    await d.stop();
    const saved = await readFile(join(d.dir, 'history.json'), 'utf8');
    assert.doesNotMatch(saved, /iVBORw0KGgo/);
    assert.match(saved, /\[picture\]/);
  } finally {
    await d.stop();
  }
});

// what the claude CLI prints when the subscription's limit is hit: a rate_limit_event, a synthetic message with
// the notice as text, and a result that is an error with the API's 429 (captured from claude 2026-12)
const LIMITED_CLAUDE = `#!/usr/bin/env node
if (process.argv[2] === '--version') { console.log('9.9.9 (Claude Code)'); process.exit(0); }
const out = (o) => console.log(JSON.stringify(o));
const notice = "You've hit your weekly limit · resets 3am (Europe/Zurich)";
require('readline').createInterface({ input: process.stdin }).on('line', () => {
  out({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', rateLimitType: 'seven_day' } });
  out({ type: 'assistant', error: 'rate_limit', message: { model: '<synthetic>', role: 'assistant', content: [{ type: 'text', text: notice }] } });
  out({ type: 'result', subtype: 'success', is_error: true, api_error_status: 429, result: notice, total_cost_usd: 0, usage: {} });
});
`;

test("claude's limit is an error, not a reply: alone it says so, with failover the next brain answers", async () => {
  an.script([{ text: ['Anthropic here.'] }]);
  const d = await startDaemon({ claude: LIMITED_CLAUDE });
  try {
    const c = await d.client();
    await c.next('config');
    c.send({ type: 'set', provider: 'claude', model: 'claude-opus-5-5' });
    await c.next('config');
    c.send({ type: 'say', text: 'hey' });
    const err = await c.next('error', 20000);
    assert.match(err.message, /weekly limit/);
    assert.ok(!c.evs.some((e) => e.type === 'done' && /weekly limit/.test(e.text ?? '')), 'the notice is not a reply');

    await setup(c, 'anthropic', `${an.url}/v1`, 'sk-ant-test-abcdefgh');
    c.send({ type: 'failover', on: true, chain: [{ provider: 'anthropic', model: 'claude-sonnet-5-5' }] });
    await c.next('config');
    c.send({ type: 'say', text: 'hey again' });
    const done = await c.next('done', 20000);
    assert.equal(done.text, 'Anthropic here.');
    assert.match(done.by, /^Anthropic/);
  } finally {
    await d.stop();
  }
});

// the subscription for one turn, then its limit: the first message is answered after a bmo_act call (its
// tool_use and its result, as stream-json shows them); every later one hits the weekly limit. Logs each line.
const ACTS_THEN_LIMITED_CLAUDE = `#!/usr/bin/env node
const fs = require('fs');
if (process.argv[2] === '--version') { console.log('9.9.9 (Claude Code)'); process.exit(0); }
const out = (o) => console.log(JSON.stringify(o));
const notice = "You've hit your weekly limit · resets 3am (Europe/Zurich)";
const state = process.env.CLI_LOG + '.n';
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  fs.appendFileSync(process.env.CLI_LOG, l + '\\n');
  const n = fs.existsSync(state) ? +fs.readFileSync(state, 'utf8') : 0;
  fs.writeFileSync(state, String(n + 1));
  if (n === 0) {
    out({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_a', name: 'mcp__bmo-pc__bmo_act', input: { move: 'frontflip' } }] } });
    out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_a', content: [{ type: 'text', text: 'ok' }] }] } });
    out({ type: 'stream_event', event: { delta: { type: 'text_delta', text: 'Flip!' } } });
    out({ type: 'result', result: 'Flip!', total_cost_usd: 0.01, usage: { input_tokens: 10, output_tokens: 5 } });
    return;
  }
  out({ type: 'assistant', error: 'rate_limit', message: { model: '<synthetic>', role: 'assistant', content: [{ type: 'text', text: notice }] } });
  out({ type: 'result', subtype: 'success', is_error: true, api_error_status: 429, result: notice, total_cost_usd: 0, usage: {} });
});
`;

// The user's case: the subscription hits its limit, failover hands each turn to Anthropic, and BMO is asked
// whether he really did what he said. Every brain must see the record of the earlier turns' actions.
test('failover keeps the record of what BMO did: carried as an action log, kept as tool calls', async () => {
  const text = (m: any) =>
    typeof m.content === 'string' ? m.content : m.content.map((p: any) => p.text ?? JSON.stringify(p)).join(' ');
  const dir = await mkdtemp(join(tmpdir(), 'bmo-p-'));
  const d = await startDaemon({ dir, claude: ACTS_THEN_LIMITED_CLAUDE, extra: { CLI_LOG: join(dir, 'cli.log') } });
  try {
    const c = await d.client();
    await c.next('config');
    await setup(c, 'anthropic', `${an.url}/v1`, 'sk-ant-test-abcdefgh');
    await setup(c, 'openai', `${oa.url}/v1`, 'sk-openai-abcdefgh');
    c.send({ type: 'failover', on: true, chain: [{ provider: 'anthropic', model: 'claude-sonnet-5-5' }] });
    await c.next('config');
    c.send({ type: 'set', provider: 'claude', model: 'claude-opus-5-5' });
    await c.next('config');

    // 1. the subscription answers, after a frontflip
    c.send({ type: 'say', text: 'a frontflip for me' });
    assert.equal((await c.next('done', 20000)).text, 'Flip!');

    // 2. its limit: Anthropic takes the turn from the text, and the text says the flip was done
    an.script([
      { calls: [{ name: 'run_shell', args: { command: 'env echo would-update', why: 'Update the PC.' } }] },
      { text: ['You said no, so nothing ran.'] },
    ]);
    const before = an.seen.length;
    c.send({ type: 'say', text: 'update the PC' });
    const ask = await c.next('ask', 20000);
    assert.equal(ask.detail, 'env echo would-update');
    c.send({ type: 'answer', id: ask.id, yes: false });
    const done2 = await c.next('done', 20000);
    assert.match(done2.by, /^Anthropic/);
    const carried = an.seen[before].body.messages.map(text);
    assert.deepEqual(carried.slice(0, 2), [
      'a frontflip for me',
      'Flip!\n[BMO did: bmo_act {"move":"frontflip"} → ok]',
    ]);
    // the record is in the history too (written half a second later)
    await new Promise((r) => setTimeout(r, 700));
    const h = JSON.parse(await readFile(join(dir, 'history.json'), 'utf8')).history;
    assert.deepEqual(h[0].did, [{ name: 'bmo_act', input: '{"move":"frontflip"}', ok: true, result: 'ok' }]);
    assert.deepEqual(h[2].did, [
      {
        name: 'run_shell',
        input: '{"command":"env echo would-update","why":"Update the PC."}',
        ok: false,
        result: 'Denied by the user.',
      },
    ]);

    // 3. "did you do it?": the subscription fails again, Anthropic answers from its own memory, which holds the
    // refused call and its result, and the first turn's record
    an.script([{ text: ['No: you refused it.'] }]);
    c.send({ type: 'say', text: 'did you do it?' });
    assert.equal((await c.next('done', 20000)).text, 'No: you refused it.');
    const msgs = an.seen.at(-1)!.body.messages;
    assert.match(msgs[1].content.map((p: any) => p.text).join(''), /\[BMO did: bmo_act \{"move":"frontflip"\} → ok\]/);
    const use = msgs
      .flatMap((m: any) => (Array.isArray(m.content) ? m.content : []))
      .find((p: any) => p.type === 'tool_use');
    assert.equal(use.name, 'run_shell');
    const result = msgs
      .flatMap((m: any) => (Array.isArray(m.content) ? m.content : []))
      .find((p: any) => p.type === 'tool_result');
    assert.equal(result.tool_use_id, use.id);
    assert.match(JSON.stringify(result), /Denied by the user/);
    assert.equal(msgs.at(-1).content.at(-1).text ?? msgs.at(-1).content, 'did you do it?');
    // the subscription was offered every turn: from the second, with the record carried in its transcript
    const lines = (await readFile(join(dir, 'cli.log'), 'utf8')).trim().split('\n');
    assert.equal(lines.length, 3);
    assert.match(
      JSON.parse(lines[2]).message.content,
      /BMO: You said no, so nothing ran\.\n\[BMO did: run_shell `env echo would-update` → refused by the user, not run\]/,
    );

    // 4. another brain from the text: the refusal and the flip are in its messages
    oa.script([{ text: ['ok'] }]);
    c.send({ type: 'set', provider: 'openai', model: 'model-a' });
    await c.next('config');
    c.send({ type: 'say', text: 'and now?' });
    await c.next('done', 20000);
    const plain = streamed(oa)
      .at(-1)!
      .body.messages.map((m: any) => m.content);
    assert.ok(plain.includes('Flip!\n[BMO did: bmo_act {"move":"frontflip"} → ok]'), plain.join(' | '));
    assert.ok(
      plain.includes(
        'You said no, so nothing ran.\n[BMO did: run_shell `env echo would-update` → refused by the user, not run]',
      ),
      plain.join(' | '),
    );
  } finally {
    await d.stop();
  }
});

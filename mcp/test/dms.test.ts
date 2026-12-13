// dms_ipc: a target's guide, a call checked against it (refused with the right syntax, nothing run), the exact argv
// dms gets, the answer judged (the lasagnes "No timer" is a failure: an error for the model, a red row in the chat),
// the state read back after an action, and what BMO is told when a plugin is off, gone, changed or DMS is down. A
// fake dms and a fake daemon: nothing reaches the running shell.
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { after, before, test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const here = import.meta.dirname;
const textOf = (r: any): string => r.content.map((c: any) => c.text).join('');

const SHOW = `target smartTimer
  function start(text: string): string
  function add(minutes: int): string
  function status(): string
  function list(): string
  function stop(): string
target newPlugin
  function ping(): string
target plugins
  function enable(pluginId: string): string
  function status(pluginId: string): string
`;
const STATUS =
  '{"count":1,"ringing":false,"timers":[{"id":1,"label":"Lasagnes","phase":"running","remaining":1800,"total":1800}]}';
// each call logged with its arguments apart (a|b c|), the answers Sands and DMS give
const DMS = `#!/bin/sh
here=$(dirname "$0")
printf '%s|' "$@" >> "$here/log"; echo >> "$here/log"
if [ -e "$here/down" ]; then echo "DMS is not running. Please start DMS first."; exit 1; fi
case "$*" in
  "ipc show") cat "$here/show" ;;
  "ipc call smartTimer add 30") echo "No timer" ;;
  "ipc call smartTimer start"*) echo "Started: 30 min - Lasagnes" ;;
  "ipc call smartTimer status") echo '${STATUS}' ;;
  "ipc call smartTimer list") echo "No timer" ;;
  "ipc call smartTimer toggle") echo "Function not found." ;;
  "ipc call oldPlugin"*) echo "Target not found." ;;
  "ipc call clock"*) ;;
  "ipc call plugins status smartTimer") echo loaded ;;
  "ipc call plugins status sleepy") echo disabled ;;
  "ipc call plugins status"*) echo "PLUGIN_NOT_FOUND: $5" ;;
  "plugins install badone") echo " FATAL  go: Error installing plugin: plugin not found: badone" ;;
  "plugins install"*) echo "Installing $3"; touch "$here/installed" ;;
  "ipc call plugins enable sleepy") echo "PLUGIN_ENABLE_SUCCESS: sleepy" ;;
  # DMS finds a new plugin a moment after it lands
  "ipc call plugins enable"*) if [ -e "$here/installed" ] && [ -e "$here/seen" ]; then echo "PLUGIN_ENABLE_SUCCESS: $5"; else touch "$here/seen"; echo "PLUGIN_NOT_FOUND: $5"; fi ;;
  *) echo OK ;;
esac
`;
const GUIDES = {
  v: 1,
  dms: true,
  sources: {},
  targets: {
    smartTimer: {
      target: 'smartTimer',
      title: 'Sands 3.2.0 (DMS plugin smartTimer)',
      about: 'An hourglass timer for the bar',
      plugin: 'smartTimer',
      fns: [
        {
          name: 'start',
          args: [{ name: 'text', type: 'string' }],
          ret: 'string',
          doc: 'same syntax as the launcher',
          example: 'start "12 min pasta"',
        },
        { name: 'toggle', args: [], ret: 'string' },
        { name: 'pause', args: [], ret: 'string' },
        { name: 'resume', args: [], ret: 'string' },
        { name: 'undo', args: [], ret: 'string' },
        { name: 'stop', args: [], ret: 'string' },
        { name: 'add', args: [{ name: 'minutes', type: 'int' }], ret: 'string' },
        { name: 'snooze', args: [{ name: 'minutes', type: 'int' }], ret: 'string' },
        { name: 'clear', args: [], ret: 'string' },
        { name: 'list', args: [], ret: 'string' },
        { name: 'status', args: [], ret: 'string' },
      ],
      fails: ['No timer'],
      verify: 'status',
      live: true,
      from: 'doc',
    },
    oldPlugin: {
      target: 'oldPlugin',
      title: 'Old 1.0 (DMS plugin oldPlugin)',
      about: 'An old plugin',
      plugin: 'oldPlugin',
      fns: [{ name: 'go', args: [], ret: 'string' }],
      fails: [],
      live: true,
      from: 'none',
    },
    clock: {
      target: 'clock',
      title: 'DMS',
      about: 'The clock',
      fns: [
        { name: 'reset', args: [], ret: 'string' },
        { name: 'quiet', args: [], ret: 'void' },
      ],
      fails: [],
      live: true,
      from: 'doc',
    },
  },
  commands: { 'niri msg': { name: 'niri msg', text: 'Usage: niri msg [OPTIONS] <COMMAND>' } },
};

let dir = '';
let c: Client;
const got: any[] = [];
let answerYes = true;
let srv: ReturnType<typeof createServer>;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'bmo-dms-'));
  await writeFile(join(dir, 'dms'), DMS);
  await chmod(join(dir, 'dms'), 0o755);
  await writeFile(join(dir, 'show'), SHOW);
  await mkdir(join(dir, 'heybmo', 'knowledge'), { recursive: true });
  await writeFile(join(dir, 'heybmo', 'knowledge', 'guides.json'), JSON.stringify(GUIDES));
  // a fake daemon: every card says yes (unless a test says no), every row's messages kept
  srv = createServer((s) => {
    s.on('error', () => {});
    createInterface({ input: s }).on('line', (l) => {
      const m = JSON.parse(l);
      got.push(m);
      if (m.type === 'ask') s.write(`${JSON.stringify({ type: 'answer', id: m.id, yes: answerYes })}\n`);
    });
  }).listen(join(dir, 'heybmo.sock'));
  c = new Client({ name: 'test', version: '0' });
  const env = {
    ...process.env,
    BMO_CONFIRM: '',
    XDG_CONFIG_HOME: dir,
    XDG_RUNTIME_DIR: dir,
    XDG_CACHE_HOME: dir,
    XDG_DATA_HOME: dir,
    CLAUDE_CONFIG_DIR: dir,
    PATH: `${dir}:${process.env.PATH}`,
  };
  await c.connect(
    new StdioClientTransport({ command: process.execPath, args: [join(here, '../src/main.ts')], env: env as any }),
  );
});
after(async () => {
  await c.close();
  srv.close();
  await rm(dir, { recursive: true, force: true });
});

const call = (args: Record<string, unknown>) => c.callTool({ name: 'dms_ipc', arguments: args }) as Promise<any>;
const log = async () => (await readFile(join(dir, 'log'), 'utf8').catch(() => '')).trim().split('\n').filter(Boolean);
const clearLog = () => writeFile(join(dir, 'log'), '');
// the rows' last end, once it came
async function lastRan() {
  for (let i = 0; i < 100 && !got.some((m) => m.type === 'ran'); i++) await new Promise((r) => setTimeout(r, 20));
  const i = got.findLastIndex((m) => m.type === 'ran');
  const row = got.splice(0, i + 1);
  return { ran: row.at(-1), outs: row.filter((m) => m.type === 'out').map((m) => m.text) };
}

test('a target alone gives its guide; a command gives its help; nothing runs', async () => {
  await clearLog();
  const g = textOf(await call({ target: 'smartTimer' }));
  assert.match(g, /start\(text: string\)/);
  assert.match(g, /e\.g\. start "12 min pasta"/);
  assert.match(g, /Answers that mean it failed: "No timer"/);
  assert.match(g, /To check an action: status/);
  assert.match(textOf(await call({ target: 'niri msg' })), /^niri msg: run it with run_shell\.\nUsage: niri msg/);
  assert.deepEqual(await log(), []);
});

test('a wrong call is refused with the right syntax, nothing run', async () => {
  await clearLog();
  let r = await call({ target: 'smartTimer', function: 'begin', args: ['30 min'] });
  assert.equal(r.isError, true);
  assert.match(textOf(r), /^Not run: smartTimer has no function begin/);
  assert.match(textOf(r), /start\(text: string\)/);
  r = await call({ target: 'smartTimer', function: 'add', args: ['thirty'] });
  assert.equal(r.isError, true);
  assert.match(textOf(r), /^Not run: .*minutes.*int/);
  r = await call({ target: 'smartTimer', function: 'start' });
  assert.equal(r.isError, true);
  assert.match(textOf(r), /^Not run: smartTimer\.start takes 1 argument, not 0: start\(text: string\)/);
  assert.deepEqual(await log(), []);
});

test('the lasagnes: add 30 with no timer is a failure, the red row and the guide; start runs as one argument', async () => {
  await clearLog();
  got.length = 0;
  let r = await call({ target: 'smartTimer', function: 'add', args: [30], why: 'A 30 min timer.' });
  assert.equal(r.isError, true);
  assert.match(textOf(r), /^FAILED: No timer\. Nothing was done\. Read the guide below, retry once/);
  assert.match(textOf(r), /start\(text: string\)/);
  let row = await lastRan();
  assert.deepEqual(row.ran, { type: 'ran', code: 1, failed: 'No timer', id: row.ran.id });
  // the right call: its text is one argument, the state read back after it on the same row
  r = await call({ target: 'smartTimer', function: 'start', args: ['30 min lasagnes'] });
  assert.ok(!r.isError);
  assert.equal(textOf(r), `Started: 30 min - Lasagnes\n\nRead back with status: ${STATUS}`);
  row = await lastRan();
  assert.equal(row.ran.code, 0);
  assert.equal(row.ran.failed, undefined);
  assert.match(row.outs.join(''), /Read back with status/);
  assert.deepEqual(await log(), [
    'ipc|call|smartTimer|add|30|',
    'ipc|call|smartTimer|start|30 min lasagnes|',
    'ipc|call|smartTimer|status|',
  ]);
});

test('quotes, a lone number, a negative number: the argv dms gets', async () => {
  await clearLog();
  await call({ target: 'smartTimer', function: 'start', args: '5 min thé d\'Anna "vert"' });
  await call({ target: 'smartTimer', function: 'add', args: -5 });
  const lines = await log();
  assert.equal(lines[0], `ipc|call|smartTimer|start|5 min thé d'Anna "vert"|`);
  // dms would read -5 as its own option: -- first
  assert.equal(lines[2], 'ipc|call|smartTimer|add|--|-5|');
});

test('a read is never judged by its words; an action that answers nothing failed, a void one did not', async () => {
  let r = await call({ target: 'smartTimer', function: 'list' });
  assert.ok(!r.isError);
  assert.equal(textOf(r), 'No timer');
  r = await call({ target: 'clock', function: 'reset' });
  assert.equal(r.isError, true);
  assert.match(textOf(r), /^FAILED: it answered nothing/);
  r = await call({ target: 'clock', function: 'quiet' });
  assert.ok(!r.isError);
});

test('a plugin off or gone, one that changed its functions, one just installed, one nobody has', async () => {
  let r = await call({ target: 'oldPlugin', function: 'go' });
  assert.equal(r.isError, true);
  assert.match(
    textOf(r),
    /^FAILED: Target not found\. oldPlugin is not running now: the plugin oldPlugin is off or was removed\. dms_ipc plugins enable oldPlugin/,
  );
  // the guide knew toggle; the plugin no longer has it: the functions it has now
  r = await call({ target: 'smartTimer', function: 'toggle' });
  assert.equal(r.isError, true);
  assert.match(textOf(r), /^FAILED: Function not found/);
  assert.match(textOf(r), /- stop\(\)/);
  assert.doesNotMatch(textOf(r), /toggle\(\)/);
  // not in the guides yet, but DMS shows it
  assert.match(textOf(await call({ target: 'newPlugin' })), /ping\(\)/);
  assert.equal(textOf(await call({ target: 'newPlugin', function: 'ping' })), 'OK');
  // nowhere: the near names, and for a timer the reminder without a plugin
  r = await call({ target: 'kitchenTimer', function: 'start', args: ['10 min'] });
  assert.equal(r.isError, true);
  assert.match(textOf(r), /^No DMS target "kitchenTimer"\. Did you mean smartTimer\?/);
});

test('DMS down: said plainly, with how to start it', async () => {
  await writeFile(join(dir, 'down'), '');
  try {
    const r = await call({ target: 'smartTimer', function: 'start', args: ['10 min'] });
    assert.equal(r.isError, true);
    assert.match(
      textOf(r),
      /^FAILED: DMS is not running\. DMS is not running: no DMS call can work now\. Tell the user; systemctl --user start dms/,
    );
    const row = await lastRan();
    assert.equal(row.ran.failed, 'DMS is not running');
  } finally {
    await rm(join(dir, 'down'));
  }
});

test('run_shell with a dms ipc call is judged the same: No timer is a failure', async () => {
  got.length = 0;
  const r: any = await c.callTool({
    name: 'run_shell',
    arguments: { command: 'dms ipc call smartTimer add 30', why: 'test' },
  });
  assert.equal(r.isError, true);
  assert.match(textOf(r), /FAILED: No timer.*Use dms_ipc with target smartTimer alone/s);
  const row = await lastRan();
  assert.equal(row.ran.failed, 'No timer');
});

test('a timer runs without a card, clear still asks; Settings › Approvals "always ask" asks for every call', async () => {
  got.length = 0;
  await call({ target: 'smartTimer', function: 'start', args: ['1 min tea'] });
  await call({ target: 'smartTimer', function: 'stop' });
  await call({ target: 'smartTimer', function: 'clear' });
  assert.deepEqual(
    got.filter((m) => m.type === 'ask' || m.type === 'run').map((m) => [m.type, m.title, m.detail]),
    [
      ['run', 'Bmo called DMS', "dms ipc call smartTimer start '1 min tea'"],
      ['run', 'Bmo called DMS', 'dms ipc call smartTimer stop'],
      ['ask', 'Bmo wants to call DMS', 'dms ipc call smartTimer clear'],
    ],
  );
  await mkdir(join(dir, 'heybmo'), { recursive: true });
  await writeFile(join(dir, 'heybmo', 'approvals.json'), JSON.stringify({ level: 'ask' }));
  try {
    got.length = 0;
    await call({ target: 'smartTimer', function: 'start', args: ['1 min tea'] });
    assert.equal(got.find((m) => m.type === 'ask' || m.type === 'run')?.type, 'ask');
  } finally {
    await rm(join(dir, 'heybmo', 'approvals.json'));
  }
});

test('run_shell: a plain dms call of the timer goes without a card like dms_ipc; clear, a pipe, another target ask', async () => {
  const sh = (command: string) => c.callTool({ name: 'run_shell', arguments: { command, why: 'test' } });
  const rows = () => got.filter((m) => m.type === 'ask' || m.type === 'run').map((m) => [m.type, m.title, m.detail]);
  answerYes = false;
  try {
    got.length = 0;
    await sh('dms ipc call smartTimer start "1 min tea"');
    await sh('dms ipc call smartTimer stop');
    await sh('dms ipc call smartTimer clear');
    await sh('dms ipc call smartTimer stop | cat');
    await sh('dms ipc call oldPlugin go');
    assert.deepEqual(rows(), [
      ['run', 'Bmo ran a command', 'dms ipc call smartTimer start "1 min tea"'],
      ['run', 'Bmo ran a command', 'dms ipc call smartTimer stop'],
      ['ask', 'Bmo wants to run a command', 'dms ipc call smartTimer clear'],
      ['ask', 'Bmo wants to run a command', 'dms ipc call smartTimer stop | cat'],
      ['ask', 'Bmo wants to run a command', 'dms ipc call oldPlugin go'],
    ]);
    await writeFile(join(dir, 'heybmo', 'approvals.json'), JSON.stringify({ level: 'ask' }));
    try {
      got.length = 0;
      await sh('dms ipc call smartTimer start "1 min tea"');
      assert.deepEqual(rows(), [['ask', 'Bmo wants to run a command', 'dms ipc call smartTimer start "1 min tea"']]);
    } finally {
      await rm(join(dir, 'heybmo', 'approvals.json'));
    }
  } finally {
    answerYes = true;
  }
});

test("a plugin of DMS's registry: a card, dms plugins install, turned on once DMS finds it; never one already here", async () => {
  await clearLog();
  got.length = 0;
  let r = await call({ target: 'plugins', function: 'install', args: ['../evil'] });
  assert.equal(r.isError, true);
  assert.match(textOf(r), /^Not run: plugins install takes one plugin id/);
  assert.match(
    textOf(await call({ target: 'plugins', function: 'install', args: ['smartTimer'] })),
    /^smartTimer is installed and on already/,
  );
  assert.match(
    textOf(await call({ target: 'plugins', function: 'install', args: ['sleepy'] })),
    /^sleepy is installed but off: dms_ipc plugins enable sleepy/,
  );
  assert.equal(got.filter((m) => m.type === 'ask').length, 0);
  r = await call({ target: 'plugins', function: 'install', args: ['sands2'], why: 'Sands: timers in the bar.' });
  assert.ok(!r.isError, textOf(r));
  assert.match(textOf(r), /Installed and on/);
  const ask = got.find((m) => m.type === 'ask');
  assert.equal(ask.title, 'Bmo wants to install a DMS plugin');
  assert.equal(ask.detail, 'dms plugins install sands2');
  assert.equal(ask.why, 'Sands: timers in the bar.');
  assert.ok(!ask.rule, 'code from the internet is never always allowed');
  const row = await lastRan();
  assert.equal(row.ran.code, 0);
  assert.match(row.outs.join(''), /PLUGIN_ENABLE_SUCCESS: sands2/);
  assert.deepEqual(
    (await log()).filter((l) => /install|enable/.test(l)),
    ['plugins|install|sands2|', 'ipc|call|plugins|enable|sands2|', 'ipc|call|plugins|enable|sands2|'],
  );
  // the registry has no such plugin: dms says so on a FATAL line, with exit 0
  r = await call({ target: 'plugins', function: 'install', args: ['badone'] });
  assert.equal(r.isError, true);
  assert.match(
    textOf(r),
    /^FAILED: FATAL {2}go: Error installing plugin: plugin not found: badone\. Nothing was installed/,
  );
  assert.match((await lastRan()).ran.failed, /plugin not found: badone/);
  // the user says no: nothing installed
  answerYes = false;
  try {
    r = await call({ target: 'plugins', function: 'install', args: ['other'] });
    assert.equal(textOf(r), 'Denied by the user.');
  } finally {
    answerYes = true;
  }
  assert.ok(!(await log()).includes('plugins|install|other|'));
  // turning one on has its own card
  got.length = 0;
  r = await call({ target: 'plugins', function: 'enable', args: ['sleepy'] });
  assert.ok(!r.isError, textOf(r));
  assert.equal(got.find((m) => m.type === 'ask')?.title, 'Bmo wants to turn a DMS plugin on');
});

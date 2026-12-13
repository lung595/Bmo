// The PC guides: what is read from a plugin (its README's IPC lines, the comments above its QML functions, the
// answers its source returns), what is written (masked, no private path, capped), when it is made again (a
// fingerprint, one model call at most for the plugins without an IPC section), DMS's own targets, the commands' help,
// the prompt's lines; and the shared checks: a call against its guide, an answer judged.
import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { appendFile, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  checkCall,
  failureOf,
  GUIDE_MAX,
  type Guides,
  guideText,
  parseIpcShow,
  type TargetGuide,
  TIMER_FALLBACK,
} from '../../shared/guides.ts';
import {
  buildGuides,
  docCalls,
  promptLines,
  qmlHandlers,
  refreshGuides,
  watchPlugins,
  watchTurnedOn,
} from '../src/guides.ts';
import { fakeRun, makeDesk } from './guides-desk.ts';

const summary = 'unclear.go: Starts the thing.\nunclear.reset: Puts everything back.';
async function build(o: Partial<Parameters<typeof buildGuides>[0]> = {}) {
  const d = o.plugins ? null : await makeDesk();
  const prompts: string[] = [];
  const b = await buildGuides({
    run: fakeRun(),
    plugins: d?.plugins,
    shell: d?.shell ?? null,
    previous: null,
    summarise: async (p) => {
      prompts.push(p);
      return summary;
    },
    ...o,
  });
  return { ...b, prompts, desk: d };
}

test("Sands' guide: the README's lines first, the comments after, the answers its source returns", async () => {
  const { guides } = await build();
  const g = guides.targets.smartTimer;
  assert.equal(g.title, 'Sands 3.2.0 (DMS plugin smartTimer)');
  assert.equal(g.about, 'Sands: An hourglass timer for the bar.');
  assert.equal(g.plugin, 'smartTimer');
  assert.deepEqual(
    g.fns.map((f) => [f.name, f.doc]),
    [
      ['start', 'same syntax as the launcher'],
      ['stop', 'stops the ringing alarm, else cancels the nearest timer'],
      // no README line: the comment's own text after its example
      ['add', '+5 min on the nearest timer'],
      ['status', 'JSON: every timer, its phase and what is left'],
    ],
  );
  assert.equal(g.fns[0].example, 'start "12 min pasta", start "12 min pâtes"');
  assert.equal(g.fns[2].example, 'add 5');
  // a JSON answer's keys are not answers
  assert.equal(g.fns[3].answers, undefined);
  assert.deepEqual(g.fails, ['Not started', 'No timer']);
  assert.equal(g.verify, 'status');
  assert.equal(g.live, true);
  assert.equal(g.from, 'doc');
  assert.equal(
    guideText(g),
    [
      '# smartTimer: Sands 3.2.0 (DMS plugin smartTimer)',
      'Sands: An hourglass timer for the bar.',
      'Call with dms_ipc: target "smartTimer", the function, its arguments in order (a text with spaces is one argument).',
      '- start(text: string) — same syntax as the launcher e.g. start "12 min pasta", start "12 min pâtes"',
      '- stop() — stops the ringing alarm, else cancels the nearest timer',
      '- add(minutes: int) — +5 min on the nearest timer e.g. add 5',
      '- status() — JSON: every timer, its phase and what is left',
      'Answers that mean it failed: "Not started", "No timer".',
      'To check an action: status.',
    ].join('\n'),
  );
});

test('a plugin with comments only, with nothing, with a prose README: one model call for all, cached', async () => {
  const { guides, prompts, summarised } = await build();
  assert.deepEqual(
    guides.targets.quietPlugin.fns.map((f) => f.doc),
    ['Shows or hides the quiet panel', 'The level, 0 to 10'],
  );
  assert.deepEqual(guides.targets.quietPlugin.fails, ['Invalid level']);
  // nothing at all: the functions by name, and the guide says so
  assert.equal(guides.targets.barePlugin.from, 'none');
  assert.match(guideText(guides.targets.barePlugin), /^No doc: the functions by name only\./m);
  // a README with no IPC lines: its doc summarised by the model, once for every such plugin
  assert.equal(summarised, 1);
  assert.equal(prompts.length, 1);
  assert.match(prompts[0], /## Targets unclear \(functions: go, reset\)\n# Unclear\n\nBind go to a key/);
  assert.doesNotMatch(prompts[0], /barePlugin|smartTimer/);
  assert.equal(guides.targets.unclear.from, 'summary');
  assert.match(
    guideText(guides.targets.unclear),
    /From a summary of its doc \(no IPC section\): check what you did\.\n.*\n- go\(\) — Starts the thing\./,
  );
});

test('the fingerprint: nothing changed, nothing made again nor asked; a new version or README, that plugin only', async () => {
  const first = await build();
  const d = first.desk;
  assert.ok(d);
  // a mark in the cache shows what is reused
  const prev: Guides = JSON.parse(JSON.stringify(first.guides));
  prev.sources['plugin:smartTimer'].targets[0].about = 'cached';
  prev.sources['plugin:quietPlugin'].targets[0].about = 'cached';
  let again = await build({ plugins: d.plugins, shell: d.shell, previous: prev });
  assert.equal(again.prompts.length, 0);
  assert.equal(again.summarised, 0);
  assert.equal(again.guides.targets.smartTimer.about, 'cached');
  assert.equal(again.guides.targets.unclear.from, 'summary');
  // Sands updated: its guide made again (its functions changed too), the others kept
  await writeFile(
    join(d.plugins, 'smartTimer', 'plugin.json'),
    JSON.stringify({
      id: 'smartTimer',
      name: 'Sands',
      version: '3.3.0',
      description: 'An hourglass timer for the bar.',
    }),
  );
  again = await build({ plugins: d.plugins, shell: d.shell, previous: prev });
  assert.equal(again.guides.targets.smartTimer.title, 'Sands 3.3.0 (DMS plugin smartTimer)');
  assert.equal(again.guides.targets.quietPlugin.about, 'cached');
  assert.equal(again.prompts.length, 0);
  // the prose README rewritten: asked again, for that plugin only
  await appendFile(join(d.plugins, 'unclear', 'README.md'), '\nNow go takes no argument.\n');
  again = await build({ plugins: d.plugins, shell: d.shell, previous: first.guides });
  assert.equal(again.prompts.length, 1);
  assert.match(again.prompts[0], /Now go takes no argument/);
});

test('a summary that did not come: the functions by name now, asked again at the next refresh', async () => {
  const first = await build({ summarise: async () => null });
  const d = first.desk;
  assert.ok(d);
  assert.equal(first.summarised, 0);
  assert.equal(first.guides.targets.unclear.from, 'none');
  assert.equal(first.guides.sources['plugin:unclear'].fp, '');
  const again = await build({ plugins: d.plugins, shell: d.shell, previous: first.guides });
  assert.equal(again.prompts.length, 1);
  assert.equal(again.guides.targets.unclear.from, 'summary');
  // no model at all (summarise: null): never asked
  assert.equal((await build({ plugins: d.plugins, shell: d.shell, summarise: null })).summarised, 0);
});

test('what a guide never holds: a secret, a private path, more than its size', async () => {
  const { guides } = await build();
  const leaky = guideText(guides.targets.leaky);
  assert.match(leaky, /logs in with the key in ~\/\.config\/leaky\/key e\.g\. login "token \[masked: GitHub token\]"/);
  assert.doesNotMatch(JSON.stringify(guides), /ghp_|\/home\/alice/);
  // a 4000-line README: one line per function, its doc cut
  const huge = guides.targets.hugePlugin;
  assert.equal(huge.fns.length, 1);
  assert.ok((huge.fns[0].doc ?? '').length <= 200);
  assert.ok((huge.fns[0].doc ?? '').endsWith('…'));
  // a guide is capped whatever a plugin holds
  const many: TargetGuide = {
    ...huge,
    fns: Array.from({ length: 300 }, (_, i) => ({ name: `f${i}`, args: [], ret: 'string', doc: 'x'.repeat(150) })),
  };
  assert.ok(guideText(many).length <= GUIDE_MAX);
  assert.match(guideText(many), /\[… cut\]$/);
});

test("DMS's own targets from its source; heyBMO and a folder without plugin.json are no guides", async () => {
  const { guides } = await build();
  const night = guides.targets.night;
  assert.equal(night.title, 'DMS 2.1.2');
  assert.equal(night.plugin, undefined);
  assert.deepEqual(
    night.fns.map((f) => [f.name, f.doc ?? '']),
    [
      ['toggle', 'Night mode on or off'],
      ['status', ''],
      ['forMinutes', ''],
    ],
  );
  // a bare newline is no answer; a value joined into a text reads …
  assert.deepEqual(night.fns[1].answers, ['Night mode … at …K']);
  assert.deepEqual(night.fns[2].answers, ['DND_SET_FOR_…_SUCCESS']);
  assert.doesNotMatch(guideText(night), /\nDMS\n/);
  assert.equal(guides.targets.heybmo, undefined);
  assert.equal(guides.targets.junk, undefined);
  assert.deepEqual(Object.keys(guides.sources).sort(), [
    'cmd:niri msg',
    'dms',
    'plugin:barePlugin',
    // read (its fingerprint kept), but no guide
    'plugin:heyBMO',
    'plugin:hugePlugin',
    'plugin:leaky',
    'plugin:quietPlugin',
    'plugin:sleepy',
    'plugin:smartTimer',
    'plugin:unclear',
  ]);
});

test('running or not: a plugin that is off, DMS not running, a target only DMS shows', async () => {
  let b = await build();
  assert.equal(b.guides.dms, true);
  assert.equal(b.guides.targets.sleepy.live, false);
  assert.match(guideText(b.guides.targets.sleepy), /^Not running now: the plugin is off/m);
  // DMS down: every guide from the files, not known to run
  const d = b.desk;
  assert.ok(d);
  b = await build({ plugins: d.plugins, shell: d.shell, run: fakeRun({ show: '' }) });
  assert.equal(b.guides.dms, false);
  assert.equal(b.guides.targets.smartTimer.live, null);
  assert.match(promptLines(b.guides), /^\(DMS was not running when BMO woke up: these come from its files\.\)\n/);
  // a target from somewhere no source explains: its functions by name
  b = await build({
    plugins: d.plugins,
    shell: d.shell,
    run: fakeRun({ show: `${'target elsewhere\n  function ping(): string\n  function status(): string\n'}` }),
  });
  assert.deepEqual(b.guides.targets.elsewhere, {
    target: 'elsewhere',
    title: 'DMS IPC',
    about: '',
    fns: [
      { name: 'ping', args: [], ret: 'string' },
      { name: 'status', args: [], ret: 'string' },
    ],
    fails: [],
    live: true,
    from: 'none',
    verify: 'status',
  });
});

test("the commands' help, trimmed to their commands; a command not installed is left out", async () => {
  const { guides } = await build();
  assert.deepEqual(Object.keys(guides.commands), ['niri msg']);
  assert.equal(
    guides.commands['niri msg'].text,
    'Usage: niri msg [OPTIONS] <COMMAND>\nCommands:\n  windows  List open windows\n  action  Do an action\n\nCommands:\n  focus-workspace  Focus a workspace',
  );
});

test("the prompt's lines: plugins first, one line each; panels, his own tools' targets and the off ones grouped", async () => {
  const { guides } = await build();
  const lines = promptLines(guides);
  assert.equal(
    lines,
    [
      '- barePlugin: poke, openPanel',
      '- hugePlugin: zap',
      '- leaky: login',
      '- quietPlugin (Quiet): toggle, setLevel',
      '- smartTimer (Sands: An hourglass timer for the bar.): start, stop, add, status',
      '- unclear (Unclear): go, reset',
      '- Also there, but your own tools do it better: night',
      '- Installed but off: sleepy; dms_ipc plugins enable <id> turns one on (ask first)',
      "- A plugin of DMS's registry that is not here: dms_ipc plugins install <id> (a card asks; dms plugins browse lists them)",
      '- Command guides (dms_ipc with the command as target, then run it with run_shell): niri msg',
    ].join('\n'),
  );
  // no timer plugin: the reminder without one
  const none = { ...guides, targets: { ...guides.targets } };
  delete none.targets.smartTimer;
  assert.ok(promptLines(none).includes(TIMER_FALLBACK));
  assert.equal(promptLines(null), '');
});

test('refreshGuides writes guides.json when something changed, and only then', async () => {
  const d = await makeDesk();
  const file = join(d.root, 'knowledge', 'guides.json');
  const o = { run: fakeRun(), plugins: d.plugins, shell: d.shell, file, summarise: async () => summary };
  await refreshGuides(o);
  const t1 = (await stat(file)).mtimeMs;
  assert.equal(JSON.parse(await readFile(file, 'utf8')).targets.smartTimer.verify, 'status');
  await new Promise((r) => setTimeout(r, 30));
  await refreshGuides(o);
  assert.equal((await stat(file)).mtimeMs, t1);
  await rm(join(d.plugins, 'quiet'), { recursive: true });
  await refreshGuides(o);
  // removed: DMS still shows its target until it restarts, by name only
  assert.equal(JSON.parse(await readFile(file, 'utf8')).targets.quietPlugin.title, 'DMS IPC');
});

test('a plugin installed or updated: the plugins folder watched, made again once it settles', async () => {
  const d = await makeDesk();
  let n = 0;
  const stop = watchPlugins(
    async () => {
      // an update inside a plugin's own folder, as the folders are read again after the first make (a gap without
      // watchers lost it under load)
      if (++n === 1) setImmediate(() => appendFileSync(join(d.plugins, 'smartTimer', 'README.md'), '\nmore\n'));
    },
    d.plugins,
    50,
  );
  try {
    // the watchers are set up
    await new Promise((r) => setTimeout(r, 200));
    await mkdir(join(d.plugins, 'fresh'));
    await writeFile(join(d.plugins, 'fresh', 'plugin.json'), '{"id":"fresh"}');
    for (let i = 0; i < 100 && n < 2; i++) await new Promise((r) => setTimeout(r, 20));
    assert.equal(n, 2);
  } finally {
    stop();
  }
});

test("Sands turned back on in DMS's settings: only its enabled flag going on counts, once the writes settle", async () => {
  const file = join(await mkdtemp(join(tmpdir(), 'bmo-ps-')), 'plugin_settings.json');
  // as DMS writes it: a new file over the old one
  const put = async (o: object) => {
    await writeFile(`${file}.tmp`, JSON.stringify(o));
    await rename(`${file}.tmp`, file);
  };
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  await put({ smartTimer: { enabled: false }, heybmo: { look: 'smooth' } });
  let n = 0;
  const stop = watchTurnedOn(async () => n++, 'smartTimer', file, 50);
  try {
    await wait(100);
    // another plugin's setting, another setting of Sands while it is off: nothing
    await put({ smartTimer: { enabled: false }, heybmo: { look: 'spiderverse' } });
    await put({ smartTimer: { enabled: false, hourglassStyle: 'glassOfTime' }, heybmo: { look: 'spiderverse' } });
    await wait(300);
    assert.equal(n, 0);
    // off to on: once, after a burst of writes, one of them half written
    await put({ smartTimer: { enabled: true }, heybmo: { look: 'spiderverse' } });
    await writeFile(file, '{"smartTimer": {"enab');
    await put({ smartTimer: { enabled: true, hourglassStyle: 'glassOfTime' }, heybmo: { look: 'spiderverse' } });
    for (let i = 0; i < 100 && !n; i++) await wait(20);
    await wait(300);
    assert.equal(n, 1);
    // on to on: nothing
    await put({ smartTimer: { enabled: true, hourglassStyle: 'dune' }, heybmo: { look: 'smooth' } });
    await wait(300);
    assert.equal(n, 1);
    // off, then on again: once more
    await put({ smartTimer: { enabled: false } });
    await wait(300);
    await put({ smartTimer: { enabled: true } });
    for (let i = 0; i < 100 && n < 2; i++) await wait(20);
    assert.equal(n, 2);
  } finally {
    stop();
  }
});

test('the pieces: dms ipc show, a QML handler, a doc call line', () => {
  assert.deepEqual(parseIpcShow('target a\n  function f(x: int, y: string): string\n  signal s()\ntarget b\n'), {
    a: [
      {
        name: 'f',
        args: [
          { name: 'x', type: 'int' },
          { name: 'y', type: 'string' },
        ],
        ret: 'string',
      },
    ],
    b: [],
  });
  // a nested function (inside a Timer of the handler) is not the handler's
  const h = qmlHandlers(
    'IpcHandler { target: "t"\n // Does it\n function go(): string { Timer { function x() {} } return "Done" }\n}',
  );
  assert.deepEqual(h, [
    { target: 't', fns: [{ name: 'go', args: [], ret: 'string', comment: 'Does it', answers: ['Done'] }] },
  ]);
  assert.deepEqual(docCalls('| `dms ipc call t go 5` | Goes five |\n$ dms ipc call t stop   # stops it'), [
    { target: 't', fn: 'go', example: 'go 5', doc: 'Goes five' },
    { target: 't', fn: 'stop', example: 'stop', doc: 'stops it' },
  ]);
});

const SANDS: TargetGuide = {
  target: 'smartTimer',
  title: 'Sands',
  about: 'timer',
  fns: [
    { name: 'start', args: [{ name: 'text', type: 'string' }], ret: 'string' },
    { name: 'add', args: [{ name: 'minutes', type: 'int' }], ret: 'string' },
    { name: 'status', args: [], ret: 'string' },
    { name: 'stop', args: [], ret: 'string' },
    { name: 'quiet', args: [], ret: 'void' },
    { name: 'setOn', args: [{ name: 'on', type: 'bool' }], ret: 'string' },
  ],
  fails: ['No timer', 'Not started: …'],
  live: true,
  from: 'doc',
};

test('a call checked against its guide: the argv, or why not with the right syntax', () => {
  assert.deepEqual(checkCall(SANDS, 'start', ['30 min lasagnes']), { argv: ['30 min lasagnes'] });
  assert.deepEqual(checkCall(SANDS, 'add', [5]), { argv: ['5'] });
  assert.deepEqual(checkCall(SANDS, 'add', ['-5']), { argv: ['-5'] });
  assert.deepEqual(checkCall(SANDS, 'setOn', [true]), { argv: ['true'] });
  assert.match(checkCall(SANDS, 'begin', []).error ?? '', /^smartTimer has no function begin/);
  assert.match(checkCall(SANDS, 'add', ['thirty']).error ?? '', /minutes.*int/);
  assert.match(checkCall(SANDS, 'add', [1.5]).error ?? '', /int/);
  assert.match(checkCall(SANDS, 'setOn', ['maybe']).error ?? '', /bool/);
  assert.match(
    checkCall(SANDS, 'start', []).error ?? '',
    /takes 1 argument, not 0.*Quickshell has no optional arguments/,
  );
  assert.match(checkCall(SANDS, 'stop', ['now']).error ?? '', /takes 0 arguments, not 1/);
});

test('an answer judged: what failed, what did not', () => {
  const f = (fn: string, out: string, code = 0, ret = 'string') => failureOf(SANDS, fn, out, code, ret);
  // the lasagnes
  assert.equal(f('add', 'No timer'), 'No timer');
  assert.equal(f('start', 'Not started: 4 timers at most. #limit'), 'Not started: 4 timers at most. #limit');
  assert.equal(f('start', 'Started: 30 min - Lasagnes'), '');
  // a read is the state, whatever it says
  assert.equal(f('status', 'No timer'), '');
  // DMS and Quickshell's own errors, an exit, nothing at all (but for a void function)
  assert.equal(f('start', 'DMS is not running. Please start DMS first.', 1), 'DMS is not running');
  assert.equal(f('start', 'Target not found.'), 'Target not found');
  assert.equal(f('start', 'Function not found.'), 'Function not found');
  assert.equal(f('add', 'Unable to parse argument "x" as int'), 'Unable to parse argument "x" as int');
  assert.equal(f('start', 'boom', 2), 'exit 2: boom');
  assert.equal(f('stop', ''), 'it answered nothing');
  assert.equal(f('quiet', '', 0, 'void'), '');
  // words that say nothing was done, in English and French; a JSON that says so
  assert.equal(f('stop', 'Aucun minuteur'), 'Aucun minuteur');
  assert.equal(f('stop', 'Error: no device'), 'Error: no device');
  assert.equal(f('stop', '{"snoozed":false,"reason":"nothing is ringing"}'), 'nothing is ringing');
  assert.equal(f('stop', '{"ok":true}'), '');
  assert.equal(f('stop', 'Timer cancelled'), '');
});

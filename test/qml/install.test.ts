// The installer's page, first run and offer (qml/install/): its words and sums (install.mjs) on states the daemon's
// real Installer makes (with fakes: nothing installed, nothing run as root), the uninstall sweep (sweep.mjs) on a
// temp home, then the real views clicked and pictured by Qt's qmltestrunner (tst_install.qml, skipped without it),
// which reads those states from test/qml/out/install-states.json and saves its pictures next to it.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { NAMES as PROCESS_NAMES } from '../../daemon/src/names.ts';
import { AMD, BASE, fake, INTEL, settle } from '../../daemon/test/install-fake.ts';
import * as I from '../../qml/install/install.mjs';
import { NAMES, PARTS, sweepArgv } from '../../qml/install/sweep.mjs';
import type { InstallState } from '../../shared/protocol.ts';
import { RUNNER, runQmlTest } from './qmltest.ts';

const here = import.meta.dirname;
// a Fedora desktop with most system tools, as the mockup's: three PC tools missing
const TOOLS = [
  'bluetoothctl',
  'pactl',
  'wl-copy',
  'wl-paste',
  'notify-send',
  'gtk-launch',
  'rsync',
  'upower',
  'sensors',
];
const BUILD = ['cmake', 'make', 'g++', 'glslc', '/usr/include/vulkan/vulkan.h'];
const DESK = [...BASE, ...TOOLS];
const touch = async (dir: string, ...files: string[]) => {
  for (const f of files) {
    await mkdir(join(dir, f, '..'), { recursive: true });
    await writeFile(join(dir, f), 'x');
  }
};
const VOICE = ['piper/bin/python'];
const EARS = ['whisper/build/bin/whisper-cli', 'models/ggml-large-v3-turbo-q5_0.bin', 'models/ggml-silero-v5.1.2.bin'];
const EXPRESSIVE = [
  'expressive/venv/bin/python',
  'expressive/hf/x',
  'expressive/fish/fish.wav',
  'expressive/cache/hybrid-fish/done',
];
const row = (s: InstallState, id: string) => s.rows.find((r) => r.id === id) ?? assert.fail(id);

// The states the views are drawn with, from the daemon's own Installer
async function states() {
  const out: Record<string, unknown> = {};
  const fresh = await fake({ found: DESK });
  out.fresh = await fresh.inst.state();
  out.planList = await fresh.inst.plan(['piper', 'whisper', 'wmodel', 'engine', 'playerctl', 'ffmpeg', 'cups'], true);
  out.offer = await fresh.inst.offer('dictation');

  const half = await fake({ found: [...DESK, ...BUILD] });
  await touch(half.data, ...VOICE, ...EARS);
  out.half = await half.inst.state();
  out.planHalf = await half.inst.plan(['playerctl', 'ffmpeg', 'cups', 'engine'], true);
  out.planEngine = await half.inst.plan(['engine'], false);
  half.sys.push({
    code: 1,
    out: 'Last metadata expiration check: 0:12:03 ago.\nNo match for argument: playerctl\nError: Unable to find a match: playerctl',
  });
  await half.inst.start(['playerctl', 'ffmpeg', 'cups']);
  out.pkg = await settle(half);

  const build = await fake({ found: [...DESK, ...BUILD] });
  await touch(build.data, ...VOICE);
  build.build.code = 1;
  await build.inst.start(['whisper']);
  await settle(build);
  build.dl = async (url, _file, o) => {
    if (url.includes('ggml')) {
      o.progress?.(232, 549);
      throw new Error('fetch failed: ECONNRESET');
    }
  };
  await build.inst.start(['wmodel']);
  out.build = await settle(build);

  const nix = await fake({ found: DESK });
  (nix.pc as { manager: string }).manager = '';
  await touch(nix.data, ...VOICE, ...EARS);
  out.nix = await nix.inst.state();

  const laptop = await fake({ found: DESK, hw: AMD });
  laptop.pc.power = { battery: 64, onBattery: true };
  out.laptop = await laptop.inst.state();
  out.planLaptop = await laptop.inst.plan(
    ['piper', 'whisper', 'wmodel', 'playerctl', 'ffmpeg', 'cups', 'engine'],
    true,
  );

  const offline = await fake({ found: DESK });
  offline.pc.online = false;
  await touch(offline.data, ...VOICE);
  out.offline = await offline.inst.state();

  const ready = await fake({ found: [...DESK, ...BUILD, 'playerctl', 'ffmpeg', 'lpstat', 'lp'] });
  await touch(ready.data, ...VOICE, ...EARS, ...EXPRESSIVE);
  ready.engine.ok = true;
  out.ready = await ready.inst.state();
  const intel = await fake({ found: DESK, hw: INTEL });
  await touch(intel.data, ...VOICE, ...EARS);
  out.intel = await intel.inst.state();
  return out;
}

test('sizes and times as the page writes them', () => {
  assert.equal(I.size(74), '74 MB');
  assert.equal(I.size(9600), '9.6 GB');
  assert.equal(I.size(11000), '11 GB');
  assert.equal(I.size(2800000), '2.8 TB');
  assert.equal(I.about(15), '15 s');
  assert.equal(I.about(720), 'about 12 min');
});

test('the summary counts the cards ready, Install all leaves the expressive voice out', async () => {
  const s = (await states()) as Record<string, InstallState>;
  const half = I.summary(s.half);
  assert.equal(half.title, '3 of 5 ready');
  assert.match(half.text, /Still missing: 3 PC tools, local AI\./);
  assert.deepEqual(half.ids.sort(), ['cups', 'engine', 'ffmpeg', 'playerctl']);
  assert.equal(half.things, 2);
  assert.ok(half.password);
  assert.ok(!half.ids.includes('expressive'), 'never in Install all');
  // nor Intel's GPU runtime, there only for the expressive voice (it comes with it)
  assert.equal(s.intel.rows.find((r) => r.id === 'levelzero')?.status, 'missing');
  assert.ok(!I.summary(s.intel).ids.includes('levelzero'));
  assert.ok(I.capOf(s.intel.rows, 'voice').ready, 'the voice card is ready without it');
  // Settings › Voice engine on Expressive: missing, it counts, and Install all brings it with Intel's runtime
  const picked = I.summary(s.intel, 'expressive');
  assert.notEqual(picked.title, 'BMO has everything');
  assert.ok(picked.ids.includes('expressive') && picked.ids.includes('levelzero'));
  assert.ok(!I.capOf(s.intel.rows, 'voice', 'expressive').ready);
  assert.ok(I.capOf(s.intel.rows, 'voice', 'auto').ready, 'Auto keeps the light voice: nothing missing');
  // Music is optional: missing, it is neither in the count nor in Install all, and its card says what it lacks
  assert.ok(!half.ids.includes('mpv') && !half.ids.includes('ytdlp'));
  assert.equal(I.capOf(s.half.rows, 'music').sentence, '0 of 2 music tools are here.');
  assert.equal(I.summary(s.ready).title, 'BMO has everything');
  // a system BMO runs nothing on asks no password
  assert.ok(!I.summary(s.nix).password);
  // the cards: ready, their sentence, what they miss
  assert.equal(I.capOf(s.half.rows, 'voice').sentence, 'BMO speaks with his light voice.');
  assert.ok(I.capOf(s.half.rows, 'voice').ready, 'the expressive voice does not count');
  assert.equal(I.capOf(s.half.rows, 'tools').sentence, '9 of 12 PC tools are here.');
  assert.equal(I.capOf(s.fresh.rows, 'dictation').sentence, 'BMO cannot hear you yet.');
  assert.equal(I.capOf(s.ready.rows, 'voice').sentence, 'BMO speaks with his expressive voice.');
});

test('each row says where it is and offers the way out that fits', async () => {
  const s = (await states()) as Record<string, InstallState>;
  assert.deepEqual(I.rowView(row(s.half, 'engine'), s.half.rows), {
    icon: 'download',
    tone: 'todo',
    note: '678 MB',
    action: 'install',
  });
  assert.equal(I.rowView(row(s.half, 'piper'), s.half.rows).note, 'Installed');
  assert.equal(I.rowView(row(s.laptop, 'expressive'), s.laptop.rows).tone, 'na');
  // a failed GPU build offers the processor's, a cut download resumes where it stopped
  const w = row(s.build, 'whisper');
  assert.equal(w.err?.kind, 'build');
  assert.equal(I.rowView(w, s.build.rows).action, 'cpu');
  assert.match(I.rowError(w, s.build.env, s.build.rows)?.title ?? '', /did not build/);
  const m = row(s.build, 'wmodel');
  assert.equal(m.status, 'paused');
  assert.equal(I.rowView(m, s.build.rows).action, 'resume');
  assert.match(I.rowError(m, s.build.env, s.build.rows)?.body ?? '', /keeps the 42 %/);
  // the claude command: not installed by BMO, a link and Check again
  const c = { ...row(s.half, 'claude'), status: 'missing' as const };
  assert.equal(I.rowView(c, s.half.rows).action, 'claude');
});

test('a helper nothing needs any more does not count: the build tools once whisper.cpp is built', async () => {
  const s = (await states()) as Record<string, any>;
  const rows = s.ready.rows.map((r: any) => (r.id === 'build' || r.id === 'uv' ? { ...r, status: 'missing' } : r));
  assert.ok(I.capOf(rows, 'dictation').ready, 'whisper.cpp is built: dictation is ready');
  assert.equal(
    I.rowView(
      rows.find((r: any) => r.id === 'build'),
      rows,
    ).note,
    'Not needed now',
  );
  assert.equal(I.summary({ ...s.ready, rows }).title, 'BMO has everything');
  // whisper.cpp still to build: the tools count again
  const fresh = s.fresh.rows;
  assert.ok(I.capOf(fresh, 'dictation').missing.includes('build'));
});

test('a package the manager does not know: all or nothing, the others offered, the line as it came', async () => {
  const s = (await states()) as Record<string, InstallState>;
  const w = I.sysWords(s.pkg.sysErr, s.pkg.rows);
  assert.equal(w?.title, 'dnf does not know “playerctl”');
  assert.match(w?.body ?? '', /none of the 3 packages: it is all or nothing\. BMO can install the 2 others now\./);
  assert.deepEqual(w?.actions, ['others', 'copyName', 'copyCmd', 'dismiss']);
  assert.equal(I.sysWords({ kind: 'auth', ids: [], cmd: '', others: [] }, [])?.title, 'You closed the password dialog');
  assert.deepEqual(I.sysWords({ kind: 'noagent', ids: [], cmd: 'sudo dnf install -y x', others: [] }, [])?.actions, [
    'copyCmd',
    'check',
  ]);
});

test('the first run: its steps follow the PC, an answer starts what needs no password, the list the rest', async () => {
  const s = (await states()) as Record<string, InstallState>;
  assert.deepEqual(I.steps(s.fresh), ['voice', 'dictation', 'brain', 'local', 'list']);
  assert.deepEqual(I.steps({ ...s.fresh, env: { ...s.fresh.env, vulkan: false, nvidia: false } }), [
    'voice',
    'dictation',
    'brain',
    'list',
  ]);
  assert.equal(I.left(s.fresh), 4);
  assert.equal(I.nextStep(s.fresh), 'voice');
  assert.deepEqual(I.startsNow('light', s.fresh), ['piper']);
  assert.deepEqual(I.startsNow('dictation', s.fresh), ['wmodel'], 'whisper waits for the build tools: root');
  assert.deepEqual(I.startsNow('light', s.half), [], 'already there');
  const answered = {
    ...s.fresh,
    setup: { ...s.fresh.setup, voice: 'light', dictation: 'yes', local: 'no', tools: true },
  };
  assert.deepEqual(I.finishIds(answered as InstallState), [
    'piper',
    'whisper',
    'wmodel',
    'playerctl',
    'ffmpeg',
    'cups',
  ]);
  assert.equal(I.left(answered as InstallState), 1);
  assert.deepEqual(
    I.listLines(answered as InstallState).map((l: any) => [l.name, l.note]),
    [
      ['Light voice', 'To install'],
      ['Dictation', 'Needs your password'],
      ['Local AI engine', 'Not now'],
    ],
  );
});

test('the offer and the plan: their words, the expressive voice listed unticked', async () => {
  const s = (await states()) as Record<string, any>;
  const o = I.offerWords(s.offer);
  assert.equal(o.title, 'Dictation is not installed');
  assert.match(o.body, /your password once/);
  const lines = I.planLines(s.planHalf, s.half.rows, ['playerctl', 'ffmpeg', 'cups', 'engine']);
  assert.deepEqual(
    lines.map((l: any) => [l.name, l.on]),
    [
      ['PC tools', true],
      ['Local AI engine', true],
      ['Expressive voice', false],
    ],
  );
  assert.match(I.planTotals(s.planHalf), /to download · .* on the disk · 500 GB free · /);
  // a thing of one item says what it is made of, not its name twice
  const voice = I.planLines(s.planLaptop, s.laptop.rows, ['piper']).find((l: any) => l.name === 'Light voice');
  assert.equal(voice.parts, 'piper + bmo.onnx');
});

test('what BMO found: each chip says what it changes', async () => {
  const s = (await states()) as Record<string, any>;
  const desk = I.found(s.half.env);
  assert.equal(desk[0].title, 'Fedora Linux 45 · dnf');
  assert.match(desk[1].text, /^NVIDIA/);
  const laptop = I.found(s.laptop.env);
  assert.equal(laptop[2].title, 'On battery · 64 %');
  assert.match(laptop[1].text, /expressive voice is not offered/);
  assert.match(I.found({ ...s.laptop.env, voice: 'xpu' })[1].text, /expressive voice \(PyTorch XPU\) when you pick it/);
  assert.match(I.found(s.nix.env)[0].text, /line to copy/);
  assert.equal(I.found(s.offline.env)[3].title, 'Offline');
});

test('deleting the folder: after the grace, BMO’s downloads go; his conversations, settings and keys stay', async () => {
  const home = await mkdtemp(join(tmpdir(), 'bmo-sweep-'));
  const data = join(home, 'data');
  const plugin = join(home, 'plugin');
  await touch(
    data,
    ...PARTS.map((p: string) => 'heybmo/' + p + '/x'),
    'heybmo/history.json',
    'heybmo/skills/a/SKILL.md',
    // the process list's names (daemon/src/names.ts), and another app's
    ...NAMES.flatMap((n: string) => ['applications/' + n + '.desktop', 'icons/hicolor/scalable/apps/hey' + n + '.svg']),
    'heybmo/bin/bmo-brain',
    'applications/firefox.desktop',
  );
  assert.deepEqual(NAMES, Object.keys(PROCESS_NAMES));
  // the daemon, called bmo: this home's stops, another home's (a test's) stays
  await mkdir(join(home, 'proc'));
  symlinkSync(spawnSync('sh', ['-c', 'command -v sleep'], { encoding: 'utf8' }).stdout.trim(), join(home, 'proc/bmo'));
  const daemon = (h: string) => spawn(join(home, 'proc/bmo'), ['30'], { env: { HOME: h } });
  const mine = daemon(home);
  const theirs = daemon(join(home, 'other'));
  const alive = (p: ReturnType<typeof daemon>) => p.exitCode === null && p.signalCode === null;
  await new Promise((r) => setTimeout(r, 100));
  await touch(home, 'cache/heybmo/uv/x');
  await touch(home, 'cache/heybmo/cuda/00/x.bin');
  const env = { HOME: home, XDG_DATA_HOME: data, XDG_CACHE_HOME: join(home, 'cache'), PATH: process.env.PATH ?? '' };
  const run = (dir: string) => {
    const [cmd, ...args] = sweepArgv(dir, 0);
    return spawnSync(cmd, args, { env, encoding: 'utf8' });
  };
  // the folder came back (an update): nothing goes
  await touch(plugin, 'plugin.json');
  assert.equal(run(plugin).status, 0);
  assert.equal((await readdir(join(data, 'heybmo'))).length, PARTS.length + 3);
  assert.ok(alive(mine));
  // no folder known: nothing at all
  assert.equal(run('').status, 0);
  assert.equal((await readdir(join(data, 'heybmo'))).length, PARTS.length + 3);
  // gone: the installer's parts, the links, the cache and the names, not the rest
  await rm(join(plugin, 'plugin.json'));
  try {
    assert.equal(run(plugin).status, 0);
    await new Promise((r) => setTimeout(r, 100));
    assert.ok(!alive(mine));
    assert.ok(alive(theirs));
  } finally {
    mine.kill();
    theirs.kill();
  }
  assert.deepEqual((await readdir(join(data, 'heybmo'))).sort(), ['history.json', 'skills']);
  assert.ok(!existsSync(join(home, 'cache/heybmo')));
  assert.deepEqual(await readdir(join(data, 'applications')), ['firefox.desktop']);
  assert.deepEqual(await readdir(join(data, 'icons/hicolor/scalable/apps')), []);
});

// DMS's engine warns when a module uses a top-level const above its declaration (qt.qml.usedbeforedeclared), and
// qmltestrunner does not: read the modules for it
test('the QML side’s modules declare their helpers before using them', async () => {
  for (const name of ['install.mjs', 'sweep.mjs']) {
    const lines = (await readFile(join(here, '../../qml/install', name), 'utf8')).split('\n');
    for (const [i, line] of lines.entries()) {
      const m = /^(?:export )?const (\w+) = /.exec(line);
      if (!m) continue;
      const used = new RegExp(`\\b${m[1]}\\b`);
      const early = lines.slice(0, i).findIndex((l) => used.test(l) && !l.trim().startsWith('//'));
      assert.equal(early, -1, `${name}: ${m[1]} is used on line ${early + 1}, declared on line ${i + 1}`);
    }
  }
});

test('the page, the first run and the offer, clicked and pictured', { skip: !RUNNER }, async () => {
  mkdirSync(join(here, 'out'), { recursive: true });
  writeFileSync(join(here, 'out', 'install-states.json'), JSON.stringify(await states()));
  runQmlTest('tst_install.qml', { timeout: 120000, env: { QML_XHR_ALLOW_FILE_READ: '1' } });
});

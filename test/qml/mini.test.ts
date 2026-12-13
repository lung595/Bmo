import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  asleep,
  DEFAULT_KINDS,
  dropPlace,
  KINDS,
  kindOf,
  moveAt,
  nextChange,
  reacts,
  screenAt,
  signOf,
  voiced,
} from '../../qml/mini/mini.mjs';
import { COLS, FACES, ROWS, SIGNS } from '../../qml/mini/pixel.mjs';
import { DEFAULTS } from '../../qml/settings/defaults.mjs';

test('mini: a notification is sorted by its category, then its app, then its words', () => {
  assert.equal(kindOf({ app: 'Vesktop', summary: 'Léa' }), 'messages');
  assert.equal(kindOf({ app: 'whatever', category: 'im.received' }), 'messages');
  assert.equal(kindOf({ app: 'Thunderbird', summary: '3 new messages' }), 'email');
  assert.equal(kindOf({ app: '', entry: 'org.gnome.Calendar' }), 'calendar');
  assert.equal(kindOf({ app: 'Firefox', summary: 'Download complete' }), 'downloads');
  assert.equal(kindOf({ app: 'x', category: 'transfer.complete' }), 'downloads');
  assert.equal(kindOf({ app: 'niri', summary: 'Screenshot captured' }), 'screenshots');
  assert.equal(kindOf({ app: 'DMS', summary: 'Battery low' }), 'system');
  assert.equal(kindOf({ app: 'Spotify', summary: 'Island Song' }), 'music');
  assert.equal(kindOf({ app: 'Sands', summary: 'Pasta' }), 'reminder');
  assert.equal(kindOf({ app: 'Steam', summary: 'Your friend is online' }), 'other');
});

test('mini: he reacts to the kinds checked, to reminders and to anything urgent', () => {
  assert.equal(reacts({ app: 'Vesktop' }, DEFAULT_KINDS), true);
  assert.equal(reacts({ app: 'Spotify' }, DEFAULT_KINDS), false);
  assert.equal(reacts({ app: 'niri', summary: 'Screenshot captured' }, DEFAULT_KINDS), false);
  assert.equal(reacts({ app: 'Spotify', urgent: true }, DEFAULT_KINDS), true);
  assert.equal(reacts({ app: 'Sands' }, []), true);
  assert.equal(reacts({ app: 'Vesktop' }, []), false);
});

test('mini: dropped on another screen, his window opens on that one, whole and under the pointer', () => {
  // as here: HDMI-A-1 at 1x above DP-2 at 1.5x, both 2560 x 1440 logical
  const screens = [
    { name: 'HDMI-A-1', x: 0, y: 0, width: 2560, height: 1440 },
    { name: 'DP-2', x: 0, y: 1440, width: 2560, height: 1440 },
  ];
  const size = { width: 960, height: 640 };
  // on his own screen
  assert.deepEqual(screenAt(screens, 'DP-2', 1280, 500), { screen: 'DP-2', x: 1280, y: 500 });
  assert.deepEqual(dropPlace(screens, 'DP-2', 1280, 500, size), { screen: 'DP-2', x: 800, y: 476 });
  // dragged up from DP-2's bar onto HDMI-A-1: the point comes above DP-2
  assert.deepEqual(screenAt(screens, 'DP-2', 1280, -300), { screen: 'HDMI-A-1', x: 1280, y: 1140 });
  assert.deepEqual(dropPlace(screens, 'DP-2', 1280, -300, size), { screen: 'HDMI-A-1', x: 800, y: 800 });
  // and back down from HDMI-A-1's bar, near a corner: kept whole on DP-2
  assert.deepEqual(dropPlace(screens, 'HDMI-A-1', 2550, 1450, size), { screen: 'DP-2', x: 1600, y: 0 });
  // side by side, of different heights: a drop in the gap under the small one goes to the nearest
  const side = [
    { name: 'A', x: 0, y: 0, width: 1920, height: 1080 },
    { name: 'B', x: 1920, y: 0, width: 1280, height: 720 },
  ];
  assert.equal(screenAt(side, 'A', 2600, 900).screen, 'B');
  assert.equal(screenAt(side, 'A', 1900, 900).screen, 'A');
  assert.deepEqual(dropPlace(side, 'B', -100, 50, size), { screen: 'A', x: 960, y: 26 });
  // no screens (DMS starting): nothing
  assert.equal(dropPlace([], 'DP-2', 10, 10, size), null);
});

const at = (h: number, m = 0) => new Date(2026, 11, 13, h, m, 0, 0);
const night = { dnd: false, nightAuto: true, nightMode: 'time', start: [20, 30], end: [6, 0], isDay: true };

test('mini: he sleeps by the night light schedule, the fixed hours or do not disturb', () => {
  assert.equal(asleep('night', at(21), night), true);
  assert.equal(asleep('night', at(20, 29), night), false);
  assert.equal(asleep('night', at(5, 59), night), true);
  assert.equal(asleep('night', at(6), night), false);
  // the sun's schedule: DMS says whether it is day
  assert.equal(asleep('night', at(12), { ...night, nightMode: 'location', isDay: false }), true);
  assert.equal(asleep('night', at(23), { ...night, nightMode: 'location', isDay: true }), false);
  // no schedule: the fixed hours
  assert.equal(asleep('night', at(23), { ...night, nightAuto: false }), true);
  assert.equal(asleep('night', at(21), { ...night, nightAuto: false }), false);
  assert.equal(asleep('fixed', at(22)), true);
  assert.equal(asleep('fixed', at(7)), false);
  assert.equal(asleep('dnd', at(12), { ...night, dnd: true }), true);
  assert.equal(asleep('dnd', at(23), night), false);
});

test('mini: the sleep timer waits for the next boundary, and none for an event', () => {
  assert.equal(nextChange('fixed', at(21, 30), night), 30 * 60000);
  assert.equal(nextChange('fixed', at(23), night), 8 * 3600000);
  assert.equal(nextChange('night', at(20), night), 30 * 60000);
  assert.equal(nextChange('night', at(20), { ...night, nightMode: 'location' }), -1);
  assert.equal(nextChange('dnd', at(20), night), -1);
  // the night the clocks go forward has 23 hours: he still wakes at 7:00
  const tz = process.env.TZ;
  process.env.TZ = 'Europe/Paris';
  try {
    assert.equal(nextChange('fixed', new Date(2027, 2, 27, 22), night), 8 * 3600000);
  } finally {
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  }
});

test('mini: the sign shows what waits first', () => {
  assert.equal(signOf({ reply: true, reminder: true, thinking: true, music: true, asleep: true }), 'bubble');
  assert.equal(signOf({ reminder: true, music: true }), 'bell');
  assert.equal(signOf({ thinking: true, music: true }), 'dots');
  assert.equal(signOf({ music: true, asleep: true }), 'note');
  assert.equal(signOf({ asleep: true }), 'zz');
  assert.equal(signOf({}), '');
});

test('mini: a move starts and ends at rest; on the LCD it moves by whole cells', () => {
  assert.deepEqual(moveAt('hop', 0, false), { x: 0, y: 0, s: 1, r: 0 });
  assert.equal(moveAt('hop', 460, false), null);
  assert.ok((moveAt('hop', 150, false)?.y ?? 0) < -2);
  const p = moveAt('nodL', 210, true, 4 / 3);
  assert.deepEqual(p, { x: 0, y: 4 / 3, s: 1, r: 0 });
  assert.equal(moveAt('nope', 0, false), null);
});

test("mini: of the daemon's lines, his faces take a sentence's mouth and the end of his voice", () => {
  const mouth = { type: 'mouth', at: 1765666000000, shapes: [[0, 'closed', 1]], len: 300 };
  assert.deepEqual(voiced(JSON.stringify(mouth)), { at: mouth.at, shapes: mouth.shapes, len: 300, mood: '' });
  const sad = { at: mouth.at, shapes: mouth.shapes, len: 300, mood: 'sad' };
  assert.deepEqual(voiced(JSON.stringify({ ...mouth, mood: 'sad' })), sad);
  assert.equal(voiced('{"type":"speaking","on":false}'), 'hush');
  assert.equal(voiced('{"type":"speaking","on":true}'), null);
  // a reply's text is never parsed, whatever it holds
  assert.equal(voiced('{"type":"delta","text":"{\\"type\\":\\"mouth\\""}'), null);
});

test('mini: every LCD grid is 24 x 20 cells of known paints', () => {
  for (const rows of Object.values(FACES)) {
    assert.equal(rows.length, ROWS);
    for (const r of rows) assert.match(r, new RegExp('^[.ksmtg]{' + COLS + '}$'));
  }
  for (const rows of Object.values(SIGNS)) for (const r of rows) assert.match(r, /^[.ks]{24}$/);
});

test('mini: his settings have defaults the store reads, and he is in the Island only when asked', () => {
  const store = readFileSync(join(import.meta.dirname, '../../qml/settings/Store.qml'), 'utf8');
  const keys = Object.keys(DEFAULTS).filter((k) => k.startsWith('mini'));
  assert.equal(keys.length, 10);
  for (const k of keys) assert.match(store, new RegExp(`property \\w+ ${k}: load\\("${k}"\\)`));
  assert.ok(DEFAULTS.miniKinds.every((k) => KINDS.includes(k)));
  assert.equal(DEFAULTS.miniIsland, false);
  assert.equal(DEFAULTS.miniStyle, 'smooth');
  assert.equal(DEFAULTS.miniSleep, 'night');
  assert.equal(DEFAULTS.miniWakeDelay, 600);
  assert.equal(DEFAULTS.miniStandby, 10000);
});

const RUNNER = [
  process.env.QMLTESTRUNNER,
  '/usr/lib64/qt6/bin/qmltestrunner',
  '/usr/lib/qt6/bin/qmltestrunner',
  '/usr/bin/qmltestrunner-qt6',
].find((p) => p && existsSync(p));

test('mini: only a deliberate hover wakes him; a pass, a pointer arriving still or leaving early does not', {
  skip: !RUNNER,
}, () => {
  const run = spawnSync(RUNNER!, ['-input', join(import.meta.dirname, 'tst_minihover.qml')], {
    env: { ...process.env, QT_QPA_PLATFORM: 'offscreen' },
    encoding: 'utf8',
    timeout: 60000,
  });
  const out = run.stdout + run.stderr;
  assert.equal(run.status, 0, out);
  assert.match(out, /Totals: \d+ passed, 0 failed/, out);
  // a binding that throws draws a wrong page without failing a test
  assert.doesNotMatch(out, /TypeError|ReferenceError|Binding loop/, out);
});

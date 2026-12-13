// The settings page (qml/settings/SettingsPage.qml) with the keyboard and the mouse: the rail, the search by
// meaning (accents, French, typos), Enter that opens and lights a row, Ask BMO, a choice saved to the store and shown
// by every page, the Soon rows that do nothing, BMO popping out in the Island (tst_settings.qml), and DMS's page with
// the same sections in sync (tst_dmspage.qml); Qt's qmltestrunner, skipped without it. The pictures land in
// test/qml/out (settings-*.png).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const here = import.meta.dirname;
const RUNNER = [
  process.env.QMLTESTRUNNER,
  '/usr/lib64/qt6/bin/qmltestrunner',
  '/usr/lib/qt6/bin/qmltestrunner',
  '/usr/bin/qmltestrunner-qt6',
].find((p) => p && existsSync(p));

for (const [name, file] of [
  ['the settings page in the window and in the Island', 'tst_settings.qml'],
  ["DMS's page: the same sections, in sync with BMO's", 'tst_dmspage.qml'],
])
  test(name, { skip: !RUNNER }, () => {
    mkdirSync(join(here, 'out'), { recursive: true });
    const run = spawnSync(RUNNER!, ['-import', join(here, 'stubs'), '-input', join(here, file)], {
      env: { ...process.env, QT_QPA_PLATFORM: 'offscreen' },
      encoding: 'utf8',
      timeout: 120000,
    });
    const out = run.stdout + run.stderr;
    assert.equal(run.status, 0, out);
    assert.match(out, /Totals: \d+ passed, 0 failed/, out);
    // a binding that throws draws a wrong page without failing a test
    assert.doesNotMatch(out, /TypeError|ReferenceError|Binding loop/, out);
  });

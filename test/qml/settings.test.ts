// The settings page (qml/settings/SettingsPage.qml) with the keyboard and the mouse: the rail, the search by
// meaning (accents, French, typos), Enter that opens and lights a row, Ask BMO, a choice saved to the store and shown
// by every page, the Soon rows that do nothing, BMO popping out in the Island (tst_settings.qml), and DMS's page with
// the same sections in sync (tst_dmspage.qml); Qt's qmltestrunner, skipped without it. The pictures land in
// test/qml/out (settings-*.png).
import { test } from 'node:test';
import { RUNNER, runQmlTest } from './qmltest.ts';

for (const [name, file] of [
  ['the settings page in the window and in the Island', 'tst_settings.qml'],
  ["DMS's page: the same sections, in sync with BMO's", 'tst_dmspage.qml'],
])
  test(name, { skip: !RUNNER }, () => runQmlTest(file, { timeout: 120000 }));

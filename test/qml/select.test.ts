// Selecting the chat's text with the mouse, copying it and its menu (Copy, Select all, Ask BMO, Read aloud), with Qt's
// qmltestrunner (tst_select.qml, skipped without it); the pictures land in test/qml/out.
import { test } from 'node:test';
import { RUNNER, runQmlTest } from './qmltest.ts';

test('a selection is not a click, Copy takes it or the whole, Ask BMO, the keyboard, Read aloud', {
  skip: !RUNNER,
}, () => {
  runQmlTest('tst_select.qml');
});

// The screen's scroll-down button, with Qt's qmltestrunner (tst_scrolldown.qml, skipped without it): it shows while
// the end is out of sight, a reply does not move a screen scrolled up, Ctrl+End and a message sent go down.
import { test } from 'node:test';
import { RUNNER, runQmlTest } from './qmltest.ts';

test('the scroll-down button: shown, no follow while scrolled up, follow again at the end, Ctrl+End, a message sent', {
  skip: !RUNNER,
}, () => {
  runQmlTest('tst_scrolldown.qml');
});

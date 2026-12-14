// The composer's draft, with Qt's qmltestrunner (tst_draft.qml, skipped without it): the unsent text and pictures
// come back in a new composer, a broken file is ignored.
import { test } from 'node:test';
import { RUNNER, runQmlTest } from './qmltest.ts';

test('the unsent text and pictures come back when the chat opens again', { skip: !RUNNER }, () => {
  runQmlTest('tst_draft.qml');
});

// The chat's command rows with Qt's qmltestrunner (tst_cmdrow.qml, skipped without it): a call whose answer did
// nothing ("No timer") reads failed in red with its reason, like a non-zero exit; one BMO fixed himself in the same
// turn reads "fixed by BMO" in grey; the picture lands in test/qml/out.
import { test } from 'node:test';
import { RUNNER, runQmlTest } from './qmltest.ts';

test('a failed call is a red "failed" row with its reason', { skip: !RUNNER }, () => {
  runQmlTest('tst_cmdrow.qml');
});

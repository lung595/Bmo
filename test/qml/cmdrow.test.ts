// The chat's command rows with Qt's qmltestrunner (tst_cmdrow.qml, skipped without it): a call whose answer did
// nothing ("No timer") reads failed in red with its reason, like a non-zero exit; one BMO fixed himself in the same
// turn reads "fixed by BMO" in grey; the picture lands in test/qml/out.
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

test('a failed call is a red "failed" row with its reason', { skip: !RUNNER }, () => {
  mkdirSync(join(here, 'out'), { recursive: true });
  const run = spawnSync(RUNNER!, ['-import', join(here, 'stubs'), '-input', join(here, 'tst_cmdrow.qml')], {
    env: { ...process.env, QT_QPA_PLATFORM: 'offscreen' },
    encoding: 'utf8',
    timeout: 60000,
  });
  const out = run.stdout + run.stderr;
  assert.equal(run.status, 0, out);
  assert.match(out, /Totals: \d+ passed, 0 failed/, out);
  assert.ok(existsSync(join(here, 'out', 'cmdrow-failed.png')));
});

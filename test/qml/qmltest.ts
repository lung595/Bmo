// Qt's qmltestrunner on a tst_*.qml of this folder, on the DMS and Quickshell stubs, offscreen: its pictures land in
// test/qml/out. A binding that throws draws a wrong page without failing a test, so its warning fails the run.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dirname;
// undefined: no Qt here, the tests that need it skip
export const RUNNER = [
  process.env.QMLTESTRUNNER,
  '/usr/lib64/qt6/bin/qmltestrunner',
  '/usr/lib/qt6/bin/qmltestrunner',
  '/usr/bin/qmltestrunner-qt6',
].find((p) => p && existsSync(p));

export function runQmlTest(file: string, { timeout = 60000, env = {} as Record<string, string> } = {}) {
  mkdirSync(join(here, 'out'), { recursive: true });
  const run = spawnSync(RUNNER!, ['-import', join(here, 'stubs'), '-input', join(here, file)], {
    env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', ...env },
    encoding: 'utf8',
    timeout,
  });
  const out = run.stdout + run.stderr;
  assert.equal(run.status, 0, out);
  assert.match(out, /Totals: \d+ passed, 0 failed/, out);
  assert.doesNotMatch(out, /TypeError|ReferenceError|Binding loop/, out);
}

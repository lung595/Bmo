// The settings' store, headless: a setting saved by an older heyBMO (Sounds, now gone) is left alone and the rest
// reads as before. Needs Qt 6's `qml` (skipped without it).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { DEFAULTS } from '../../qml/settings/defaults.mjs';

const here = import.meta.dirname;
const QML = [process.env.QML_BIN, '/usr/lib64/qt6/bin/qml', '/usr/lib/qt6/bin/qml', '/usr/bin/qml6'].find(
  (p) => p && existsSync(p),
);

test('an old saved Sounds setting breaks nothing; /lang and /voice save only known values', { skip: !QML }, () => {
  assert.equal('fartSound' in DEFAULTS, false);
  const run = spawnSync(
    QML!,
    [join(here, 'StoreProbe.qml'), '--', pathToFileURL(join(here, '../../qml/settings/Store.qml')).href],
    {
      env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', QT_FORCE_STDERR_LOGGING: '1' },
      encoding: 'utf8',
      timeout: 40000,
    },
  );
  assert.equal(run.status, 0, run.stderr);
  assert.doesNotMatch(run.stderr, /Error|TypeError|ReferenceError/, run.stderr);
  const got = JSON.parse(run.stderr.match(/STORE (.*)/)?.[1] ?? 'null');
  assert.deepEqual(got, { motion: 'spiderverse', comic: true, voice: 'dictation', fartSound: false });
  assert.deepEqual(JSON.parse(run.stderr.match(/SAVED (.*)/)?.[1] ?? 'null'), { chatLang: 'en', voice: 'always' });
  assert.deepEqual(JSON.parse(run.stderr.match(/TOGGLE (.*)/)?.[1] ?? 'null'), { off: 'off', back: 'always' });
});

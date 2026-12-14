// The canvas draws on its own thread, and Qt queues every paint asked for it without end: the face asks for a paint
// only once the last one is drawn. Else a heavy scene (the Spider-Verse swap on a HiDPI screen) leaves a queue that
// plays back several times too fast once it ends. Drawn three times bigger, so each drawing takes long, at 60 and
// 120 Hz: at most one paint waits, and the drawing on screen is never far behind his clock.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const here = import.meta.dirname;
const QML = [process.env.QML_BIN, '/usr/lib64/qt6/bin/qml', '/usr/lib/qt6/bin/qml', '/usr/bin/qml6'].find(
  (p) => p && existsSync(p),
);

for (const hz of [60, 120])
  test(`the swap's paints never queue up, at ${hz} Hz`, { skip: !QML }, () => {
    const run = spawnSync(
      QML!,
      [join(here, 'PaintProbe.qml'), '--', String(hz), pathToFileURL(join(here, '../../qml/face/Face.qml')).href],
      {
        env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', QT_FORCE_STDERR_LOGGING: '1', QT_SCALE_FACTOR: '3' },
        encoding: 'utf8',
        timeout: 60000,
      },
    );
    const out = run.stdout + run.stderr;
    assert.equal(run.status, 0, out);
    assert.doesNotMatch(out, /TypeError|ReferenceError|Binding loop/, out);
    const line = out.split('\n').find((l) => l.includes('RESULT '));
    assert.ok(line, out);
    const r = JSON.parse(line.slice(line.indexOf('RESULT ') + 7));
    assert.ok(r.most <= 2, `${r.most} paints waited for the canvas's thread`);
    assert.ok(r.late < 0.5, `the drawing on screen was ${r.late.toFixed(2)} s behind his clock`);
  });

// The face in front of a video, headless (TvProbe.qml): after any move he hops back into his seat facing us,
// with no jump from one frame to the next, and his screen's picture shows when the same URL comes back at
// another size and when it is a data: URL (Jellyfin's). Needs Qt 6's `qml` (skipped without it).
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

type Result = {
  name: string;
  jump?: { legs: number; turn: number };
  legs?: number;
  facing?: number;
  ready?: boolean;
  size?: number[] | null;
};

test('in front of a video: back in his seat facing us after any move, and the picture shows', { skip: !QML }, () => {
  const run = spawnSync(
    QML!,
    [
      join(here, 'TvProbe.qml'),
      '--',
      pathToFileURL(join(here, '../../qml/face/Face.qml')).href,
      join(here, '../render/poster.datauri'),
    ],
    {
      env: {
        ...process.env,
        QT_QPA_PLATFORM: 'offscreen',
        QT_FORCE_STDERR_LOGGING: '1',
        QML_XHR_ALLOW_FILE_READ: '1',
      },
      encoding: 'utf8',
      timeout: 60000,
    },
  );
  assert.equal(run.status, 0, run.stderr);
  // a picture the canvas refuses throws in the paint (drawImage), and cuts the rest of him
  assert.doesNotMatch(run.stderr, /drawImage|Error/, run.stderr);
  const results = new Map<string, Result>();
  for (const m of run.stderr.matchAll(/RESULT (.*)/g)) {
    const r = JSON.parse(m[1]) as Result;
    results.set(r.name, r);
  }
  for (const name of [
    'manual',
    'frontside_180',
    'backside_180',
    'pivot',
    'manual-bail',
    'fall',
    'backflip',
    'cartwheel',
  ]) {
    const r = results.get(name);
    assert.ok(r?.jump, `${name}: no result\n${run.stderr}`);
    assert.ok(r.jump.legs < 0.1, `${name}: his legs jump into the seat (${r.jump.legs})`);
    assert.ok(r.jump.turn < 0.1, `${name}: he turns with a jump (${r.jump.turn})`);
    assert.equal(r.legs, 1, `${name}: not back in his seat`);
    assert.ok((r.facing ?? 0) > 0.95, `${name}: not facing us as before (${r.facing})`);
  }
  assert.deepEqual(results.get('art-0'), { name: 'art-0', ready: true, size: [200, 200] });
  assert.deepEqual(results.get('art-1'), { name: 'art-1', ready: true, size: [200, 300] });
});

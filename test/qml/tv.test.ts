// The face in front of a video, headless (TvProbe.qml): his face on his screen whenever he is himself (a move, a
// gag, a scene, his voice, the chat thinking, the video paused) and the picture once he sits again; paused he
// stands up first, then his face comes; he rises out of his seat into a move and hops back into it after, facing us, with no jump from one
// frame to the next; the media controls only with the picture; and his screen's picture shows when the same URL
// comes back at another size and when it is a data: URL (Jellyfin's). Needs Qt 6's `qml` (skipped without it).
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
  screens?: Record<string, [string, number]>;
  art?: boolean;
  face?: boolean;
};

test('in front of a video: his face or the picture, seated or up, never a jump', { skip: !QML }, () => {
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
    // seated he faces us, whatever his idle was doing when he sat down
    assert.ok((r.facing ?? 0) > 0.999, `${name}: not facing us as before (${r.facing})`);
  }
  assert.ok((results.get('rise')?.jump as unknown as number) < 0.1, 'he snaps out of his seat into a move');
  // his face whenever he is himself; the picture once he sits and watches; paused, he stands
  const S = results.get('screens')?.screens;
  assert.ok(S, run.stderr);
  const face = (k: string) => assert.equal(S[k][0], 'face', `${k}: ${JSON.stringify(S[k])}`);
  const art = (k: string) => assert.deepEqual(S[k], ['art', 1], `${k}: ${JSON.stringify(S[k])}`);
  art('seated');
  for (const k of ['move', 'move-hop', 'repeat', 'skate', 'keys', 'hey', 'fart', 'swap']) face(k);
  for (const k of ['think', 'talk', 'voice']) assert.deepEqual(S[k], ['face', 1], `${k}: seated, his face`);
  for (const k of ['move-after', 'swap-after', 'think-after', 'talk-after', 'voice-after', 'replay', 'video-again'])
    art(k);
  // paused: he stands up first, the picture still on, then his face
  for (const k of ['paused', 'paused-rising'])
    assert.ok(S[k][0] === 'art' && S[k][1] > 0 && S[k][1] < 1, `${k}: ${JSON.stringify(S[k])}`);
  assert.deepEqual(S['paused-up'], ['face', 0], 'paused: he stands up');
  face('replay-hop');
  assert.deepEqual(S.stopped, ['', 0], 'stopped: out of video mode');
  assert.deepEqual(results.get('controls'), { name: 'controls', art: true, face: false });
  assert.deepEqual(results.get('art-0'), { name: 'art-0', ready: true, size: [200, 200] });
  assert.deepEqual(results.get('art-1'), { name: 'art-1', ready: true, size: [200, 300] });
});

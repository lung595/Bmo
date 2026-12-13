// His screen in front of a video (qml/face/tv.mjs): the picture or his face for what he is doing, when he sits,
// and the old TV's switch between them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { idleAt, sit } from '../../qml/face/poses.mjs';
import { OFF_LEN, ON_LEN, screenWant, seatWant, tubeAt } from '../../qml/face/tv.mjs';

const watching = {
  tv: true,
  playing: true,
  acting: false,
  scene: false,
  seated: true,
  up: false,
  held: false,
  shown: 'art',
};

test('the picture only while he sits and watches; his face whenever he is himself', () => {
  assert.equal(screenWant(watching), 'art');
  for (const k of ['acting', 'scene', 'held'] as const) assert.equal(screenWant({ ...watching, [k]: true }), 'face', k);
  assert.equal(screenWant({ ...watching, seated: false, shown: 'face' }), 'face', 'not yet back in his seat');
  assert.equal(screenWant({ ...watching, seated: false, shown: '' }), 'face', 'a video starts: not yet in his seat');
  assert.equal(screenWant({ ...watching, tv: false }), '');
});

test('paused, he stands up first with the picture on, and his face comes once he is up', () => {
  const paused = { ...watching, playing: false };
  assert.equal(screenWant(paused), 'art', 'still in his seat');
  assert.equal(screenWant({ ...paused, seated: false }), 'art', 'on his way up');
  assert.equal(screenWant({ ...paused, seated: false, up: true }), 'face', 'up');
  // paused while his face showed (he spoke, he was hopping back in): it stays
  assert.equal(screenWant({ ...paused, seated: false, shown: 'face' }), 'face');
  // played again on his way up: the picture stays while he sits back down
  assert.equal(screenWant({ ...watching, seated: false }), 'art');
  // played again once up: his face until he is back in his seat
  assert.equal(screenWant({ ...watching, seated: false, up: true, shown: 'face' }), 'face');
});

test('he sits while the video plays and he does nothing else', () => {
  assert.equal(seatWant(watching), true);
  assert.equal(seatWant({ ...watching, playing: false }), false);
  assert.equal(seatWant({ ...watching, acting: true }), false);
  assert.equal(seatWant({ ...watching, scene: true }), false);
  assert.equal(seatWant({ ...watching, tv: false }), false);
  // talking and thinking keep him seated
  assert.equal(seatWant({ ...watching, held: true }), true);
});

test('off: the picture squeezes to a bright line, then a dot, then his face opens', () => {
  assert.deepEqual(tubeAt('off', -0.01), { show: 'art', fx: null });
  const squeeze = tubeAt('off', 0.04);
  assert.equal(squeeze?.show, 'art');
  assert.ok(squeeze?.fx && squeeze.fx.sy < 0.6 && squeeze.fx.sx === 1 && squeeze.fx.glow > 0.4);
  const line = tubeAt('off', 0.09);
  assert.equal(line?.show, 'none');
  assert.ok(line?.fx && line.fx.sy < 0.05 && line.fx.sx > 0.5 && line.fx.glow === 1);
  const dot = tubeAt('off', 0.15);
  assert.ok(dot?.fx && dot.fx.sx < 0.05 && dot.fx.sy < 0.05);
  const on = tubeAt('off', 0.2);
  assert.equal(on?.show, 'face');
  assert.equal(tubeAt('off', OFF_LEN), null);
});

test('on: a dot, a line, then the picture opens from it', () => {
  assert.deepEqual(tubeAt('on', -0.01), { show: 'face', fx: null });
  assert.equal(tubeAt('on', 0.02)?.show, 'none');
  const line = tubeAt('on', 0.08);
  assert.ok(line?.fx && line.fx.sx > 0.5 && line.fx.sy < 0.05);
  const open = tubeAt('on', 0.15);
  assert.equal(open?.show, 'art');
  assert.ok(open?.fx && open.fx.sy > 0.3 && open.fx.sy < 1);
  assert.equal(tubeAt('on', ON_LEN), null);
});

test('the switch never jumps: the squeeze changes a little from one 60 fps frame to the next', () => {
  for (const dir of ['off', 'on']) {
    let last = { sx: 1, sy: 1 };
    for (let s = 0; s < 0.25; s += 1 / 60) {
      const fx = tubeAt(dir, s)?.fx ?? { sx: 1, sy: 1 };
      // the picture and his face open from the line, and close to it, never from or to a full screen at once
      if (s > 0) assert.ok(Math.abs(fx.sy - last.sy) < 0.6, `${dir} at ${s}: ${JSON.stringify(fx)}`);
      last = fx;
    }
  }
});

test('seated he faces us at any moment of his idle: its sway and the wave turn him no more', () => {
  for (let t = 0; t < 16; t += 0.05) {
    const o = idleAt(t);
    sit(o, 1);
    assert.equal(o.turn, -0.45, `at ${t.toFixed(2)}`);
  }
});

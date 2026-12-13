import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, mkdtemp, writeFile } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { heyFace } from '../src/hey.ts';

const hit = () => 0.1,
  miss = () => 0.5;

test('hey: only a greeting, any case, punctuation, maybe bmo', () => {
  for (const t of ['salut', 'Hey!', 'BONJOUR.', 'hello bmo', 'Coucou BMO !', 'yo', 'hi?!', '  salut, bmo…  ', 'hey 👋'])
    assert.deepEqual(heyFace(t, 'spiderverse', false, hit), { face: true, only: true }, t);
});

test('hey: a greeting with a request still plays the face, the model answers', () => {
  for (const t of ['salut, mets de la musique', 'hey bmo what time is it', 'hello hello'])
    assert.deepEqual(heyFace(t, 'spiderverse', false, hit), { face: true, only: false }, t);
});

test('hey: not greetings', () => {
  for (const t of ['hier', 'yoga', 'history', 'bonjourno', 'mets de la musique, salut', 'heyy', 'bmo'])
    assert.equal(heyFace(t, 'spiderverse', false, hit), null, t);
});

test('hey: one in five, never twice in a row', () => {
  assert.deepEqual(heyFace('salut', 'spiderverse', false, miss), { face: false, only: false });
  assert.deepEqual(heyFace('salut', 'spiderverse', true, hit), { face: false, only: false });
  assert.equal(heyFace('salut', 'spiderverse', false, () => 0.199)!.face, true);
  assert.equal(heyFace('salut', 'spiderverse', false, () => 0.2)!.face, false);
  // a run of draws that would all hit: hey, then not, then hey
  let last = false;
  const faces = [1, 2, 3, 4].map(() => (last = heyFace('hey', 'spiderverse', last, hit)!.face));
  assert.deepEqual(faces, [true, false, true, false]);
});

test('hey: not in the smooth look', () => {
  for (const look of ['smooth', undefined, '']) assert.equal(heyFace('salut', look, false, hit), null);
});

test('hey: a bare greeting in Spider-Verse is answered at once, without the model, and kept', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-h-'));
  // a claude that only echoes, and leaves a mark when it gets a greeting
  await writeFile(
    join(dir, 'claude'),
    `#!/usr/bin/env node
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  const t = JSON.parse(l).message.content;
  console.log(JSON.stringify({ type: 'result', result: 'écho ' + t, total_cost_usd: 0, usage: {} }));
});
`,
  );
  await chmod(join(dir, 'claude'), 0o755);
  const env = {
    ...process.env,
    PATH: dir + ':' + process.env.PATH,
    XDG_RUNTIME_DIR: dir,
    // the brains' settings and caches in the test's folder, and no models.dev fetch
    XDG_CONFIG_HOME: dir,
    XDG_CACHE_HOME: dir,
    BMO_MODELS_DEV_URL: 'http://127.0.0.1:9/none',
    BMO_HISTORY: join(dir, 'history.json'),
  };
  const d = spawn(process.execPath, [join(import.meta.dirname, '../src/main.ts'), '--serve'], {
    env,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  await new Promise((r) => d.stderr!.once('data', r));
  try {
    const c = createConnection(join(dir, 'heybmo.sock')).on('error', () => {});
    const evs: any[] = [];
    let wake = () => {};
    createInterface({ input: c }).on('line', (l) => {
      evs.push(JSON.parse(l));
      wake();
    });
    const done = () =>
      new Promise<any>((r) => {
        const look = () => {
          const i = evs.findIndex((e) => e.type === 'done');
          if (i < 0) wake = look;
          else r(evs.splice(0, i + 1));
        };
        look();
      });
    // the draw is random: say salut until the face comes (1 in 5; 80 misses in a row would be about 1 in 10^8)
    let got: any[] = [];
    for (let i = 0; i < 80 && !got.some((e) => e.type === 'hey'); i++) {
      c.write(JSON.stringify({ type: 'say', text: 'Salut !', look: 'spiderverse' }) + '\n');
      got = await done();
    }
    assert.deepEqual(
      got.filter((e) => !['history', 'config', 'trust', 'dictionary'].includes(e.type)).map((e) => e.type),
      ['user', 'hey', 'done'],
    );
    assert.equal(got.at(-1).text, 'hey');
    const c2 = createConnection(join(dir, 'heybmo.sock')).on('error', () => {});
    const h = await new Promise<any>((r) => createInterface({ input: c2 }).once('line', (l) => r(JSON.parse(l))));
    assert.deepEqual(
      h.messages.slice(-2).map((m: any) => [m.role, m.text]),
      [
        ['user', 'Salut !'],
        ['bmo', 'hey'],
      ],
    );
    // smooth: the model answers
    c.write(JSON.stringify({ type: 'say', text: 'salut', look: 'smooth' }) + '\n');
    assert.equal((await done()).at(-1).text, 'écho salut');
    c.end();
    c2.end();
  } finally {
    d.kill();
  }
});

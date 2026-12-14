// The voice's CUDA cache filled ahead (install/prefill.ts): when the daemon may run it, how many loads, the marker,
// and a load stopped at once when the user is back
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { type Idle, mayPrefill, Prefill, prefill, prefilled, QUIET_MS, wantPrefill } from '../src/install/prefill.ts';

const idle = (o: Partial<Idle> = {}): Idle => ({
  wanted: true,
  voice: false,
  localAI: false,
  busy: false,
  quietMs: QUIET_MS,
  needMb: 4500,
  gpu: () => ({ freeMb: 12000, use: 3 }),
  ...o,
});
const temp = () => mkdtemp(join(tmpdir(), 'bmo-cuda-'));
// what a load writes in the cache: mb more (a sparse file, no disk taken)
async function grow(dir: string, mb: number): Promise<void> {
  await mkdir(dir, { recursive: true });
  const f = join(dir, `${Math.random()}.bin`);
  await writeFile(f, '');
  await truncate(f, mb * 2 ** 20);
}
const until = async (ok: () => boolean) => {
  for (let i = 0; i < 400 && !ok(); i++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(ok());
};

test('the prefill is wanted only for a voice that would be loaded: Voice on, Expressive or Auto, on a CUDA PC', () => {
  const pc = { installed: true, device: 'cuda' as const, battery: false };
  for (const mode of ['dictation', 'always'] as const)
    for (const engine of ['expressive', 'auto'] as const)
      assert.equal(wantPrefill(mode, engine, pc), true, mode + engine);
  // Light never loads it, Voice Off says nothing
  for (const mode of ['off', 'dictation', 'always'] as const) assert.equal(wantPrefill(mode, 'light', pc), false, mode);
  for (const engine of ['expressive', 'auto'] as const) assert.equal(wantPrefill('off', engine, pc), false, engine);
  // no voice, no GPU or one without CUDA's cache (XPU, ROCm), on battery
  assert.equal(wantPrefill('always', 'expressive', { ...pc, installed: false }), false);
  for (const device of ['', 'xpu', 'rocm'] as const)
    assert.equal(wantPrefill('always', 'expressive', { ...pc, device }), false, device);
  assert.equal(wantPrefill('always', 'expressive', { ...pc, battery: true }), false);
});

test('switched from Light to Expressive, the daemon still up: the next tick fills the cache', async () => {
  let engine: 'light' | 'expressive' = 'light';
  let spawned = 0;
  const p = new Prefill({
    idle: () => idle({ wanted: wantPrefill('always', engine, { installed: true, device: 'cuda', battery: false }) }),
    spawn: () => {
      spawned++;
      const c = Object.assign(new EventEmitter(), { kill: () => true });
      setImmediate(() => c.emit('exit', 0));
      return c as never;
    },
    dir: await temp(),
    driver: '1.0',
    log: () => undefined,
  });
  assert.equal(p.awake(), false);
  p.tick();
  assert.equal(spawned, 0);
  engine = 'expressive';
  assert.equal(p.awake(), true);
  p.tick();
  await until(() => spawned > 0);
});

test('the prefill runs only when BMO is idle and the GPU is free', () => {
  assert.equal(mayPrefill(idle()), true);
  const no: [string, Partial<Idle>][] = [
    ['filled, no voice, no CUDA GPU or on battery', { wanted: false }],
    ['the expressive voice loaded', { voice: true }],
    ['the local AI awake', { localAI: true }],
    ['a reply running', { busy: true }],
    ['the user here a minute ago', { quietMs: QUIET_MS - 60_000 }],
    ['a game holding the VRAM', { gpu: () => ({ freeMb: 3000, use: 3 }) }],
    ['a game using the GPU', { gpu: () => ({ freeMb: 12000, use: 85 }) }],
  ];
  for (const [why, o] of no) assert.equal(mayPrefill(idle(o)), false, why);
  // nvidia-smi is asked last, only when the rest allows
  let asked = 0;
  mayPrefill(
    idle({
      busy: true,
      gpu: () => {
        asked++;
        return { freeMb: 12000, use: 0 };
      },
    }),
  );
  assert.equal(asked, 0);
});

test('loads until one adds under 5 MB, at most 6, then the marker for this driver', async () => {
  // the real daemon's loads on a new cache: 3 to 5 of them
  const dir = await temp();
  const mb = [239, 164, 71, 8, 2, 1];
  let n = 0;
  assert.equal(
    await prefill(
      async () => {
        await grow(dir, mb[n++]);
        return true;
      },
      dir,
      '620.85.02',
    ),
    true,
  );
  assert.equal(n, 5);
  assert.equal(prefilled(dir, '620.85.02'), true);
  // a new driver throws the cache away: filled again, here at once (it holds everything already)
  assert.equal(prefilled(dir, '625.10'), false);
  n = 0;
  await prefill(
    async () => {
      n++;
      return true;
    },
    dir,
    '625.10',
  );
  assert.equal(n, 1);
  assert.equal(prefilled(dir, '625.10'), true);
  // a cache that never stops growing: 6 loads
  const always = await temp();
  n = 0;
  await prefill(
    async () => {
      n++;
      await grow(always, 10);
      return true;
    },
    always,
    'x',
  );
  assert.equal(n, 6);
  // a load stopped or failed: no marker
  const stopped = await temp();
  n = 0;
  const done = await prefill(
    async () => {
      if (++n === 2) return false;
      await grow(stopped, 100);
      return true;
    },
    stopped,
    'x',
  );
  assert.equal(done, false);
  assert.equal(prefilled(stopped, 'x'), false);
});

test("the daemon's prefill: not while busy, stopped at once when the user is back, given up after two failures", async () => {
  type Kid = EventEmitter & { kill: () => void };
  const kids: Kid[] = [];
  let state = idle({ busy: true });
  const p = new Prefill({
    idle: () => state,
    spawn: () => {
      const k = Object.assign(new EventEmitter(), { kill: () => k.emit('exit', null, 'SIGKILL') });
      kids.push(k);
      return k as never;
    },
    dir: await temp(),
    driver: 'x',
    log: () => undefined,
  });
  p.tick();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(kids.length, 0, 'a reply runs');
  assert.equal(p.awake(), true, 'the daemon waits up for it');
  state = idle();
  p.tick();
  await until(() => kids.length === 1);
  // the user talks: the load ends, and it is no failure; at the next idle minute it starts again
  p.stop();
  await new Promise((r) => setTimeout(r, 20));
  p.tick();
  await until(() => kids.length === 2);
  // a worker that fails twice: given up, the daemon no longer waits up
  kids[1].emit('exit', 1, null);
  await new Promise((r) => setTimeout(r, 20));
  p.tick();
  await until(() => kids.length === 3);
  kids[2].emit('exit', 1, null);
  await new Promise((r) => setTimeout(r, 20));
  p.tick();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(kids.length, 3);
  assert.equal(p.awake(), false);
});

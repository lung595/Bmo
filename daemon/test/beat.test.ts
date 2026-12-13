// The beat: the tempo cache (kept, 0600, bounded, a broken file forgiven), the daemon's answer to a track (from
// the cache, else heard once, in track time; never on battery; nothing kept from silence or an abort), and
// pw-record read from its output (a fake one that plays a click track).
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ServerEvent } from '../../shared/protocol.ts';
import { Beat, RATE, type Recording, record } from '../src/beat.ts';
import { TempoCache } from '../src/tempo-cache.ts';

function clicks(bpm: number, offset: number, seconds: number) {
  const x = new Float32Array(RATE * seconds),
    p = 60 / bpm;
  for (let t = offset; t < seconds; t += p) {
    const i0 = Math.round(t * RATE);
    for (let i = 0; i < 40 && i0 + i < x.length; i++) x[i0 + i] = 0.6 * Math.exp(-i / 8) * (i % 2 ? 1 : -1);
  }
  return x;
}

test('the cache keeps each song, in a 0600 file, the most recent ones', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-tempo-'));
  const file = join(dir, 'sub', 'tempo.json');
  const c = new TempoCache(file, 3);
  assert.equal(await c.get('a'), null);
  await c.put('a', { bpm: 120, offset: 0.1, energy: 0.5 });
  await c.put('b', { bpm: 90, offset: 0.2, energy: 0.3 });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const again = new TempoCache(file, 3);
  assert.deepEqual({ ...(await again.get('a')), at: 0 }, { bpm: 120, offset: 0.1, energy: 0.5, at: 0 });
  await again.put('c', { bpm: 100, offset: 0, energy: 0.5 });
  await again.put('d', { bpm: 100, offset: 0, energy: 0.5 });
  assert.equal(again.size, 3);
  assert.equal(await again.get('a'), null, 'the oldest went');
  // a bad tempo is not kept
  await again.put('e', { bpm: Number.NaN, offset: 0, energy: 0.5 });
  assert.equal(await again.get('e'), null);
  const raw = JSON.parse(await readFile(file, 'utf8'));
  assert.deepEqual(Object.keys(raw.songs), ['b', 'c', 'd']);
});

test('a broken cache file is forgiven', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-tempo-'));
  const file = join(dir, 'tempo.json');
  await writeFile(file, '{ not json');
  const c = new TempoCache(file);
  assert.equal(await c.get('x'), null);
  await c.put('x', { bpm: 110, offset: 0.3, energy: 0.4 });
  assert.equal((await new TempoCache(file).get('x'))?.bpm, 110);
});

// a Beat with a fake recorder: what it hears, and how often it was asked
async function beatWith(hear: () => { samples: Float32Array; start: number } | null) {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-beat-'));
  const events: ServerEvent[] = [];
  let records = 0;
  let stopped = false;
  const rec = (): Recording => {
    records++;
    return { done: Promise.resolve(stopped ? null : hear()), stop: () => (stopped = true) };
  };
  const beat = new Beat((e) => events.push(e), new TempoCache(join(dir, 'tempo.json')), rec);
  return { beat, events, records: () => records, file: join(dir, 'tempo.json') };
}

test('an unknown song is heard once, its beat given in track time, then comes from the cache', async () => {
  const b = await beatWith(() => ({ samples: clicks(128, 0.137, 6), start: 1500 }));
  // at 1000 ms the track was at 30 s: the first sample is 30.5 s into it, its first click 30.637 s
  await b.beat.handle({ key: 'band\nsong', pos: 30, at: 1000, listen: true });
  const ev = b.events[0] as any;
  assert.equal(ev.type, 'tempo');
  assert.equal(ev.bpm, 128);
  assert.equal(ev.heard, true);
  const period = 60 / 128,
    want = 30.637 % period;
  const d = Math.abs(ev.offset - want);
  assert.ok(Math.min(d, period - d) < 0.02, `offset ${ev.offset} for ${want}`);
  // again, even with listening allowed: from the cache, nothing heard
  await b.beat.handle({ key: 'band\nsong', pos: 50, at: 9000, listen: true });
  assert.equal(b.records(), 1);
  assert.equal((b.events[1] as any).bpm, 128);
  assert.equal((b.events[1] as any).heard, undefined);
  assert.equal((await stat(b.file)).mode & 0o777, 0o600);
});

test('a song played twice as fast keeps its beat in track time', async () => {
  const b = await beatWith(() => ({ samples: clicks(120, 0.1, 6), start: 2000 }));
  await b.beat.handle({ key: 'fast', pos: 10, at: 1000, rate: 2, listen: true });
  // first sample at 10 + 1 s * 2 = 12 s of the track; a click 0.1 s later in the sound
  const ev = b.events[0] as any;
  const want = 12.1 % 0.5,
    d = Math.abs(ev.offset - want);
  assert.ok(Math.min(d, 0.5 - d) < 0.02, `offset ${ev.offset} for ${want}`);
});

test('no listening allowed (on battery): no tempo, nothing heard', async () => {
  const b = await beatWith(() => ({ samples: clicks(128, 0, 6), start: 0 }));
  await b.beat.handle({ key: 'k', pos: 1, at: 1, listen: false });
  assert.deepEqual(b.events, [{ type: 'tempo', key: 'k', bpm: null }]);
  assert.equal(b.records(), 0);
  await b.beat.handle({ key: '', listen: true });
  assert.equal(b.events.length, 1);
});

test('silence, or the chat aborting, keeps nothing', async () => {
  const b = await beatWith(() => ({ samples: new Float32Array(RATE * 6), start: 0 }));
  await b.beat.handle({ key: 'quiet', pos: 0, at: 0, listen: true });
  assert.equal((b.events[0] as any).bpm, null);
  await b.beat.handle({ key: 'quiet', pos: 0, at: 0, listen: false });
  assert.equal((b.events[1] as any).bpm, null, 'not cached');
  const c = await beatWith(() => null);
  await c.beat.handle({ key: 'gone', pos: 0, at: 0, listen: true });
  assert.equal((c.events[0] as any).bpm, null);
});

test('a song skipped while heard: the next one is heard at once, the first end frees nothing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-beat-'));
  const ends: ((v: null) => void)[] = [];
  const rec = (): Recording => ({ done: new Promise((r) => ends.push(r)), stop: () => {} });
  const beat = new Beat(() => {}, new TempoCache(join(dir, 'tempo.json')), rec);
  const tick = () => new Promise((r) => setTimeout(r, 50));
  const a = beat.handle({ key: 'a', pos: 0, at: 0, listen: true });
  await tick();
  await beat.handle({ key: 'a', abort: true });
  const b = beat.handle({ key: 'b', pos: 0, at: 0, listen: true });
  await tick();
  assert.equal(ends.length, 2, 'b heard');
  ends[0](null);
  await a;
  await beat.handle({ key: 'c', pos: 0, at: 0, listen: true });
  assert.equal(ends.length, 2, 'b still heard, c waits');
  ends[1](null);
  await b;
});

test('pw-record is read from its output, in memory', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-pw-'));
  const fake = join(dir, 'pw-record');
  // a fake pw-record: checks it is asked for the sink's monitor, then plays a click track as raw floats
  await writeFile(
    fake,
    `#!/usr/bin/env node
const a = process.argv.slice(2);
if (!a.includes('--raw') || !a.join(' ').includes('stream.capture.sink')) process.exit(3);
const rate = Number(a[a.indexOf('--rate') + 1]), n = Number(a[a.indexOf('-n') + 1]);
const b = Buffer.alloc(n * 4);
for (let t = 0.2; t < n / rate; t += 0.5) for (let i = 0; i < 40; i++) { const k = Math.round(t * rate) + i; if (k < n) b.writeFloatLE(0.6 * Math.exp(-i / 8) * (i % 2 ? 1 : -1), k * 4); }
process.stdout.write(b);
`,
  );
  await chmod(fake, 0o755);
  process.env.BMO_PW_RECORD = fake;
  try {
    const t0 = Date.now();
    const got = await record(2, RATE).done;
    assert.ok(got);
    assert.equal(got.samples.length, RATE * 2);
    assert.ok(Math.abs(got.start - t0) < 3000);
    assert.ok(Math.abs(Math.abs(got.samples[Math.round(0.2 * RATE)]) - 0.6) < 1e-6);
  } finally {
    delete process.env.BMO_PW_RECORD;
  }
});

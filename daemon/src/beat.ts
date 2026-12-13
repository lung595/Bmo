// The beat BMO dances on. The chat says which track plays (it knows from MPRIS) and whether BMO may listen; the
// tempo comes from the cache, else, once per song ever, from about six seconds of what the default sink plays:
// pw-record at a low rate into memory, analysed (tempo.ts) and dropped. Nothing is written but the result, and
// nothing leaves the machine. The beat goes back in track time, so the player's position keeps the phase after.
import { spawn } from 'node:child_process';
import type { ServerEvent } from '../../shared/protocol.ts';
import { estimateTempo } from './tempo.ts';
import type { TempoCache } from './tempo-cache.ts';

export const RATE = 11025;
export const SECONDS = 6;

export type Recording = {
  // the samples, and when the first one was heard (ms since the epoch); null when stopped or failed
  done: Promise<{ samples: Float32Array; start: number } | null>;
  stop: () => void;
};

// seconds of the default sink's monitor, mono at rate, as 32-bit floats in memory
export function record(seconds: number, rate: number): Recording {
  const n = Math.round(seconds * rate);
  const p = spawn(
    process.env.BMO_PW_RECORD || 'pw-record',
    [
      '--raw',
      '--rate',
      String(rate),
      '--channels',
      '1',
      '--format',
      'f32',
      '--latency',
      '20ms',
      '-P',
      JSON.stringify({
        'stream.capture.sink': true,
        'node.name': 'heybmo-beat',
        'node.description': 'BMO hears the beat',
      }),
      '-n',
      String(n),
      // the default sink's monitor; BMO_BEAT_TARGET another sink's (a silent one, to test)
      ...(process.env.BMO_BEAT_TARGET ? ['--target', process.env.BMO_BEAT_TARGET] : []),
      '-',
    ],
    { stdio: ['ignore', 'pipe', 'ignore'] },
  );
  const chunks: Buffer[] = [];
  let first = 0,
    firstBytes = 0,
    stopped = false;
  p.stdout.on('data', (c: Buffer) => {
    if (!first) {
      first = Date.now();
      firstBytes = c.length;
    }
    chunks.push(c);
  });
  const timer = setTimeout(() => p.kill(), (seconds + 4) * 1000);
  const done = new Promise<{ samples: Float32Array; start: number } | null>((resolve) => {
    p.on('error', () => resolve(null));
    p.on('close', () => {
      clearTimeout(timer);
      if (stopped || !first) return resolve(null);
      const all = Buffer.concat(chunks);
      // a copy on its own buffer: Float32Array needs aligned bytes
      const samples = new Float32Array(Math.floor(all.length / 4));
      for (let i = 0; i < samples.length; i++) samples[i] = all.readFloatLE(i * 4);
      // the first chunk came when its last sample was heard
      resolve({ samples, start: first - (firstBytes / 4 / rate) * 1000 });
    });
  });
  return {
    done,
    stop: () => {
      stopped = true;
      p.kill();
    },
  };
}

type TempoMessage = { key?: unknown; pos?: unknown; at?: unknown; rate?: unknown; listen?: unknown; abort?: unknown };

export class Beat {
  private broadcast: (ev: ServerEvent) => void;
  private cache: TempoCache;
  private rec: typeof record;
  // the song being heard, one at a time
  private hearing: { key: string; stop: () => void } | null = null;

  constructor(broadcast: (ev: ServerEvent) => void, cache: TempoCache, rec = record) {
    this.broadcast = broadcast;
    this.cache = cache;
    this.rec = rec;
  }

  async handle(m: TempoMessage): Promise<void> {
    const key = typeof m.key === 'string' ? m.key.slice(0, 500) : '';
    if (!key) return;
    if (m.abort === true) {
      if (this.hearing?.key === key) {
        this.hearing.stop();
        // free at once: the next song (asked in the same tick) is heard, not dropped
        this.hearing = null;
      }
      return;
    }
    const known = await this.cache.get(key);
    if (known) {
      this.broadcast({ type: 'tempo', key, bpm: known.bpm, offset: known.offset, energy: known.energy });
      return;
    }
    if (m.listen !== true || !Number.isFinite(m.pos) || !Number.isFinite(m.at)) {
      this.broadcast({ type: 'tempo', key, bpm: null });
      return;
    }
    // another song is being heard: this one waits for the chat to ask again
    if (this.hearing) return;
    const r = this.rec(SECONDS, RATE);
    this.hearing = { key, stop: r.stop };
    const got = await r.done;
    // aborted: the chat knows, and another song may be heard by now (its place stays)
    if (this.hearing?.stop !== r.stop) return;
    this.hearing = null;
    const t = got ? estimateTempo(got.samples, RATE) : null;
    if (!got || !t) {
      // silence or stopped: nothing kept, so it may be heard another time
      this.broadcast({ type: 'tempo', key, bpm: null });
      return;
    }
    // the first sample's place in the track, then the beat there
    const speed = Number.isFinite(m.rate) && (m.rate as number) > 0 ? (m.rate as number) : 1;
    const t0 = (m.pos as number) + ((got.start - (m.at as number)) / 1000) * speed,
      period = 60 / t.bpm;
    const offset = Math.round(((((t0 + t.offset) % period) + period) % period) * 10000) / 10000;
    await this.cache.put(key, { bpm: t.bpm, offset, energy: t.energy });
    this.broadcast({ type: 'tempo', key, bpm: t.bpm, offset, energy: Math.round(t.energy * 1000) / 1000, heard: true });
  }
}

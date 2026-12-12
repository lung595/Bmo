// BMO's skateboard, heard: one sound for the whole ride, synthesized fresh each time (no recorded audio). The
// face gives its events in seconds from the start: roll (the wheels for dur seconds: a rumble of filtered noise
// with the clack of the deck's joints, louder while fast), pop (the tail's wooden snap), land (the wheels and
// the deck hitting the ground), thud (BMO himself on the ground), clatter (the board tumbling away alone).
// `node skate-sound.ts '<events json>'` renders it to $XDG_RUNTIME_DIR and plays it with pw-play;
// `--out file.wav` only writes it.
import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { wav } from './fart.ts';

const RATE = 22050;
export const KINDS = ['roll', 'pop', 'land', 'thud', 'clatter'] as const;
type Kind = (typeof KINDS)[number];
// [seconds from the start, kind, seconds it lasts (roll), gain 0-1]
export type SkateEvent = [number, Kind, number, number];
const MAX_SECONDS = 20;

// Events checked: known kinds, times and gains in range, at most 64; a bad message never breaks the sound
export function cleanEvents(v: unknown): SkateEvent[] {
  if (!Array.isArray(v)) return [];
  const out: SkateEvent[] = [];
  for (const e of v.slice(0, 64)) {
    if (!Array.isArray(e) || !KINDS.includes(e[1])) continue;
    const t = Number(e[0]),
      dur = Number(e[2]) || 0,
      gain = e[3] === undefined ? 1 : Number(e[3]);
    if (!(t >= 0 && t < MAX_SECONDS) || !(gain >= 0)) continue;
    out.push([t, e[1], Math.min(Math.max(0, dur), 4), Math.min(1, gain)]);
  }
  return out;
}

// The ride as a mono 16-bit WAV: the same events and seed give the same sound
export function render(events: SkateEvent[], seed: number): Buffer {
  let s = seed >>> 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = (a: number, b: number) => a + (b - a) * rnd();
  const end = Math.min(MAX_SECONDS, Math.max(0.3, ...events.map(([t, k, d]) => t + (k === 'roll' ? d : 0.5))) + 0.2);
  const n = Math.floor(end * RATE),
    out = new Float32Array(n);
  // a short knock: a decaying resonance at f plus a burst of noise, the wood and the trucks
  const knock = (at: number, f: number, len: number, g: number, noise: number) => {
    const i0 = Math.floor(at * RATE),
      m = Math.floor(len * RATE),
      f2 = f * r(1.4, 1.8);
    let lp = 0;
    for (let i = 0; i < m && i0 + i < n; i++) {
      const t = i / RATE,
        env = Math.exp((-6 * t) / len);
      lp += 0.35 * (rnd() * 2 - 1 - lp);
      out[i0 + i] +=
        g *
        env *
        (0.6 * Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(2 * Math.PI * f2 * t) + noise * lp * Math.exp(-40 * t));
    }
  };
  for (const [at, kind, dur, gain] of events) {
    if (kind === 'pop') knock(at, r(700, 1000), 0.09, 0.9 * gain, 1.6);
    else if (kind === 'land') {
      knock(at, r(90, 130), 0.16, 0.8 * gain, 0.6);
      knock(at + 0.012, r(500, 750), 0.07, 0.5 * gain, 1.2);
    } else if (kind === 'thud') knock(at, r(60, 90), 0.22, gain, 0.4);
    else if (kind === 'clatter')
      for (let k = 0; k < 5; k++) knock(at + k * r(0.06, 0.13), r(400, 1100), 0.06, gain * (0.8 - k * 0.12), 1.4);
    else {
      // the wheels: low noise that rumbles, a joint's clack at each turn of the speed; fades in and out
      const i0 = Math.floor(at * RATE),
        m = Math.floor(dur * RATE),
        cut = 1 - Math.exp((-2 * Math.PI * r(180, 320)) / RATE);
      let lp = 0,
        lp2 = 0,
        ph = 0;
      for (let i = 0; i < m && i0 + i < n; i++) {
        const t = i / RATE,
          u = t / dur,
          speed = 0.35 + 0.65 * (1 - u),
          env = Math.min(1, t / 0.08, (dur - t) / 0.25) * speed;
        lp += cut * (rnd() * 2 - 1 - lp);
        lp2 += cut * (lp - lp2);
        ph += (9 * speed) / RATE;
        const clack = ph % 1 < 0.004 ? 0.5 : 0;
        out[i0 + i] += gain * env * (1.8 * lp2 + clack * (rnd() - 0.5));
      }
    }
  }
  return wav(out, RATE);
}

if (import.meta.main) {
  const i = process.argv.indexOf('--out');
  const file = i > 0 ? process.argv[i + 1] : join(process.env.XDG_RUNTIME_DIR || '/tmp', 'heybmo-skate.wav');
  let events: SkateEvent[] = [];
  try {
    events = cleanEvents(JSON.parse(process.argv[2] ?? '[]'));
  } catch {}
  if (events.length) {
    await writeFile(file, render(events, randomInt(2 ** 32)));
    if (i < 0) spawn('pw-play', [file], { stdio: 'ignore' }).on('error', () => {});
  }
}

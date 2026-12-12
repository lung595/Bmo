// BMO's fart sound, synthesized fresh each time (no recorded audio): a low buzzy flutter, a 60-140 Hz pulse
// train with a random pitch glide and wobble, filtered noise, a random amplitude envelope, sometimes a squeak
// at the end. `node fart.ts` renders one to $XDG_RUNTIME_DIR and plays it with pw-play; `--out file.wav` only writes it.
import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const RATE = 22050;
export const PEAK = 0.3; // a polite volume: the loudest sample, of full scale

// A mono 16-bit WAV, 0.4-1.2 s, from a seed: the same seed gives the same sound
export function render(seed: number): Buffer {
  let s = seed >>> 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = (a: number, b: number) => a + (b - a) * rnd();
  const dur = r(0.4, 1.2),
    n = Math.floor(dur * RATE);
  const f0 = r(60, 140),
    glide = r(-0.45, 0.25),
    wobHz = r(5, 16),
    wob = r(0.04, 0.18),
    duty = r(0.12, 0.35);
  const cut = 1 - Math.exp((-2 * Math.PI * r(350, 900)) / RATE),
    ncut = 1 - Math.exp((-2 * Math.PI * r(250, 700)) / RATE),
    noise = r(0.15, 0.4);
  // the envelope: a quick attack, two or three random swells, a tail
  const bumps = Array.from({ length: 2 + Math.floor(rnd() * 2) }, () => [r(0.1, 0.9), r(0.08, 0.3), r(0.4, 1)]);
  const squeak = rnd() < 0.35 ? { len: r(0.06, 0.15), f: r(300, 600), to: r(0.7, 1.5) } : null;
  const out = new Float32Array(n);
  let ph = 0,
    lp = 0,
    nlp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE,
      u = t / dur;
    const f = f0 * (1 + glide * u) * (1 + wob * Math.sin(2 * Math.PI * wobHz * t) + 0.03 * (rnd() - 0.5));
    ph = (ph + f / RATE) % 1;
    const pulse = ph < duty ? 1 - ph / duty : (-duty / (1 - duty)) * 0.5;
    lp += cut * (pulse - lp);
    nlp += ncut * (rnd() * 2 - 1 - nlp);
    let env = Math.min(1, t / 0.015) * Math.min(1, (dur - t) / 0.06);
    env *= 0.35 + bumps.reduce((a, [c, w, h]) => a + h * Math.exp(-(((u - c) / w) ** 2)), 0);
    let v = env * (lp + noise * nlp * (0.5 + lp));
    if (squeak && t > dur - squeak.len) {
      const q = (t - (dur - squeak.len)) / squeak.len;
      v += 0.4 * Math.sin(Math.PI * q) * Math.sin(2 * Math.PI * squeak.f * (1 + (squeak.to - 1) * q) * t);
    }
    out[i] = v;
  }
  return wav(out, RATE);
}

// Samples as a mono 16-bit WAV, scaled so the loudest is PEAK of full scale
export function wav(out: Float32Array, rate: number): Buffer {
  const n = out.length;
  let peak = 1e-9;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const w = Buffer.alloc(44 + n * 2);
  w.write('RIFF', 0);
  w.writeUInt32LE(36 + n * 2, 4);
  w.write('WAVEfmt ', 8);
  w.writeUInt32LE(16, 16);
  w.writeUInt16LE(1, 20);
  w.writeUInt16LE(1, 22);
  w.writeUInt32LE(rate, 24);
  w.writeUInt32LE(rate * 2, 28);
  w.writeUInt16LE(2, 32);
  w.writeUInt16LE(16, 34);
  w.write('data', 36);
  w.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) w.writeInt16LE(Math.round((out[i] / peak) * PEAK * 32767), 44 + i * 2);
  return w;
}

if (import.meta.main) {
  const i = process.argv.indexOf('--out');
  const file = i > 0 ? process.argv[i + 1] : join(process.env.XDG_RUNTIME_DIR || '/tmp', 'heybmo-fart.wav');
  await writeFile(file, render(randomInt(2 ** 32)));
  if (i < 0) spawn('pw-play', [file], { stdio: 'ignore' }).on('error', () => {});
}

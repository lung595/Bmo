// A song's tempo from a few seconds of it, in plain TypeScript: an onset envelope (the rise of the energy in
// three bands, a kick's, a voice's and a hi-hat's), its autocorrelation summed over the beat's multiples (a
// tempogram) weighted toward a dancer's tempo so half or double time is not taken for the beat, the period
// refined between frames, then the beat's phase. Also how energetic the song is, for how big BMO dances.

export type Tempo = {
  // beats a minute
  bpm: number;
  // seconds from the start of the samples to the first beat, in [0, 60 / bpm)
  offset: number;
  // 0 calm to 1 wild
  energy: number;
  // how clear the pulse is, 0 to 1 (below about 0.1 there is no beat to speak of)
  clarity: number;
};

// the envelope's rate: 200 frames a second, 5 ms each
const FPS = 200;
const MIN_BPM = 60;
const MAX_BPM = 200;

// A one-pole low-pass filter's coefficient for a cutoff at hz
function pole(hz: number, rate: number) {
  return 1 - Math.exp((-2 * Math.PI * hz) / rate);
}

// The onset envelopes at about FPS (a whole number of samples a frame): in each band, the rise of the log
// energy from one frame to the next (falls are left out), then what stands above its own recent level. all:
// the bands summed; low: the kick's band alone, which tells the beat from its half or double
export function onsets(x: Float32Array, rate: number): { all: Float32Array; low: Float32Array } {
  const hop = Math.max(1, Math.round(rate / FPS)),
    n = Math.floor(x.length / hop);
  const a1 = pole(150, rate),
    a2 = pole(2500, rate);
  const bands = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  let l1 = 0,
    l2 = 0;
  for (let f = 0; f < n; f++) {
    let e0 = 0,
      e1 = 0,
      e2 = 0;
    for (let i = f * hop; i < (f + 1) * hop; i++) {
      const s = x[i];
      l1 += a1 * (s - l1);
      l2 += a2 * (s - l2);
      const lo = l1,
        mid = l2 - l1,
        hi = s - l2;
      e0 += lo * lo;
      e1 += mid * mid;
      e2 += hi * hi;
    }
    bands[0][f] = e0 / hop;
    bands[1][f] = e1 / hop;
    bands[2][f] = e2 / hop;
  }
  const rise = bands.map((raw) => {
    // a triangle of 80 ms centred on the frame, so the beating of two close notes is not taken for hits
    const b = new Float32Array(n),
      r = new Float32Array(n);
    for (let f = 0; f < n; f++) {
      let sum = 0;
      for (let j = -7; j <= 7; j++) sum += (8 - Math.abs(j)) * raw[Math.max(0, Math.min(n - 1, f + j))];
      b[f] = sum / 64;
    }
    // log energy relative to the band's own level, so a loud bass does not drown the hi-hat
    let mean = 0;
    for (let f = 0; f < n; f++) mean += b[f];
    mean = mean / n || 1e-12;
    let prev = Math.log(1 + b[0] / mean);
    for (let f = 1; f < n; f++) {
      const v = Math.log(1 + b[f] / mean);
      r[f] = Math.max(0, v - prev);
      prev = v;
    }
    return r;
  });
  const sum = new Float32Array(n);
  [1, 0.8, 0.6].forEach((w, k) => {
    for (let f = 0; f < n; f++) sum[f] += w * rise[k][f];
  });
  return { all: aboveMean(sum), low: aboveMean(rise[0]) };
}

// What stands above a running mean of 0.25 s
function aboveMean(env: Float32Array) {
  const n = env.length,
    out = new Float32Array(n),
    w = Math.round(FPS / 8);
  for (let c = 0; c < n; c++) {
    let s = 0,
      k = 0;
    for (let j = Math.max(0, c - w); j <= Math.min(n - 1, c + w); j++, k++) s += env[j];
    out[c] = Math.max(0, env[c] - s / k);
  }
  return out;
}

// The envelope's autocorrelation at lag L (fractional lags interpolate), normalized by its value at 0
function autocorr(env: Float32Array, lag: number, zero: number) {
  const L = Math.floor(lag),
    fr = lag - L;
  let s = 0;
  for (let i = 0; i + L + 1 < env.length; i++) s += env[i] * (env[i + L] * (1 - fr) + env[i + L + 1] * fr);
  return s / (env.length - L) / zero;
}

// A dancer's prior: tempos near 115 are the beat; half or double of it are less likely (an octave each way)
function prior(bpm: number) {
  const o = Math.log2(bpm / 115);
  return Math.exp(-0.5 * (o / 0.75) ** 2);
}

// The envelope's value at a fractional frame
function at(env: Float32Array, f: number) {
  if (f < 0 || f >= env.length - 1) return 0;
  const i = Math.floor(f),
    k = f - i;
  return env[i] * (1 - k) + env[i + 1] * k;
}

// The tempo of x (mono, at rate), or null when nothing with a beat plays (silence, a voice alone)
export function estimateTempo(x: Float32Array, rate: number): Tempo | null {
  let rms = 0;
  for (let i = 0; i < x.length; i++) rms += x[i] * x[i];
  rms = Math.sqrt(rms / Math.max(1, x.length));
  if (rms < 0.003 || x.length < rate * 2) return null;
  const { all: env, low } = onsets(x, rate),
    fps = rate / Math.max(1, Math.round(rate / FPS));
  let zero = 0;
  for (let i = 0; i < env.length; i++) zero += env[i] * env[i];
  zero /= env.length;
  if (zero <= 0) return null;
  // the tempogram: each lag scored with its multiples, so the beat's period wins over a lone echo
  const lagOf = (bpm: number) => (60 * fps) / bpm;
  let best = 0,
    bestLag = 0;
  const score = (lag: number) => {
    let s = 0,
      wsum = 0;
    for (let k = 1; k <= 4; k++) {
      if (lag * k >= env.length * 0.6) break;
      s += autocorr(env, lag * k, zero) / k;
      wsum += 1 / k;
    }
    return wsum ? s / wsum : 0;
  };
  const scores: [number, number][] = [];
  for (let lag = Math.floor(lagOf(MAX_BPM)); lag <= Math.ceil(lagOf(MIN_BPM)); lag++) {
    const raw = score(lag),
      s = raw * prior(lagOf(1) / lag);
    scores.push([lag, raw]);
    if (s > best) {
      best = s;
      bestLag = lag;
    }
  }
  if (!bestLag) return null;
  // between frames: the top of a parabola through the best lag and its neighbours, then a finer look
  const y0 = score(bestLag - 1),
    y1 = score(bestLag),
    y2 = score(bestLag + 1);
  const den = y0 - 2 * y1 + y2;
  let lag = bestLag + (den < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (y0 - y2)) / den)) : 0);
  // the kick tells the beat from its half or double: a pulse the kick does not keep is the eighths (hi-hats),
  // and a kick that keeps a pulse twice as fast is the beat
  let lowZero = 0;
  for (let i = 0; i < low.length; i++) lowZero += low[i] * low[i];
  lowZero /= low.length;
  if (lowZero > 0) {
    const kick = (l: number) => (l < low.length * 0.6 ? autocorr(low, l, lowZero) : 0);
    if (lag * 2 <= lagOf(MIN_BPM) && kick(lag) < 0.5 * kick(lag * 2)) lag *= 2;
    else if (
      lag / 2 >= lagOf(MAX_BPM) &&
      kick(lag / 2) > 0.8 * kick(lag) &&
      prior(lagOf(1) / (lag / 2)) > 0.5 * prior(lagOf(1) / lag)
    )
      lag /= 2;
  }
  // the best phase at that lag, then the beats' own times fitted by a line: the period to a fraction of a frame
  let fit = { lag, ph: combPhase(env, lag) };
  for (let i = 0; i < 2; i++) fit = refine(env, fit.lag, fit.ph);
  let bpm = (60 * fps) / fit.lag;
  // produced music sits on a whole tempo (or a half): take it when it is that close
  const whole = Math.round(bpm),
    half = Math.round(bpm * 2) / 2;
  if (Math.abs(bpm - whole) < 0.2) bpm = whole;
  else if (Math.abs(bpm - half) < 0.1) bpm = half;
  const period = (60 * fps) / bpm;
  // the phase: the fitted line's, at the period kept
  const bestPh = ((fit.ph % period) + period) % period;
  // how clear the pulse is: the beat's autocorrelation against the envelope's floor
  const raws = scores.map((s) => s[1]).sort((a, b) => a - b);
  const floor = raws[Math.floor(raws.length / 2)];
  const clarity = Math.max(0, Math.min(1, (score(fit.lag) - floor) / (1 - floor || 1)));
  // the triangle puts a hit's rise about 32 ms before the hit itself
  const offset = (((bestPh / fps + 0.032) % (60 / bpm)) + 60 / bpm) % (60 / bpm);
  return { bpm, offset, energy: energyOf(x, rate, env, bpm, clarity), clarity };
}

// Where a comb at the period lag collects the most onsets, in frames from the start
function combPhase(env: Float32Array, lag: number) {
  let best = 0,
    bestS = -1;
  for (let ph = 0; ph < lag; ph += 0.25) {
    let s = 0;
    for (let f = ph; f < env.length; f += lag) s += at(env, f) + 0.5 * (at(env, f - 1) + at(env, f + 1));
    if (s > bestS) {
      bestS = s;
      best = ph;
    }
  }
  return best;
}

// The beats' own times: near each beat the comb expects, the envelope's peak (between frames), then a line
// through them weighted by their strength, its slope the period and its start the phase
function refine(env: Float32Array, lag: number, ph: number) {
  let top = 0;
  for (let i = 0; i < env.length; i++) top = Math.max(top, env[i]);
  const pts: [number, number, number][] = [];
  const reach = Math.max(2, Math.round(lag * 0.12));
  for (let n = 0, f = ph; f < env.length - 1; n++, f = ph + n * lag) {
    const c = Math.round(f);
    let m = -1,
      mi = -1;
    for (let i = Math.max(1, c - reach); i <= Math.min(env.length - 2, c + reach); i++)
      if (env[i] > m) {
        m = env[i];
        mi = i;
      }
    if (mi < 0 || m < top * 0.25) continue;
    const y0 = env[mi - 1],
      y1 = env[mi],
      y2 = env[mi + 1],
      den = y0 - 2 * y1 + y2;
    pts.push([n, mi + (den < 0 ? (0.5 * (y0 - y2)) / den : 0), m]);
  }
  if (pts.length < 4) return { lag, ph };
  let sw = 0,
    sx = 0,
    sy = 0,
    sxx = 0,
    sxy = 0;
  for (const [x, y, w] of pts) {
    sw += w;
    sx += w * x;
    sy += w * y;
    sxx += w * x * x;
    sxy += w * x * y;
  }
  const slope = (sw * sxy - sx * sy) / (sw * sxx - sx * sx);
  if (!(Math.abs(slope - lag) < lag * 0.05)) return { lag, ph };
  return { lag: slope, ph: (sy - slope * sx) / sw };
}

// How energetic: a clear, fast pulse with bright hits dances big; a soft pad at 70 sways
function energyOf(x: Float32Array, rate: number, env: Float32Array, bpm: number, clarity: number) {
  // the share of the energy above 2.5 kHz (hi-hats, cymbals, bright voices)
  const a = pole(2500, rate);
  let l = 0,
    hi = 0,
    all = 0;
  for (let i = 0; i < x.length; i++) {
    l += a * (x[i] - l);
    const h = x[i] - l;
    hi += h * h;
    all += x[i] * x[i];
  }
  const bright = Math.min(1, (hi / (all || 1)) * 4);
  // how often something hits: onsets above a quarter of the strongest, a second
  let top = 0;
  for (let i = 0; i < env.length; i++) top = Math.max(top, env[i]);
  let hits = 0;
  for (let i = 1; i < env.length - 1; i++) if (env[i] > top / 6 && env[i] >= env[i - 1] && env[i] > env[i + 1]) hits++;
  const density = Math.min(1, hits / (x.length / rate) / 6);
  const pace = Math.max(0, Math.min(1, (bpm - 75) / 70));
  return Math.max(0, Math.min(1, 0.2 * clarity + 0.25 * bright + 0.2 * density + 0.35 * pace));
}

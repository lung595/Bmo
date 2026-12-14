// The winter sweater frame by frame, to look at and to check that nothing on it pops: a full turn in 2.5° steps, every
// move (keyed, by formula, the dance's, the falls), its two scenes and the battery swap, at 30 frames a second, in
// Smooth (Spider-Verse holds its drawings on purpose). Each run's frames are compared one to the next: a jump of the
// sweater's own pixels (its reds and greens, which BMO has none of) or a frame far more different from the next than
// the frames around it is listed, with its two frames, unless the same run without the sweater jumps there too (his
// own fast moves: a spin, a roll, the robot's snaps). Each frame is also run without painting (sweater-trace.qml) for
// what may go wrong with a sleeve (sleeveFaults() in sweater.mjs): a cut end lying on his front, as if the sleeve were
// glued onto it, or a hand on the wrong side of its cuff, or hidden in it like in a mitten. Not part of npm test (a
// few minutes): `node test/render/sweater-sweep.ts [out] [run,run…]`; exits 1 when something jumps outside the scenes'
// own cuts or a sleeve goes wrong. `--limbs`: the limbs' sweep (sweep-limbs.ts, every turn, move, fall, dance and
// trick at 240 steps a second) with the sweater on: its sleeves' faults at each step, and the jumps of where their
// stroke starts (`--limbs regex`: only the sweeps it names). `--box`: the box's sweep (sweep-box.ts) with the sweater on: nothing of the box jumps under it.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { MOVE_NAMES } from '../../qml/face/dance.mjs';
import { ACT_LENGTHS, KEY_MOVES } from '../../qml/face/moves.mjs';
import { grabInit } from '../../qml/face/realism.mjs';
import { sweaterLift } from '../../qml/face/swap.mjs';
import { decodePng, diffShare, type Image } from './png.ts';
import { type Size, scan, sweeps } from './sweep-box.ts';
import { scenarios, trace } from './sweep-limbs.ts';

const here = import.meta.dirname;
const FACE = pathToFileURL(join(here, '../../qml/face/Face.qml')).href;
const ARGS = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const OUT = ARGS[0] ?? join(tmpdir(), 'sweater-sweep');
const FPS = 30;
// only these runs, when named (a comma list after the folder)
const ONLY = ARGS[1]?.split(',');
// a cut end of a sleeve this deep inside his outline (in sleeve widths) lies on his front: where the arm goes behind
// his edge aslant, it lies about half a width in, a little more by his rounded corners
export const CUT = 0.75;
// the runs at a steady speed, where the sweater's own pixels change by about as much each frame
const STEADY = ['turn', 'turn-arms', 'turn-comic', 'tilt'];

// cuts: the scenes' own, [from, to] in seconds
// at: a steady run's frame at any place between two of its frames (a step is looked at again at finer ones)
type Run = {
  name: string;
  props?: object;
  calls?: unknown[][];
  frames: object[];
  cuts?: number[][];
  at?: (i: number) => object;
};
const steady = (n: number, at: (i: number) => object) => ({ at, frames: Array.from({ length: n }, (_, i) => at(i)) });
const times = (len: number, f: (x: number) => object) =>
  Array.from({ length: Math.round(len * FPS) + 1 }, (_, i) => f(i / FPS));
// turned by a hand, stills with no clock: his feet have come round with him, as they do under a real drag
// (realism.mjs's grabStep), or his box would be twisted over feet left where they stood
const turned = (yaw: number) => ({ yawOff: yaw, grabS: { ...grabInit(), fy: [yaw, yaw] } });
const act = (name: string, len: number, cuts?: number[][]): Run => ({
  name: 'act-' + name,
  // taken off, he wears none after (the Wardrobe says so as the scene starts)
  props: name === 'sweaterOff' ? { sweater: false } : {},
  calls: [['doAct', name, '']],
  frames: times(len, (x) => ({ t: 0.5 + x, clock: x })),
  cuts,
});

const ALL: Run[] = [
  // a full turn, his idle still
  {
    name: 'turn',
    ...steady(145, (i) => ({ t: 0.5, clock: 0.5, ...turned((i / 144) * 2 * Math.PI) })),
  },
  // the same with his arms straight out to his sides: the sleeves come out of his sides, their cuffs turn with them
  {
    name: 'turn-arms',
    calls: [
      [
        'doAct',
        '',
        '',
        [
          { t: 0.3, armL: 1.57, armR: 1.57 },
          { t: 4, armL: 1.57, armR: 1.57 },
        ],
      ],
    ],
    ...steady(145, (i) => ({ t: 1.5, clock: 1.5, ...turned((i / 144) * 2 * Math.PI) })),
  },
  // the same in Spider-Verse: the halftone and the colour plates on the wool
  {
    name: 'turn-comic',
    props: { comic: true },
    ...steady(73, (i) => ({ t: 0.5, clock: 0.5, ...turned((i / 72) * 2 * Math.PI) })),
  },
  // a slow look round, from below and above too
  {
    name: 'tilt',
    ...steady(73, (i) => ({
      t: 0.5,
      clock: 0.5,
      ...turned((i / 72) * 2 * Math.PI),
      pitchOff: 0.35 * Math.sin((i / 72) * 2 * Math.PI),
    })),
  },
  { name: 'idle', frames: times(6, (x) => ({ t: x, clock: x })) },
  ...Object.keys(ACT_LENGTHS)
    .filter((m) => m)
    .map((m) => act(m, ACT_LENGTHS[m as keyof typeof ACT_LENGTHS])),
  // the scenes' own cuts: the sweater drops on him and its sleeves flop down as it lands, the last tug pops it into
  // place; pulled off, it flies and drops folded into his hands
  ...Object.keys(KEY_MOVES).map((m) =>
    act(
      m,
      KEY_MOVES[m as keyof typeof KEY_MOVES].at(-1)!.t + 0.5,
      m === 'sweater'
        ? [
            [0.5, 0.8],
            [1.78, 1.94],
          ]
        : m === 'sweaterOff'
          ? [[1.28, 1.9]]
          : undefined,
    ),
  ),
  ...['back', 'belly', 'side', 'roll', 'head', 'dizzy', 'sit'].map((k) => ({
    name: 'fall-' + k,
    calls: [['fall', 1, 0, k]],
    frames: times(3, (x) => ({ t: 0.5 + x, clock: x })),
  })),
  ...MOVE_NAMES.map((m: string) => ({
    name: 'dance-' + m,
    props: { grooveW: 1, groove: { bpm: 110, t0: 10, b0: 0, energy: 0.8, seed: 1, move: { name: m } } },
    frames: times(3, (x) => ({ t: 10 + x, clock: 10 + x })),
  })),
  // the swap: its back lifts off the hatch and falls back (the scene's own cut: the batteries' leap)
  { name: 'swap', calls: [['play', 'swap']], frames: times(10, (x) => ({ sceneT: x })) },
];

function qmlBinary(): string {
  if (process.env.QML_BIN) return process.env.QML_BIN;
  for (const p of ['/usr/lib64/qt6/bin/qml', '/usr/lib/qt6/bin/qml', '/usr/bin/qml6', '/usr/bin/qml'])
    if (existsSync(p)) return p;
  throw new Error('Qt 6 `qml` not found; set QML_BIN');
}
// a run drawn with the sweater, or without it (plain) in a folder of its own
function draw(run: Run, plain: boolean): Promise<void> {
  const out = join(OUT, run.name + (plain ? '-plain' : ''));
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const props = plain ? { ...run.props, sweater: false } : { sweater: true, ...run.props };
  const spec = { out, name: 'f', props, calls: run.calls ?? [], frames: run.frames };
  return new Promise((res, rej) => {
    const p = spawn(qmlBinary(), [join(here, 'Sequence.qml'), '--', FACE, JSON.stringify(spec)], {
      env: { ...process.env, QT_QPA_PLATFORM: 'offscreen' },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('exit', (code) => (code === 0 ? res() : rej(new Error(run.name + ' failed: ' + err.slice(-500)))));
  });
}

// a run's frames without painting: each frame's sleeves (left, right) as sleeveFaults() finds them, null with none
type Faults = { cut: number; bare: number; hand: boolean; s0: number; end: number } | null;
function faults(run: Run): Promise<Faults[][]> {
  const spec = { props: { sweater: true, ...run.props }, calls: run.calls ?? [], frames: run.frames };
  return new Promise((res, rej) => {
    const p = spawn(qmlBinary(), [join(here, 'sweater-trace.qml'), '--', FACE, JSON.stringify(spec)], {
      env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', QT_FORCE_STDERR_LOGGING: '1' },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('exit', (code) =>
      code === 0
        ? res(
            err
              .split('\n')
              .filter((l) => l.includes('sleeves '))
              .map((l) => JSON.parse(l.slice(l.indexOf('sleeves ') + 8)) ?? [null, null]),
          )
        : rej(new Error(run.name + ' failed: ' + err.slice(-500))),
    );
  });
}
// a frame's sleeve faults, as words; own: only the sleeve's (not where the bare arm is cut on his front too: its
// stretches are body.mjs's)
export function wrong(f: Faults[], own = false): string[] {
  return f.flatMap((x, k) =>
    !x
      ? []
      : [
          ...(x.cut > CUT && !(own && x.bare > CUT)
            ? [
                `${k ? 'right' : 'left'} sleeve cut ${x.cut} wide inside his outline` +
                  (x.bare > CUT ? ' (the bare arm too: its stretches)' : ''),
              ]
            : []),
          ...(x.hand ? [(k ? 'right' : 'left') + ' hand hidden in its cuff, a mitten'] : []),
        ],
  );
}

// the sweater's own pixels: its reds and greens (BMO's teal, his screen and his buttons are none of them)
export function sweaterPixels(img: Image): number {
  let n = 0;
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const [r, g, b, a] = [d[i], d[i + 1], d[i + 2], d[i + 3]];
    if (a < 128) continue;
    if ((r > 120 && g < 80 && b < 50) || (g > 60 && g > 2 * r && b < 60 && r < 80)) n++;
  }
  return n;
}
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

// frame i to i + 1 jumps: much more than the steps around it
export function jumps(series: number[], floor: number, k: number): number[] {
  const steps = series.slice(1).map((v, i) => Math.abs(v - series[i]));
  return steps.flatMap((s, i) => {
    const around = steps.slice(Math.max(0, i - 6), i).concat(steps.slice(i + 1, i + 7));
    return s > Math.max(floor, k * median(around)) ? [i] : [];
  });
}

// frame i to i + 1 of a steady run, drawn again in FINE steps: true when the wool's count goes at once, that is when
// two levels fit the fine counts better than a slope does (the count itself wobbles by some tens of pixels from a
// frame to the next, with its dots and its edges, so one fine step alone tells nothing)
const FINE = 8;
const sse = (ys: number[]) => {
  const m = ys.reduce((a, y) => a + y, 0) / (ys.length || 1);
  return ys.reduce((a, y) => a + (y - m) ** 2, 0);
};
export function goesAtOnce(w: number[]): boolean {
  const n = w.length,
    mx = (n - 1) / 2,
    my = w.reduce((a, y) => a + y, 0) / n,
    slope = w.reduce((a, y, k) => a + (k - mx) * (y - my), 0) / w.reduce((a, _, k) => a + (k - mx) ** 2, 0),
    line = w.reduce((a, y, k) => a + (y - my - slope * (k - mx)) ** 2, 0);
  let step = Infinity;
  for (let c = 1; c < n; c++) step = Math.min(step, sse(w.slice(0, c)) + sse(w.slice(c)));
  return step < line;
}
async function atOnce(run: Run, i: number): Promise<boolean> {
  const at = run.at;
  if (!at) return true;
  const fine = {
    ...run,
    name: `${run.name}-fine-${i}`,
    frames: Array.from({ length: FINE + 1 }, (_, k) => at(i + k / FINE)),
  };
  await draw(fine, false);
  const dir = join(OUT, fine.name);
  const w = readdirSync(dir)
    .filter((f) => f.endsWith('.png'))
    .sort()
    .map((f) => sweaterPixels(decodePng(readFileSync(join(dir, f)))));
  return goesAtOnce(w);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const runs = ALL.filter((r) => !ONLY || ONLY.includes(r.name));
  const queue: [Run, boolean][] = runs.flatMap((r) => [
    [r, false],
    [r, true],
  ]);
  const traced = new Map<string, Faults[][]>();
  // two at once: the machine is shared
  await Promise.all(
    Array.from({ length: 2 }, async () => {
      for (let q = queue.shift(); q; q = queue.shift()) {
        await draw(...q);
        if (!q[1]) traced.set(q[0].name, await faults(q[0]));
      }
    }),
  );
  const load = (dir: string) =>
    readdirSync(dir)
      .filter((f) => f.endsWith('.png'))
      .sort()
      .map((f) => decodePng(readFileSync(join(dir, f))));
  const diffs = (imgs: Image[]) => imgs.slice(1).map((im, i) => diffShare(imgs[i], im));
  // the steps of the running total are the diffs themselves
  const spikes = (diff: number[]) => {
    let total = 0;
    return jumps([0, ...diff.map((d) => (total += d))], 0.004, 3.5);
  };
  const report: string[] = [];
  let bad = 0;
  for (const run of runs) {
    const dir = join(OUT, run.name);
    const files = readdirSync(dir)
      .filter((f) => f.endsWith('.png'))
      .sort();
    const imgs = load(dir);
    const wool = imgs.map(sweaterPixels);
    const diff = diffs(imgs);
    const flagged = new Set<number>();
    if (run.cuts || run.name.startsWith('act-sweater')) {
      // its scenes draw the sweater with or without it on: any jump, outside their cuts (a frame far more different
      // than the frames round it counts where the wool changes too: else it is his own move, as he ends the scene)
      const top = Math.max(...wool);
      for (const i of spikes(diff)) if (Math.abs(wool[i + 1] - wool[i]) > top * 0.01) flagged.add(i);
      for (const i of jumps(wool, top * 0.04, 5)) flagged.add(i);
    } else {
      // what the sweater adds to the change from one frame to the next, a spike of it where BMO alone changes
      // far less
      const plain = diffs(load(dir + '-plain'));
      const extra = diff.map((d, i) => d - plain[i]);
      extra.forEach((v, i) => {
        const around = extra.slice(Math.max(0, i - 6), i).concat(extra.slice(i + 1, i + 7));
        if (v > Math.max(0.012, 3 * median(around)) && diff[i] > 2.5 * plain[i]) flagged.add(i);
      });
      // a steady turn: any step in the sweater's pixels (a piece showing or going at once). A step spread over finer
      // steps is wool coming round his edge fast, not a piece popping (sweep-limbs.ts looks again the same way)
      if (STEADY.includes(run.name))
        for (const i of jumps(wool, median(wool) * 0.008, 4)) if (await atOnce(run, i)) flagged.add(i);
    }
    (traced.get(run.name) ?? []).forEach((f, i) => {
      const what = wrong(f);
      if (!what.length) return;
      bad++;
      report.push(
        `SLEEVE ${run.name} frame ${i} (${(i / FPS).toFixed(2)} s): ${what.join(', ')}  ${join(dir, files[i])}`,
      );
    });
    for (const i of [...flagged].sort((a, b) => a - b)) {
      const at = i / FPS;
      const cut = (run.cuts ?? []).some((c) => at >= c[0] && at <= c[1]);
      if (!cut) bad++;
      report.push(
        `${cut ? 'cut ' : 'JUMP'} ${run.name} frame ${i} → ${i + 1} (${at.toFixed(2)} s): wool ${wool[i]} → ${wool[i + 1]}, diff ${(diff[i] * 100).toFixed(2)} %  ${join(dir, files[i])}`,
      );
    }
  }
  writeFileSync(join(OUT, 'report.txt'), report.join('\n') + '\n');
  console.log(report.join('\n') || 'no jump');
  console.log(`${runs.length} runs, ${runs.reduce((a, r) => a + r.frames.length, 0)} frames in ${OUT}`);
  process.exit(bad ? 1 : 0);
}
// a step's change beyond twice the median of the three steps on each side (sweep-limbs.ts' rule): a jump, not a speed
function beyond(c: number[], i: number): number {
  if (i < 1 || i >= c.length) return 0;
  const near = [];
  for (let j = Math.max(1, i - 3); j <= Math.min(c.length - 1, i + 3); j++) if (j !== i) near.push(c[j]);
  near.sort((x, y) => x - y);
  return c[i] - 2 * (near[near.length >> 1] ?? 0);
}
// where a sleeve's stroke starts (its stripes are set from there) jumping by more than this, in body heights, at a
// step where all of him does not
export const S0_JUMP = 0.012;
type Traced = { t: number; box: number[][]; sleeves?: Faults[] };
// The sleeves' faults and jumps over a run of the limbs' sweep, a line for each kind and arm: how many steps, the
// worst and when
export function sleeveSteps(name: string, steps: Traced[]): string[] {
  const box = [0];
  for (let i = 1; i < steps.length; i++)
    box.push(
      Math.max(...steps[i].box.map((q, k) => Math.hypot(q[0] - steps[i - 1].box[k][0], q[1] - steps[i - 1].box[k][1]))),
    );
  const out: string[] = [];
  for (const k of [0, 1]) {
    const arm = k ? 'right' : 'left',
      found: Record<string, { n: number; worst: number; t: number }> = {},
      add = (kind: string, v: number, t: number) => {
        found[kind] ??= { n: 0, worst: 0, t };
        const f = found[kind];
        f.n++;
        if (v > f.worst) Object.assign(f, { worst: v, t });
      },
      at = (i: number) => steps[i].sleeves?.[k] ?? null,
      step = steps.map((_, i) => {
        const a = i ? at(i - 1) : null,
          b = at(i);
        return a && b ? Math.abs(b.s0 - a.s0) : 0;
      });
    steps.forEach((st, i) => {
      const f = at(i);
      if (!f) return;
      if (f.cut > CUT)
        add(f.bare > CUT ? "cut end on his front (the bare arm's too)" : 'cut end on his front', f.cut, st.t);
      if (f.hand) add('hand hidden in its cuff, a mitten', 1, st.t);
      // (within 8 steps of a jump of all of him, the sleeve only follows it)
      let body = false;
      for (let j = Math.max(1, i - 8); j <= Math.min(steps.length - 1, i + 8); j++) body ||= beyond(box, j) > S0_JUMP;
      const v = beyond(step, i);
      if (!body && v > S0_JUMP) add('its stroke start jumps', Math.round(v * 1e4) / 1e4, st.t);
    });
    for (const [kind, f] of Object.entries(found))
      out.push(`${name}, ${arm} sleeve: ${kind} at ${f.n} steps, worst ${f.worst} at ${f.t.toFixed(3)} s`);
  }
  return out;
}

// --limbs: every sweep of the limbs with the sweater on, sixteen at a time (two processes)
async function limbs() {
  const only = new RegExp(ARGS[0] ?? '.'),
    list = scenarios()
      .filter((sc) => only.test(sc.name))
      .map((sc) => ({ ...sc, props: { ...sc.props, sweater: true } })),
    report: string[] = [];
  for (let i = 0; i < list.length; i += 16)
    for (const [name, steps] of await trace(list.slice(i, i + 16)))
      report.push(...sleeveSteps(name, steps as unknown as Traced[]));
  console.log(report.join('\n') || 'no sleeve goes wrong');
  console.log(list.length + ' sweeps of the limbs with the sweater on');
  // where the bare arm is cut on his front too, its stretches (body.mjs) are wrong, not the sleeve
  process.exit(report.some((l) => !l.includes("the bare arm's too")) ? 1 : 0);
}

// --box: every sweep of the box with the sweater on (its back lifted in the swap, as Face.qml does)
function box() {
  let bad = 0,
    rows = 0;
  for (const sw of sweeps()) {
    const dressed = {
      ...sw,
      pose: (x: number) => {
        const o = sw.pose(x);
        if (o.sweater === undefined) o.sweater = sw.name === 'swap scene' ? { lift: sweaterLift(x) } : {};
        return o;
      },
    };
    for (const size of ['island', 'big'] as Size[])
      for (const comic of [false, true]) {
        const r = scan(dressed, { size, comic });
        rows++;
        if (!r.box.length) continue;
        bad++;
        console.log(
          `${sw.name} [${size}, ${comic ? 'spider-verse' : 'smooth'}]: ` +
            r.box
              .slice(0, 6)
              .map((j) => j.what + ' ' + j.by.toFixed(2) + ' px at ' + j.at.toFixed(4))
              .join('; '),
        );
      }
  }
  console.log(bad + ' of ' + rows + ' sweeps of the box with the sweater on have a jump in the box');
  process.exit(bad ? 1 : 0);
}

// run, unless a test imports its checks
if (process.argv[1] === import.meta.filename) {
  if (process.argv.includes('--limbs')) await limbs();
  else if (process.argv.includes('--box')) box();
  else await main();
}

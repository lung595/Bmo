// The moves' sweep: runs the face's own state machine (SweepMoves.qml, no painting) through every move, fall,
// skate trick, dance, seat and scene, and the transitions between them that happen in practice, at 60 frames a
// second, in Smooth and in Spider-Verse; then measures where each frame puts him on the sheet (the box's corners,
// the wrists and hands, the feet, the board) and reports the frames where a point jumps: a pose input that
// snapped. test/qml/moves-continuity.test.ts runs it as a test.
//   node test/render/sweep-moves.ts [--only <regex>] [--face <Face.qml>] [--json <report.json>]
//   node test/render/sweep-moves.ts --render <scenario> --out <dir> [--from <s>] [--to <s>] [--face <Face.qml>]
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ARM_Y, D, H, LEG, W } from '../../qml/face/dimensions.mjs';
import { legK } from '../../qml/face/motion.mjs';
import { ACT_LENGTHS, KEY_MOVES } from '../../qml/face/moves.mjs';
import { bodyXf, frame, view } from '../../qml/face/projection.mjs';

const here = import.meta.dirname;
export const FACE = join(here, '../../qml/face/Face.qml');
export const QML = [process.env.QML_BIN, '/usr/lib64/qt6/bin/qml', '/usr/lib/qt6/bin/qml', '/usr/bin/qml6'].find(
  (p) => p && existsSync(p),
);

type Event = { at: number; call?: unknown[]; set?: Record<string, unknown>; drag?: boolean };
type Ramp = { prop: string; from: number; to: number; a: number; b: number };
export type Scenario = {
  name: string;
  draw?: { from: number; to: number; out: string };
  props?: Record<string, unknown>;
  events?: Event[];
  ramps?: Ramp[];
  tail?: number;
  len?: number;
};
export type Frame = { c: number; o: any };

const KEYS: Record<string, { t: number }[]> = KEY_MOVES;
const LENGTHS: Record<string, number> = ACT_LENGTHS;
const lenOf = (m: string) => (KEYS[m] ? KEYS[m].at(-1)!.t + 0.5 : (LENGTHS[m] ?? 1.5));
const act = (at: number, m: string, times = 1): Event => ({ at, call: ['doAct', m, '', null, null, times] });
const skate = (at: number, words: string): Event => ({ at, call: ['doAct', 'skate', '', null, { words }] });
const fall = (at: number, kind: string, dx = 1, dy = 0): Event => ({ at, call: ['fall', dx, dy, kind] });
// any of the two: a named move, or "skate" (an ollie that lands)
const start = (at: number, m: string) => (m === 'skate' ? skate(at, 'ollie:clean') : act(at, m));
const groove = (t0: number, more = {}) => ({ bpm: 110, t0, b0: 0, energy: 0.5, seed: 1, ...more });

const MOVES = [...Object.keys(LENGTHS).filter((m) => m), ...Object.keys(KEYS)];
const FALLS = ['back', 'belly', 'side', 'roll', 'head', 'dizzy', 'sit'];
const TRICKS = [
  'ollie',
  'kickflip',
  'heelflip',
  'shove_it',
  'tre_flip',
  'frontside_180',
  'backside_180',
  'manual',
  'pivot',
];
// a move and a moment in its middle
const MID: [string, number][] = [
  ['backflip', 0.75],
  ['frontflip', 1.05],
  ['cartwheel', 0.8],
  ['spin', 0.8],
  ['celebrate', 0.7],
  ['fart', 1.5],
  ['look_around', 1.0],
  ['bow', 1.0],
  ['dance', 1.0],
  ['wave', 0.8],
  ['hey', 1.0],
  ['jump', 0.45],
];

// Every scenario, in one look: the idle from t = 5 (no wave for 5 s), the first thing 1 s in
function oneLook(): Scenario[] {
  const S: Scenario[] = [];
  const add = (name: string, events: Event[], more: Partial<Scenario> = {}) =>
    S.push({ name, events, ...more, props: { t: 5, ...more.props } });
  add('idle', [], { len: 17, props: { t: 0 } });
  for (const m of MOVES) add('move-' + m, [act(1, m)]);
  // started while the idle waves (its arm up)
  for (const m of ['backflip', 'wave', 'look_around', 'hey', 'spin', 'bow', 'skate'])
    add('wave-then-' + m, [start(1, m)], { props: { t: 9.6 } });
  for (const [m, n] of [
    ['backflip', 3],
    ['spin', 3],
    ['cartwheel', 2],
    ['jump', 2],
    ['bow', 2],
  ] as [string, number][])
    add('move-' + m + '-x' + n, [act(1, m, n)]);
  add('move-keys', [
    { at: 1, call: ['doAct', '', '', [{ t: 0.4, turn: 1.2, lean: 0.4, lift: 0.2, armL: 2.6, mood: 'wink' }]] },
  ]);
  add('move-mood', [{ at: 1, call: ['doAct', '', 'surprised'] }]);
  for (const k of FALLS) add('fall-' + k, [fall(1, k)]);
  for (const k of ['side', 'roll']) add('fall-' + k + '-left', [fall(1, k, -1)]);
  for (const [m, at] of MID)
    for (const k of ['back', 'side', 'head', 'sit']) add(m + '-fall-' + k, [act(1, m), fall(1 + at, k)]);
  for (const t of TRICKS) {
    add('skate-' + t, [skate(1, t + ':clean')]);
    // one of the ways it fails, drawn by skate.mjs (the test goes through each one with its own dice)
    add('skate-' + t + '-bail', [skate(1, t + ':bail')]);
  }
  add('skate-combo-a', [skate(1, 'kickflip,frontside_180,manual:clean')]);
  add('skate-combo-b', [skate(1, 'backside_180,pivot,tre_flip:clean')]);
  // a hard pull while he rides: as the board comes, in the air, on the wheels
  add('skate-pull-in', [skate(1, 'kickflip:clean'), fall(1.6, 'side')]);
  add('skate-pull-air', [skate(1, 'kickflip:clean'), fall(2.95, 'back')]);
  add('skate-pull-manual', [skate(1, 'manual:clean'), fall(3.4, 'sit', -1)]);
  // a move cut by another
  for (const [m, at] of MID)
    for (const y of ['backflip', 'spin', 'wave', 'bow', 'look_around', 'hey', 'skate'])
      add(m + '-cut-' + y, [act(1, m), start(1 + at, y)]);
  for (const y of ['backflip', 'wave', 'skate']) add('skate-cut-' + y, [skate(1, 'kickflip:clean'), start(2.95, y)]);
  // two in a row: the second as the first ends, and a little before
  for (const m of ['backflip', 'spin', 'wave', 'bow', 'look_around', 'hey', 'dance', 'cartwheel'])
    for (const y of ['backflip', 'wave', 'spin', 'bow']) {
      add(m + '-then-' + y, [act(1, m), act(1 + lenOf(m), y)]);
      add(m + '-tail-' + y, [act(1, m), act(1 + lenOf(m) - 0.3, y)]);
    }
  // the dance on the spot while he works, the music's dance, the seat in front of a video
  const on = (at: number, set: Record<string, unknown>): Event => ({ at, set });
  add('busy', [on(1, { dancing: true }), on(4, { dancing: false })]);
  add('busy-new', [on(1, { dancing: true }), on(6, { dancing: false })], { props: { thinkDance: 'new' } });
  add('groove', [on(1, { groove: groove(6) }), on(9, { groove: null })]);
  for (const [seed, energy] of [
    [1, 0.5],
    [7, 0.2],
    [12345, 0.9],
    [99, 0.75],
    [3, 0.5],
    [4, 0.5],
  ])
    add('groove-long-' + seed, [on(1, { groove: groove(6, { seed, energy }) })], { len: 36 });
  add('groove-fast', [on(1, { groove: groove(6, { bpm: 172, energy: 0.9 }) })], { len: 20 });
  add('groove-new-song', [on(1, { groove: groove(6) }), on(5, { groove: groove(10, { seed: 31, bpm: 128 }) })], {
    len: 9,
  });
  add('groove-seek', [on(1, { groove: groove(6) }), on(5, { groove: groove(6, { b0: 37.3 }) })], { len: 9 });
  add('groove-talk', [on(1, { groove: groove(6) }), on(4, { talking: true }), on(7, { talking: false })], { len: 10 });
  const tvOn = on(1, { tv: true, artPlaying: true });
  add('tv', [tvOn, on(4, { artPlaying: false }), on(6, { artPlaying: true }), on(9, { tv: false })]);
  add(
    'tv-groove',
    [on(1, { groove: groove(6) }), on(4, { tv: true, artPlaying: true }), on(7, { artPlaying: false })],
    {
      len: 10,
    },
  );
  for (const m of ['backflip', 'spin', 'wave', 'hey', 'look_around', 'skate']) {
    add('tv-' + m, [tvOn, start(4, m)]);
    add('groove-' + m, [on(1, { groove: groove(6) }), start(4.3, m)], { tail: 2 });
    add('busy-' + m, [on(1, { dancing: true }), start(3.3, m), on(8, { dancing: false })]);
  }
  add('tv-backflip-cut-wave', [tvOn, act(4, 'backflip'), act(4.15, 'wave')]);
  add('tv-opened-backflip', [act(1, 'backflip')], { props: { tv: true, artPlaying: true } });
  for (const k of FALLS) {
    add('groove-fall-' + k, [on(1, { groove: groove(6) }), fall(4.3, k)], { tail: 2 });
    add('groove-fall-' + k + '-late', [on(1, { groove: groove(6) }), fall(5.13, k, -1)], { tail: 2 });
  }
  for (const k of ['back', 'sit']) {
    add('busy-fall-' + k, [on(1, { dancing: true }), fall(3.3, k)]);
    add('tv-fall-' + k, [tvOn, fall(4, k)]);
  }
  // the battery swap, from the idle, a move, the dance and the seat
  add('swap', [{ at: 1, call: ['play', 'swap'] }]);
  add('backflip-swap', [act(1, 'backflip'), { at: 1.75, call: ['play', 'swap'] }]);
  add('groove-swap', [on(1, { groove: groove(6) }), { at: 4.3, call: ['play', 'swap'] }], { tail: 2 });
  add('tv-swap', [tvOn, { at: 4, call: ['play', 'swap'] }], { tail: 2 });
  // a drag and a click: at rest, in a move, in the dance
  const drag = (at: number): { events: Event[]; ramps: Ramp[] } => ({
    events: [
      { at, drag: true },
      { at: at + 0.7, drag: false },
    ],
    ramps: [
      { prop: 'yawOff', from: at, to: at + 0.5, a: 0, b: 1.4 },
      { prop: 'pitchOff', from: at, to: at + 0.5, a: 0, b: 0.15 },
    ],
  });
  add('drag', drag(1).events, { ramps: drag(1).ramps });
  add('backflip-drag', [act(1, 'backflip'), ...drag(1.3).events], { ramps: drag(1.3).ramps });
  add('groove-drag', [on(1, { groove: groove(6) }), ...drag(4.3).events], { ramps: drag(4.3).ramps, len: 7 });
  add('backflip-click', [act(1, 'backflip'), { at: 1.5, call: ['poke', 'green'] }]);
  add('click', [{ at: 1, call: ['poke', 'body'] }], { len: 3 });
  return S;
}

// Smooth (sm-) and Spider-Verse (sv-: freeze frames, the idle's clock held under them)
export function scenarios(): Scenario[] {
  const one = oneLook();
  return [
    ...one.map((s) => ({ ...s, name: 'sm-' + s.name })),
    ...one.map((s) => ({ ...s, name: 'sv-' + s.name, props: { ...s.props, comic: true, poseRate: 12 } })),
  ];
}

function qml(file: string, args: string[], env: Record<string, string> = {}): Promise<void> {
  return new Promise((done, fail) => {
    const p = spawn(QML!, [join(here, file), '--', ...args], {
      env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', QML_XHR_ALLOW_FILE_READ: '1', ...env },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let err = '';
    p.stderr.on('data', (d) => {
      err += d;
    });
    p.on('close', (code) => {
      if (/Error|Warning/.test(err)) console.error(err);
      if (code === 0) done();
      else fail(new Error(file + ' failed (' + code + ')\n' + err));
    });
  });
}

// Runs the scenarios through the face at faceFile, two processes at once (the machine is shared); the frames of each
// by name
export async function sweep(list: Scenario[], faceFile = FACE, jobs = 2): Promise<Map<string, Frame[]>> {
  const dir = mkdtempSync(join(tmpdir(), 'bmo-sweep-'));
  try {
    const chunks: Scenario[][] = Array.from({ length: Math.min(jobs, list.length) }, () => []);
    list.forEach((s, i) => {
      chunks[i % chunks.length].push(s);
    });
    await Promise.all(
      chunks.map((chunk, i) => {
        const spec = join(dir, 'spec-' + i + '.json');
        writeFileSync(spec, JSON.stringify(chunk));
        return qml(
          'SweepMoves.qml',
          [pathToFileURL(faceFile).href, pathToFileURL(spec).href, pathToFileURL(dir).href],
          {
            QML_XHR_ALLOW_FILE_WRITE: '1',
          },
        );
      }),
    );
    return new Map(list.map((s) => [s.name, JSON.parse(readFileSync(join(dir, s.name + '.json'), 'utf8'))]));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

type Pt = [number, number];
const norm = (v: number[]) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};
const along = (p: number[], d: number[], k: number) => p.map((x, i) => x + d[i] * k);

// Where a pose puts him on the 320 x 360 sheet: the box's corners, each wrist and hand tip, each ankle and toe,
// the board's middle and nose (the arms and the feet as body.mjs reads them, whatever form the pose gives them in)
export function points(o: any): Record<string, Pt> {
  const xf = bodyXf(o);
  const B = LEG + (o.bob || 0);
  const world: Record<string, number[]> = {};
  for (const sx of [-1, 1]) {
    const side = sx > 0 ? 'R' : 'L';
    for (const [y, yn] of [
      [B, 'lo'],
      [B + H, 'hi'],
    ] as [number, string][])
      for (const z of [-1, 1]) world['box' + side + yn + (z > 0 ? 'F' : 'B')] = xf.pt([(sx * W) / 2, y, (z * D) / 2]);
    const q = (sx > 0 ? o.armR : o.armL) || {};
    if (q.w) {
      world['wrist' + side] = q.w;
      world['hand' + side] = along(q.w, norm(q.hd), 0.1);
    } else if (q.wr) {
      world['wrist' + side] = xf.pt(q.wr);
      world['hand' + side] = xf.pt(along(q.wr, norm(q.hd), 0.1));
    } else {
      const a = q.a ?? 0.45;
      const b2 = a + (q.bend || 0);
      const reach = 0.27 + 0.14 * Math.max(0, Math.sin(a / 2) - Math.sin(0.225));
      const T = [
        (sx * W) / 2 + sx * Math.sin(a) * reach,
        B + ARM_Y - Math.cos(a) * reach,
        0.1 - 0.16 * Math.max(0, -Math.cos(a)),
      ];
      world['wrist' + side] = xf.pt(T);
      world['hand' + side] = xf.pt(along(T, [sx * Math.sin(b2), -Math.cos(b2), 0], 0.1));
    }
    const kl = legK(o, sx);
    const f = (sx > 0 ? o.footR : o.footL) || {
      p: xf.pt([(sx * W) / 4, kl * B, kl * (D / 2 + LEG * 1.2)]),
      f: xf.dir(norm([0, kl, 1 - kl])),
    };
    world['foot' + side] = f.p;
    world['toe' + side] = along(f.p, f.f, 0.1);
  }
  if (o.board) {
    world.board = o.board.p;
    world.nose = along(o.board.p, [Math.cos(o.board.yaw), 0, -Math.sin(o.board.yaw)], 0.3);
  }
  const c: any = { cam: o.cam, camTilt: o.camTilt };
  frame(c, 320, 360, 320, 360);
  const v = view(c);
  return Object.fromEntries(Object.entries(world).map(([k, p]) => [k, v.p(p) as Pt]));
}

export type Spike = { i: number; c: number; key: string; px: number; around: number; why: string };

const median = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0);
// the pose's numbers that changed the most at a frame, as words for the report
const NUMBERS = ['turn', 'flip', 'roll', 'lean', 'sq', 'bob', 'legs', 'legsL', 'legsR', 'shadow', 'camTilt'];
function why(a: any, b: any): string {
  const out: [string, number][] = [];
  for (const k of NUMBERS) out.push([k, (b[k] ?? (k === 'sq' ? 1 : 0)) - (a[k] ?? (k === 'sq' ? 1 : 0))]);
  for (const i of [0, 1, 2]) out.push(['pos' + 'xyz'[i], (b.pos?.[i] ?? 0) - (a.pos?.[i] ?? 0)]);
  for (const s of ['armL', 'armR']) {
    const form = (q: any) => (q?.w ? 'w' : q?.wr ? 'wr' : 'a');
    if (form(a[s]) !== form(b[s])) out.push([s + ':' + form(a[s]) + '>' + form(b[s]), 9]);
    for (const k of ['a', 'bend', 'tilt']) out.push([s + '.' + k, (b[s]?.[k] ?? 0) - (a[s]?.[k] ?? 0)]);
  }
  for (const s of ['footL', 'footR', 'board']) if (!a[s] !== !b[s]) out.push([s + (b[s] ? ' on' : ' off'), 9]);
  return out
    .filter(([, d]) => Math.abs(d) > 0.02)
    .sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))
    .slice(0, 4)
    .map(([k, d]) => (d === 9 ? k : k + ' ' + (d > 0 ? '+' : '') + d.toFixed(2)))
    .join(', ');
}

// The frames where a point jumps: it moves over floor pixels, and more than ratio times what it moves in the
// frames around: the largest of the medians of the 3 before and of the 3 after, and of the slower of its two
// neighbours (so a pop there and back counts, a burst of speed after a box rocks over its corner does not)
export function spikes(frames: Frame[], floor = 2.5, ratio = 3): Spike[] {
  const P = frames.map((f) => points(f.o));
  const out: Spike[] = [];
  const keys = new Set(P.flatMap((p) => Object.keys(p)));
  for (const key of keys) {
    const d = P.map((p, i) => (i && p[key] && P[i - 1][key] ? dist(p[key], P[i - 1][key]) : 0));
    for (let i = 1; i < P.length; i++) {
      const around = Math.max(
        median(d.slice(Math.max(1, i - 3), i)),
        median(d.slice(i + 1, i + 4)),
        Math.min(d[i - 1], d[i + 1] ?? 0),
      );
      if (d[i] > floor + ratio * around)
        out.push({ i, c: frames[i].c, key, px: d[i], around, why: why(frames[i - 1].o, frames[i].o) });
    }
  }
  return out.sort((a, b) => b.px - a.px);
}
function dist(a: Pt, b: Pt): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

// The worst jump of each scenario, the worst first
export function report(all: Map<string, Frame[]>): { name: string; frames: number; worst: Spike | null; n: number }[] {
  return [...all]
    .map(([name, frames]) => {
      const s = spikes(frames);
      return { name, frames: frames.length, worst: s[0] ?? null, n: new Set(s.map((x) => x.i)).size };
    })
    .sort((a, b) => (b.worst?.px ?? 0) - (a.worst?.px ?? 0));
}

// Draws a scenario's frames from second a to b into dir (PNGs), to look at them
async function render(sc: Scenario, dir: string, faceFile: string, a: number, b: number) {
  mkdirSync(dir, { recursive: true });
  const tmp = mkdtempSync(join(tmpdir(), 'bmo-sweep-'));
  try {
    const spec = join(tmp, 'spec.json');
    writeFileSync(spec, JSON.stringify([{ ...sc, draw: { from: a, to: b, out: dir } }]));
    await qml('SweepMoves.qml', [pathToFileURL(faceFile).href, pathToFileURL(spec).href, pathToFileURL(tmp).href]);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] === import.meta.filename) {
  const arg = (name: string) => {
    const i = process.argv.indexOf('--' + name);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const faceFile = arg('face') ?? FACE;
  const only = new RegExp(arg('only') ?? '.');
  if (arg('render')) {
    const sc = scenarios().find((s) => s.name === arg('render'));
    if (!sc) throw new Error('no scenario ' + arg('render'));
    await render(sc, arg('out') ?? join(here, 'out', 'sweep'), faceFile, +(arg('from') ?? 0), +(arg('to') ?? 3));
  } else {
    const list = scenarios().filter((s) => only.test(s.name));
    const all = await sweep(list, faceFile);
    const rows = report(all);
    for (const r of rows.filter((x) => x.worst))
      console.log(
        r.name.padEnd(34) +
          (r.worst!.px.toFixed(1) + ' px').padStart(9) +
          ' (' +
          r.worst!.around.toFixed(1) +
          ' around) ' +
          r.worst!.key.padEnd(9) +
          ' at ' +
          r.worst!.c.toFixed(2) +
          ' s, ' +
          r.n +
          ' frame(s): ' +
          r.worst!.why,
      );
    const bad = rows.filter((x) => x.worst).length;
    console.log(
      rows.length +
        ' scenarios, ' +
        [...all.values()].reduce((n, f) => n + f.length, 0) +
        ' frames, ' +
        bad +
        ' with a jump',
    );
    if (arg('json'))
      writeFileSync(arg('json')!, JSON.stringify(rows.map((r) => ({ ...r, spikes: spikes(all.get(r.name)!) }))));
  }
}

// The box's continuity, measured without a screen: BMO's poses over a sweep (a full turn, a flip, every move,
// fall, dance, skate run and the swap scene) are drawn on a canvas that only records what it is asked to draw,
// and what the box shows is turned into numbers: its outline, each face's width, the screen's corners, how far
// the buttons and the hatch stand out of the outline, the shadow, the ink's widths. A value that jumps between
// two poses as close as wanted is a pop on screen: jumps() finds each one by halving the step until it is a
// point. test/qml/box-continuity.test.ts runs the sweeps; node test/render/sweep-box.ts prints them
// (--json for the numbers alone).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DIZZY_KEYS, dizzyEnd, FALL_KINDS, fallKeys, formulaMove, gag } from '../../qml/face/acts.mjs';
import { draw, setTouch } from '../../qml/face/body.mjs';
import { finish as danceFinish, pose as dancePose, MOVE_NAMES } from '../../qml/face/dance.mjs';
import { D, H, LEG, W } from '../../qml/face/dimensions.mjs';
import { shade } from '../../qml/face/geometry.mjs';
import { C } from '../../qml/face/ink.mjs';
import { ACT_LENGTHS, KEY_MOVES, repeatKeys } from '../../qml/face/moves.mjs';
import { dance as busyDance, idleAt, MOODS, sit } from '../../qml/face/poses.mjs';
import { bodyXf, frame, view } from '../../qml/face/projection.mjs';
import { idle, keyPose, tracksOf, weight } from '../../qml/face/realism.mjs';
import {
  feetFrom,
  NAMES as SKATE,
  finish as skateFinish,
  plan as skatePlan,
  pose as skatePose,
} from '../../qml/face/skate.mjs';
import { SWAP_LENGTH, sceneAt } from '../../qml/face/swap.mjs';

// the dust and the stars shade their colour with Qt's own helpers, which a plain Node run lacks
(globalThis as any).Qt ??= { darker: (c: string) => c, lighter: (c: string) => c };

type Pt = number[];
type Shape = { op: string; path: Pt[][]; style: string; lw: number; alpha: number };

// A canvas that draws nothing and keeps every fill, stroke and clip with its path
export function recorder() {
  const shapes: Shape[] = [];
  let path: Pt[][] = [],
    cur: Pt[] | null = null;
  const st: any = { fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, tx: 0, ty: 0 },
    stack: any[] = [];
  const keep = (op: string, style: string) => shapes.push({ op, path, style, lw: st.lineWidth, alpha: st.globalAlpha });
  const ctx: any = {
    shapes,
    save: () => stack.push({ ...st }),
    restore: () => Object.assign(st, stack.pop()),
    beginPath() {
      path = [];
      cur = null;
    },
    moveTo(x: number, y: number) {
      cur = [[x + st.tx, y + st.ty]];
      path.push(cur);
    },
    lineTo(x: number, y: number) {
      if (!cur) ctx.moveTo(x, y);
      else cur.push([x + st.tx, y + st.ty]);
    },
    bezierCurveTo(_a: number, _b: number, _c: number, _d: number, x: number, y: number) {
      ctx.lineTo(x, y);
    },
    quadraticCurveTo(_a: number, _b: number, x: number, y: number) {
      ctx.lineTo(x, y);
    },
    fill: () => keep('fill', st.fillStyle),
    stroke: () => keep('stroke', st.strokeStyle),
    clip: () => keep('clip', ''),
    translate(x: number, y: number) {
      st.tx += x;
      st.ty += y;
    },
    measureText: () => ({ width: 0 }),
  };
  for (const k of ['closePath', 'ellipse', 'rect', 'arc', 'setTransform', 'transform', 'rotate', 'scale'])
    ctx[k] = () => {};
  for (const k of ['fillText', 'drawImage', 'fillRect', 'strokeRect']) ctx[k] = () => {};
  for (const k of ['fillStyle', 'strokeStyle', 'lineWidth', 'globalAlpha', 'lineCap', 'lineJoin', 'font'])
    Object.defineProperty(ctx, k, { get: () => st[k], set: (v) => (st[k] = v) });
  for (const k of ['textAlign', 'textBaseline', 'globalCompositeOperation'])
    Object.defineProperty(ctx, k, { get: () => st[k], set: (v) => (st[k] = v) });
  return ctx;
}

export const SIZES = { island: [320, 360], big: [960, 1080] } as const;
export type Size = keyof typeof SIZES;
export type Look = { size: Size; comic?: boolean; boil?: number; seed?: number };

const DIRS = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);
const support = (pts: Pt[]) => DIRS.map((d) => Math.max(...pts.map((p) => p[0] * d[0] + p[1] * d[1])));
// how deep p lies inside the convex outline q (0 outside it)
function inside(p: Pt, q: Pt[]) {
  let lo = Infinity,
    sign = 0;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    const ex = q[i][0] - q[j][0],
      ey = q[i][1] - q[j][1],
      l = Math.hypot(ex, ey);
    if (l < 1e-9) continue;
    const d = (ex * (p[1] - q[j][1]) - ey * (p[0] - q[j][0])) / l;
    if (!sign) sign = Math.sign(area2(q)) || 1;
    lo = Math.min(lo, d * sign);
  }
  return Math.max(0, lo === Infinity ? 0 : lo);
}
function area2(p: Pt[]) {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1];
  return a;
}
const FACES = [
  ['front', [0, 0, 1], C.front],
  ['back', [0, 0, -1], C.back],
  ['right', [1, 0, 0], C.side],
  ['left', [-1, 0, 0], C.side],
  ['top', [0, 1, 0], C.top],
  ['bottom', [0, -1, 0], C.side],
] as const;
const KEYS = [C.blue, C.dpad, C.tri, C.green, C.red].flatMap((c) => [c, shade(c, 0.6), shade(c, 0.8)]);
const DOOR = [C.back, shade(C.back, 0.72)];

// The pose o drawn at a size, and what the box shows of it
export function shot(o: any, look: Look) {
  const [w, h] = SIZES[look.size];
  o = { ...o, comic: !!look.comic, boil: look.boil || 0, seed: look.seed || 0 };
  frame(o, w, h, 320, 360);
  const ctx = recorder(),
    touch: any = { body: [], buttons: [] };
  setTouch(touch);
  draw(ctx, o);
  const shapes: Shape[] = ctx.shapes,
    ink = Math.max(1.6, o.s * 0.006),
    v = view({ ...o, boil: 0 }),
    xf = bodyXf(o);
  const is = (s: Shape, n: number, styles: readonly string[]) =>
    s.op === 'fill' && s.path.length === 1 && s.path[0].length === n && styles.includes(s.style);
  // the faces, in the order they were painted: a face is a fill of its colour about its own middle
  const faces: Record<string, Pt[]> = {},
    B = LEG + (o.bob || 0),
    mid = (p: Pt[]) => [0, 1].map((c) => p.reduce((a, q) => a + q[c], 0) / p.length);
  for (const s of shapes)
    for (const f of FACES) {
      if (faces[f[0]] || !is(s, 24, [f[2]])) continue;
      const c = v.p(xf.pt([(f[1][0] * W) / 2, B + ((1 + f[1][1]) * H) / 2, (f[1][2] * D) / 2])),
        m = mid(s.path[0]);
      // (the boil moves each point by up to its own size)
      if (Math.hypot(c[0] - m[0], c[1] - m[1]) < 0.01 + 2 * o.boil) faces[f[0]] = s.path[0];
    }
  const body: Pt[] = touch.body,
    out = (pts: Pt[]) => (pts.length ? support(pts).map((x, k) => Math.max(0, x - sil[k])) : DIRS.map(() => 0)),
    sil = support(body);
  const keys = shapes.filter((s) => s.op === 'fill' && KEYS.includes(s.style)).flatMap((s) => s.path.flat());
  // the hatch: the door's panel, painted after the back and never the back itself
  const door = shapes
    .filter((s) => is(s, 24, DOOR) && s.path[0] !== faces.back && s.alpha === 1)
    .flatMap((s) => s.path[0]);
  // the shadow is the first thing painted: a fill, or in Spider-Verse the outline its dots are cut to
  const s0 = shapes[0],
    sh = o.shadow && s0 && (s0.op === 'clip' || (s0.op === 'fill' && s0.style === '#000000')) ? s0 : null;
  // a face painted over another: how deep a corner of one lies inside the other
  let over = 0;
  for (const a in faces)
    for (const b in faces) if (a !== b) for (const p of faces[a]) over = Math.max(over, inside(p, faces[b]));
  return {
    o,
    ink,
    shapes,
    body,
    faces,
    order: Object.keys(faces).join(' '),
    over,
    buttons: touch.buttons.length as number,
    // the box's eight corners, with no rounding: where the pose itself puts him
    corners: [-1, 1].flatMap((x) =>
      [0, 1].flatMap((y) => [-1, 1].map((z) => v.p(xf.pt([(x * W) / 2, B + y * H, (z * D) / 2])))),
    ),
    screen: touch.screenQuad as Pt[] | null,
    keysOut: out(keys),
    doorOut: out(door),
    shadow: sh ? sh.path[0] : null,
    shadowAlpha: sh ? sh.alpha : 0,
    widths: [...new Set(shapes.filter((s) => s.op === 'stroke').map((s) => +(s.lw / ink).toFixed(3)))].sort(),
  };
}

// What must never jump, as named numbers in pixels: the outline (how far it reaches, 8 ways), each face's
// width (its area over its half outline: 0 hidden), the screen's corners, the buttons and the hatch outside the
// outline, the shadow. NaN: not there (a thing that comes and goes is judged by its face's width)
export function values(o: any, look: Look): Record<string, number> {
  const m = shot(o, look),
    r: Record<string, number> = {},
    put = (name: string, list: number[]) => {
      for (const [k, x] of list.entries()) r[name + ' ' + k] = x;
    },
    none = DIRS.map(() => NaN);
  put('outline', support(m.body));
  for (const f of FACES) {
    const p = m.faces[f[0]];
    let len = 0;
    if (p)
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) len += Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]);
    r['face ' + f[0]] = p && len ? Math.abs(area2(p)) / len : 0;
  }
  put('screen', m.screen ? m.screen.flat() : none.slice(0, 6));
  put('buttons out', m.keysOut);
  put('hatch out', m.doorOut);
  put('shadow', m.shadow ? support(m.shadow) : none);
  r['faces over'] = m.over;
  r.ink = m.ink;
  put('pose', m.corners.flat());
  // the hatch's own swing, as the way its tip goes
  r['pose hatch'] = (m.o.hatch || 0) * 0.32 * m.o.s;
  return r;
}

export type Jump = { at: number; what: string; by: number; pose: boolean };
type Values = Record<string, number>;
// The jumps of f between a and b, n steps first. Over a stretch with a jump in it, the middle is off the straight
// line between the ends by the jump itself, however short the stretch; a motion, however fast, comes four times
// closer to the line each time the stretch is halved. So a step that bends is halved until it is straight (within
// tol) twice in a row (once could be the jump hidden by the motion's own bend), or eps long: what still moves by
// more than tol there is a jump. pose: the pose itself jumps there (a value named "pose …"): the move's jump, not the
// drawing's
export function jumps(f: (x: number) => Values, a: number, b: number, n: number, tol: number) {
  const eps = (b - a) * 1e-9,
    found: Jump[] = [];
  const bent = (p0: Values, pm: Values, p1: Values) => {
    for (const k in p0) if (Math.abs(p0[k] + p1[k] - 2 * pm[k]) > tol / 2) return true;
    return false;
  };
  const cut = (x0: number, p0: Values, x1: number, p1: Values, straight: boolean) => {
    if (x1 - x0 <= eps) {
      let what = '',
        by = 0,
        pose = false;
      for (const k in p0) {
        const d = Math.abs(p1[k] - p0[k]);
        if (d > tol && k.startsWith('pose')) pose = true;
        if (d > by) {
          by = d;
          what = k;
        }
      }
      if (by > tol) found.push({ at: x0, what, by, pose });
      return;
    }
    const xm = (x0 + x1) / 2,
      pm = f(xm),
      off = bent(p0, pm, p1);
    if (!off && straight) return;
    cut(x0, p0, xm, pm, !off);
    cut(xm, pm, x1, p1, !off);
  };
  const xs = Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n),
    ps = xs.map(f);
  for (let i = 1; i <= n; i++) {
    // a jump in a step bends it with the step before and with the one after, one way then the other: the
    // motion's own bend cannot hide both, so a step straight with both neighbours holds none
    const look = (i > 1 && bent(ps[i - 2], ps[i - 1], ps[i])) || (i < n && bent(ps[i - 1], ps[i], ps[i + 1]));
    if (look) cut(xs[i - 1], ps[i - 1], xs[i], ps[i], false);
  }
  return found;
}

// The face's pose (Face.qml's poseAt, without the voice, the picture and the comic holds): st.t the idle's
// clock, st.x the seconds into the act
const REST = 0.9;
export function actOf(move: string, times = 1, keys?: any[]): any {
  const own = tracksOf(keys),
    name = own ? 'keys' : move,
    named = (KEY_MOVES as any)[name];
  const K = own || (named && times > 1 ? tracksOf(repeatKeys(named, times), true) : tracksOf(named));
  const one = K ? K.len : ((ACT_LENGTHS as any)[name] ?? 1.5),
    main = K ? K.len : one * times,
    tail = times >= 3 ? tracksOf(DIZZY_KEYS) : null;
  return { act: name, keys: K, one, main, tail, len: main + (tail ? tail.len : 0) };
}
export function fallOf(kind: string, side: number, t = 0.5, from?: any): any {
  const cur = facePose({ t, x: 0, ...(from || {}) });
  const first = { t: 0.02, flip: cur.flip || 0, roll: cur.roll || 0, lean: cur.lean || 0, sq: cur.sq || 1 };
  return { ...actOf('', 1, [first as any].concat(fallKeys(kind, side))), act: 'fall', fallKind: kind };
}
export function facePose(st: any) {
  const t = st.t,
    ax = st.act !== undefined ? st.x : Infinity,
    len = st.len ?? 0,
    base = REST + (st.yawOff || 0),
    o: any = idleAt(t);
  if (st.dancing) busyDance(o, t);
  const g = st.groove,
    w = g && ax >= len ? (st.grooveW ?? 1) * Math.min(1, len > 0 ? (ax - len) / 0.6 : 1) : 0;
  if (w > 0.001) {
    const b = g.b0 + ((t - g.t0) * g.bpm) / 60;
    dancePose(o, g.bpm > 135 ? b / 2 : b, {
      seed: g.seed,
      energy: g.energy,
      w: w * w * (3 - 2 * w),
      calm: 0,
      move: g.move,
      sway: weight(t),
      from: null,
    });
  }
  if (st.tvW > 0.001 && ax >= len) sit(o, st.tvW);
  if (ax < len && st.act === 'skate') skatePose(o, st.plan, ax, base, t);
  else if (ax < len && st.tail && ax >= st.main) {
    keyPose(o, st.tail, ax - st.main, base, t);
    dizzyEnd(o, ax - st.main);
  } else if (ax < len) {
    if (!st.keys) formulaMove(o, st.act, (ax % st.one) / st.one);
    if (st.mood) Object.assign(o.screen, (MOODS as any)[st.mood] || {});
    if (st.keys) keyPose(o, st.keys, ax, base, t);
    gag(o, st.act, st.fallKind, ax);
    if (st.act === 'fall') feetFrom(o, null, ax, len);
  }
  // at rest, or in a move drawn by a formula (not in his seat): on planted feet (realism.mjs)
  if (!o.real && !o.dance && o.skTurn === undefined && !(st.tvW > 0.001 && ax >= len))
    idle(o, t, base, null, null, st.yawOff || 0, null);
  o.turn += base;
  danceFinish(o);
  o.camTilt = (o.camTilt || 0) + (st.pitchOff || 0);
  skateFinish(o);
  return o;
}

export type Sweep = { name: string; a: number; b: number; n: number; pose: (x: number) => any };
const still = (more: any) => ({ ...idleAt(0.5), shadow: 1, ...more });
// a move by its clock, from half a second before it to a second after it, 60 steps a second
const timed = (name: string, st: any, lenS: number, more?: any): Sweep => ({
  name,
  a: -0.5,
  b: lenS + 1,
  n: Math.ceil((lenS + 1.5) * 60),
  pose: (x) => facePose({ t: 0.5 + x + 0.5, x, ...(x >= 0 ? st : {}), ...(more || {}) }),
});

export function sweeps(): Sweep[] {
  const all: Sweep[] = [
    // the turns alone: every angle, at rest's own pitch, leaning, squashed, the camera tilted
    { name: 'turn', a: -Math.PI, b: Math.PI, n: 240, pose: (x) => still({ turn: x }) },
    { name: 'turn, leaning', a: -Math.PI, b: Math.PI, n: 240, pose: (x) => still({ turn: x, lean: 0.4 }) },
    { name: 'turn, squashed', a: -Math.PI, b: Math.PI, n: 240, pose: (x) => still({ turn: x, sq: 0.8 }) },
    { name: 'turn, tilted', a: -Math.PI, b: Math.PI, n: 240, pose: (x) => still({ turn: x, camTilt: -0.22 }) },
    { name: 'turn, hatch open', a: -Math.PI, b: Math.PI, n: 240, pose: (x) => still({ turn: x, hatch: 1.9 }) },
    { name: 'flip', a: -Math.PI, b: Math.PI, n: 240, pose: (x) => still({ turn: REST, flip: x, fc: 0.72 }) },
    { name: 'flip, facing', a: -Math.PI, b: Math.PI, n: 240, pose: (x) => still({ turn: 0.45, flip: x, fc: 0.72 }) },
    { name: 'roll', a: -Math.PI, b: Math.PI, n: 240, pose: (x) => still({ turn: REST, roll: x, fc: 0.72 }) },
    {
      name: 'tumble',
      a: -Math.PI,
      b: Math.PI,
      n: 480,
      // (never his side-to-side axis upright: the shadow is laid along it)
      pose: (x) => still({ turn: x, flip: 2 * x + 0.3, roll: 3 * x, fc: 0.72 }),
    },
    // the drag: the rubber band's whole reach, and the tilt
    { name: 'drag', a: -3, b: 3, n: 240, pose: (x) => facePose({ t: 0.5, yawOff: x }) },
    { name: 'drag tilt', a: -0.22, b: 0.22, n: 120, pose: (x) => facePose({ t: 0.5, pitchOff: x }) },
    // the idle (its wave and its sway), the dance while he works, the seat in front of a video
    { name: 'idle', a: 0, b: 16, n: 960, pose: (x) => facePose({ t: x }) },
    { name: 'busy dance', a: 0, b: 6, n: 360, pose: (x) => facePose({ t: x, dancing: true }) },
    { name: 'sit down', a: 0, b: 1, n: 120, pose: (x) => facePose({ t: 0.5 + x / 1.8, tvW: x }) },
  ];
  for (const name of [...Object.keys(ACT_LENGTHS).filter((k) => k), ...Object.keys(KEY_MOVES)]) {
    const st = actOf(name);
    all.push(timed(name, st, st.len));
  }
  for (const name of ['frontflip', 'backflip', 'cartwheel', 'spin']) {
    const st = actOf(name, 5);
    all.push(timed(name + ' x5', st, st.len));
  }
  for (const kind of FALL_KINDS)
    for (const side of [1, -1]) {
      const st = fallOf(kind, side);
      all.push(timed('fall ' + kind + (side > 0 ? ' right' : ' left'), st, st.len));
    }
  // the music's dance: each move alone, then sets as a song gives them
  const groove = (more: any) => ({ bpm: 110, t0: 0, b0: 0, energy: 0.6, seed: 7, ...more });
  for (const name of MOVE_NAMES)
    for (const view of [undefined, -0.45])
      all.push({
        name: 'dance ' + name + (view ? ', facing' : ''),
        a: 1,
        b: 9,
        n: 480,
        pose: (x) => facePose({ t: x, groove: groove({ move: { name, view } }) }),
      });
  for (const [seed, energy] of [
    [7, 0.6],
    [42, 1],
    [3, 0.1],
  ])
    all.push({
      name: 'dance, song ' + seed,
      a: 1,
      b: 31,
      n: 1800,
      pose: (x) => facePose({ t: x, groove: groove({ seed, energy }) }),
    });
  all.push({
    name: 'dance in',
    a: 0,
    b: 1,
    n: 60,
    pose: (x) => facePose({ t: 2 + x / 1.6, groove: groove({}), grooveW: x }),
  });
  // the skateboard: each trick alone, a run of three, and one that fails
  const runs: [string[], number][] = [
    ...SKATE.map((n: string): [string[], number] => [[n], -1]),
    [SKATE.slice(0, 3), -1],
    [[SKATE[0]], 0],
  ];
  for (const [names, bail] of runs) {
    const plan = skatePlan(names, bail, () => 0.5);
    all.push(
      timed('skate ' + names.join('+') + (plan.bail ? ' (fall)' : ''), { act: 'skate', plan, len: plan.len }, plan.len),
    );
  }
  all.push({ name: 'swap scene', a: 0, b: SWAP_LENGTH, n: Math.ceil(SWAP_LENGTH * 60), pose: (x) => sceneAt(x, null) });
  return all;
}

// One sweep at a look: its jumps, the biggest first. A jump of the pose itself (the corners, whatever is drawn)
// is the move's, not the drawing's: it is kept apart
export function scan(sw: Sweep, look: Look, tolPx = 0.25) {
  const k = SIZES[look.size][0] / 320;
  const all = jumps((x) => values(sw.pose(x), look), sw.a, sw.b, sw.n, tolPx * k).sort((p, q) => q.by - p.by);
  return { box: all.filter((j) => !j.pose), pose: all.filter((j) => j.pose) };
}

// node test/render/sweep-box.ts frames spec.json [Face.qml]: the pictures of a run of states (sweep-box.qml)
function frames(specFile: string, face: string) {
  const spec = JSON.parse(readFileSync(specFile, 'utf8'));
  mkdirSync(spec.out, { recursive: true });
  const qml = ['/usr/lib64/qt6/bin/qml', '/usr/lib/qt6/bin/qml', '/usr/bin/qml6', '/usr/bin/qml'].find(existsSync);
  const run = spawnSync(
    process.env.QML_BIN || qml || 'qml',
    [join(import.meta.dirname, 'sweep-box.qml'), '--', pathToFileURL(face).href, pathToFileURL(specFile).href],
    { env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', QML_XHR_ALLOW_FILE_READ: '1' }, encoding: 'utf8' },
  );
  if (/Error|Warning/.test(run.stderr)) console.error(run.stderr);
  if (run.status !== 0) throw new Error('the frames failed (' + run.status + ')');
  console.log('drew ' + spec.frames.length + ' frames in ' + spec.out);
}

if (import.meta.main && process.argv[2] === 'frames')
  frames(process.argv[3], process.argv[4] || join(import.meta.dirname, '../../qml/face/Face.qml'));
else if (import.meta.main) {
  const json = process.argv.includes('--json'),
    rows: any[] = [];
  for (const sw of sweeps())
    for (const size of ['island', 'big'] as Size[])
      for (const comic of [false, true]) {
        const r = scan(sw, { size, comic });
        rows.push({ sweep: sw.name, size, look: comic ? 'spider-verse' : 'smooth', box: r.box, pose: r.pose });
        if (!json && r.box.length + r.pose.length)
          console.log(
            sw.name +
              ' [' +
              size +
              ', ' +
              (comic ? 'spider-verse' : 'smooth') +
              ']: ' +
              [...r.box, ...r.pose]
                .slice(0, 6)
                .map((j) => j.what + ' ' + j.by.toFixed(2) + ' px at ' + j.at.toFixed(4))
                .join('; ') +
              (r.box.length + r.pose.length > 6 ? ' … (' + (r.box.length + r.pose.length) + ')' : ''),
          );
      }
  if (json) console.log(JSON.stringify(rows));
  else console.log(rows.filter((r) => r.box.length).length + ' of ' + rows.length + ' sweeps have a jump in the box');
}

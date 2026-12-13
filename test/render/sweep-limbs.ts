// The limbs' continuity sweep: runs the face through its turns, moves, falls, dances and tricks without painting
// (sweep-limbs.qml, 240 steps a second: four for each frame at 60) and measures each arm and leg from one step to
// the next: how far its shape jumps, its length, the side it bends to, where its hand points, and the stretches
// that go over the box or behind it at once. A real motion shrinks with the step; a jump does not, so
// what counts is a step's change beyond twice what its neighbours do.
// `node test/render/sweep-limbs.ts [--face Face.qml] [--only regex] [--json file] [--check]`: prints the worst of
// each kind; --check fails when a limb's own jump stays at finer steps (test/qml/limbs.test.ts does the same).
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FALL_KINDS } from '../../qml/face/acts.mjs';
import { MOVE_NAMES } from '../../qml/face/dance.mjs';
import { ACT_LENGTHS, KEY_MOVES } from '../../qml/face/moves.mjs';
import { NAMES as TRICKS } from '../../qml/face/skate.mjs';

const here = import.meta.dirname;
export const HZ = 240;
const DT = 1 / HZ;

export type Scenario = {
  name: string;
  w: number;
  h: number;
  dt: number;
  steps?: number;
  props?: Record<string, unknown>;
  calls?: unknown[][];
  events?: Record<number, { props?: Record<string, unknown>; calls?: unknown[][] }>;
  ramps?: { prop: string; from: number; to: number; i0: number; i1: number }[];
  until?: 'act' | 'scene';
  tail?: number;
  comic?: boolean;
};
type Limb = {
  p: number[][];
  z: string;
  raw: string;
  given: number[];
  cuts?: number[];
  stem?: number;
  edges?: number[][];
  d?: number[];
  k?: number;
};
type Step = {
  t: number;
  near: number;
  shows?: boolean[];
  box: number[][];
  armL: Limb;
  armR: Limb;
  legL: Limb;
  legR: Limb;
};
const LIMBS = ['armL', 'armR', 'legL', 'legR'] as const;

// What a step may change beyond its neighbours, in body heights (190 px in the Island). aim: how far a hand's
// fingertips go when it turns about the wrist; over: the length of a limb that goes over the box or under it at
// once; wrong: the points of a limb well inside the box's outline painted on the other side of the box than where
// they are (an arm has 25, a leg 17); socket: how far a limb's stem (the stretch still abreast of its socket's face)
// is painted across an edge of that face, onto the face beside it: an arm that grows out of the front of the box
export const LIMITS = { jump: 0.012, len: 0.012, bend: 0.012, aim: 0.012, over: 0.012, wrong: 0, socket: 0.004 };
// the faces limbs leave the box through, as in a step's shows (0 and 1 the sides, 2 the bottom), and half a limb's width
const SOCKET = { armL: 0, armR: 1, legL: 2, legR: 2 };
const HALF = 0.018;
// a hand's length from the wrist to its fingertips (body.mjs: 0.55 of an arm's width)
const HAND = 0.55 * 0.036;
export type Kind = keyof typeof LIMITS;

const s = (x: number) => Math.round(x * HZ);
const song = (seed: number, energy: number, bpm: number, move?: string) => ({
  bpm,
  t0: 0,
  b0: 0,
  energy,
  seed,
  ...(move ? { move: { name: move } } : {}),
});

// Every sweep, on a canvas of w by h (the Island's sheet by default)
export function scenarios(w = 320, h = 360): Scenario[] {
  const out: Scenario[] = [];
  const add = (name: string, sc: Omit<Scenario, 'name' | 'w' | 'h' | 'dt'> & { dt?: number }) =>
    out.push({ name, w, h, dt: DT, ...sc });
  // a full turn in half degrees, the clocks stopped
  const turn = (name: string, props: Record<string, unknown>) =>
    add('turn-' + name, {
      dt: 0,
      steps: 721,
      props: { t: 0.5, ...props },
      ramps: [{ prop: 'yawOff', from: -Math.PI, to: Math.PI, i0: 0, i1: 720 }],
    });
  turn('idle', {});
  turn('wave', { t: 3.5 });
  turn('busy', { dancing: true });
  turn('sit', { tvW: 1 });
  for (const m of MOVE_NAMES) turn('dance-' + m, { groove: song(1, 0.5, 110, m), grooveW: 1 });
  add('tilt-idle', {
    dt: 0,
    steps: 201,
    props: { t: 0.5 },
    ramps: [{ prop: 'pitchOff', from: -0.22, to: 0.22, i0: 0, i1: 200 }],
  });

  add('idle', { steps: s(16), props: { t: 0 } });
  const act = (name: string, call: unknown[], more: Partial<Scenario> = {}) =>
    add(name, { props: { t: 0.5 }, events: { [s(0.25)]: { calls: [call] } }, until: 'act', tail: 1, ...more });
  for (const n of [...Object.keys(ACT_LENGTHS).filter(Boolean), ...Object.keys(KEY_MOVES)])
    act('act-' + n, ['doAct', n, '']);
  for (const [n, times] of [
    ['frontflip', 5],
    ['backflip', 3],
    ['spin', 3],
    ['cartwheel', 2],
  ])
    act('act-' + n + '-x' + times, ['doAct', n, '', null, null, times]);

  // in front of a video: down into his seat and up again, a move from his seat
  add('seat', {
    steps: s(6),
    props: { t: 0.5, tv: true },
    events: { [s(0.5)]: { props: { artPlaying: true } }, [s(3.5)]: { props: { artPlaying: false } } },
  });
  act('seat-backflip', ['doAct', 'backflip', ''], { props: { t: 0.5, tv: true, artPlaying: true }, tail: 2.5 });
  act('seat-wave', ['doAct', 'wave', ''], { props: { t: 0.5, tv: true, artPlaying: true }, tail: 2.5 });

  // knocked over: out of a move, out of the music's dance, in the middle of a flip
  for (const kind of FALL_KINDS)
    for (const dx of [1, -1]) {
      const side = dx > 0 ? 'r' : 'l';
      add('fall-' + kind + '-' + side, {
        props: { t: 0.5 },
        events: { [s(0.25)]: { calls: [['doAct', 'dance', '']] }, [s(0.9)]: { calls: [['fall', dx * 100, 0, kind]] } },
        until: 'act',
        tail: 1,
      });
      add('fall-groove-' + kind + '-' + side, {
        props: { t: 0.5, groove: song(1, 0.6, 110), grooveW: 1 },
        events: { [s(1.3)]: { calls: [['fall', dx * 100, 0, kind]] } },
        until: 'act',
        tail: 1.5,
      });
    }
  for (const kind of ['back', 'head', 'sit'])
    add('fall-flip-' + kind, {
      props: { t: 0.5 },
      events: { [s(0.25)]: { calls: [['doAct', 'backflip', '']] }, [s(1)]: { calls: [['fall', 100, 0, kind]] } },
      until: 'act',
      tail: 1,
    });

  // the skateboard: each trick landed and failed, a combo, a hard pull while he rides
  const skate = (words: string) => ['doAct', 'skate', '', null, { words }];
  for (const tr of TRICKS) {
    act('skate-' + tr, skate(tr + ':clean'));
    act('skate-' + tr + '-bail', skate(tr + ':bail'));
  }
  act('skate-combo', skate(TRICKS.slice(0, 3).join(',') + ':clean'));
  add('skate-pulled', {
    props: { t: 0.5 },
    events: { [s(0.25)]: { calls: [skate(TRICKS[0] + ':clean')] }, [s(2.2)]: { calls: [['fall', 100, 0, 'side']] } },
    until: 'act',
    tail: 1,
  });

  // the music's dance: whole sets at several tempos and energies, each move alone, in and out of it, a new song,
  // the sway while he speaks, the dance while he works, a move in the middle of it
  for (const [seed, energy, bpm] of [
    [1, 0.5, 110],
    [2, 0.2, 90],
    [3, 0.9, 128],
    [4, 0.6, 170],
  ])
    add('groove-' + seed, {
      steps: s((48 * 60) / (bpm > 135 ? bpm / 2 : bpm)),
      props: { t: 0, groove: song(seed, energy, bpm), grooveW: 1 },
    });
  for (const m of MOVE_NAMES)
    add('dance-' + m, { steps: s((8 * 60) / 110), props: { t: 0, groove: song(1, 0.5, 110, m), grooveW: 1 } });
  add('groove-in-out', {
    steps: s(8),
    props: { t: 0.5 },
    events: { [s(0.5)]: { props: { groove: song(1, 0.5, 110) } }, [s(5)]: { props: { groove: null } } },
  });
  add('groove-new-song', {
    steps: s(8),
    props: { t: 0.5, groove: song(1, 0.5, 110), grooveW: 1 },
    events: { [s(3)]: { props: { groove: song(5, 0.8, 96) } } },
  });
  add('groove-calm', {
    steps: s(8),
    props: { t: 0.5, groove: song(1, 0.5, 110), grooveW: 1 },
    events: { [s(2)]: { props: { talking: true } }, [s(5)]: { props: { talking: false } } },
  });
  add('think-new', {
    steps: s(8),
    props: { t: 0.5, thinkDance: 'new' },
    events: { [s(0.5)]: { props: { dancing: true } }, [s(5)]: { props: { dancing: false } } },
  });
  add('think-busy', {
    steps: s(5),
    props: { t: 0.5 },
    events: { [s(0.5)]: { props: { dancing: true } }, [s(3)]: { props: { dancing: false } } },
  });
  act('groove-backflip', ['doAct', 'backflip', ''], {
    props: { t: 0.5, groove: song(1, 0.5, 110), grooveW: 1 },
    events: { [s(2)]: { calls: [['doAct', 'backflip', '']] } },
    tail: 2,
  });

  // grabbed: dragged round to his back and let go (the spring takes him home), each way, at rest and dancing
  for (const [name, props] of [
    ['idle', { t: 0.5 }],
    ['groove', { t: 0.5, groove: song(1, 0.5, 110), grooveW: 1 }],
  ] as const)
    for (const to of [2.9, -2.9])
      add('grab-' + name + (to > 0 ? '-r' : '-l'), {
        steps: s(3),
        props,
        ramps: [
          { prop: 'yawOff', from: 0, to, i0: s(0.3), i1: s(1.1) },
          { prop: 'yawVel', from: 0, to: 0, i0: s(0.3), i1: s(1.1) },
          { prop: 'pitchOff', from: 0, to: to > 0 ? 0.2 : -0.2, i0: s(0.3), i1: s(1.1) },
          { prop: 'pitchVel', from: 0, to: 0, i0: s(0.3), i1: s(1.1) },
        ],
      });

  add('swap', { props: { t: 0.5 }, events: { 1: { calls: [['play', 'swap']] } }, until: 'scene', tail: 1.5 });
  return out;
}

// The same sweeps as Spider-Verse draws them: on twos (12 drawings a second), a line a drawing. The turns have no
// clock and the swap's comic has its own, so they are left out
export function comicScenarios(w = 320, h = 360): Scenario[] {
  return scenarios(w, h)
    .filter((sc) => sc.dt > 0 && sc.name !== 'swap')
    .map((sc) => ({ ...sc, name: 'sv-' + sc.name, comic: true, props: { ...sc.props, comic: true, poseRate: 12 } }));
}

function qmlBinary(): string | null {
  if (process.env.QML_BIN) return process.env.QML_BIN;
  for (const p of ['/usr/lib64/qt6/bin/qml', '/usr/lib/qt6/bin/qml', '/usr/bin/qml6', '/usr/bin/qml'])
    if (existsSync(p)) return p;
  return null;
}
export const QML = qmlBinary();
const FACE = join(here, '../../qml/face/Face.qml');

// Runs the scenarios on a face and hands each one's steps to `each`. Eight sweeps a process and two processes
// at once (under 0.5 GB each), each sweep read, handed over and dropped in turn: all of them held together are
// 450 MB of text
async function run(list: Scenario[], face: string, each: (sc: Scenario, steps: Step[]) => void): Promise<void> {
  if (!QML) throw new Error('Qt 6 `qml` not found; set QML_BIN');
  const dir = mkdtempSync(join(tmpdir(), 'limbs-')),
    chunks: Scenario[][] = [];
  for (let i = 0; i < list.length; i += 8) chunks.push(list.slice(i, i + 8));
  let todo = 0;
  const worker = async () => {
    while (todo < chunks.length) {
      const k = todo++,
        spec = join(dir, 'spec-' + k + '.json');
      writeFileSync(spec, JSON.stringify({ out: pathToFileURL(dir).href, scenarios: chunks[k] }));
      await new Promise<void>((done, fail) => {
        const qml = spawn(
          QML as string,
          [join(here, 'sweep-limbs.qml'), '--', pathToFileURL(face).href, pathToFileURL(spec).href],
          {
            env: {
              ...process.env,
              QT_QPA_PLATFORM: 'offscreen',
              QML_XHR_ALLOW_FILE_READ: '1',
              QML_XHR_ALLOW_FILE_WRITE: '1',
            },
            stdio: ['ignore', 'ignore', 'pipe'],
            timeout: 300000,
          },
        );
        let err = '';
        qml.stderr.on('data', (d) => {
          err += d;
        });
        qml.on('error', fail);
        qml.on('close', (status, signal) =>
          status !== 0 || /Error|TypeError|ReferenceError/.test(err)
            ? fail(new Error('the sweep failed (' + (status ?? signal) + ')\n' + err.slice(0, 4000)))
            : done(),
        );
      });
      for (const sc of chunks[k]) {
        const f = join(dir, sc.name + '.jsonl');
        each(
          sc,
          readFileSync(f, 'utf8')
            .split('\n')
            .filter(Boolean)
            .map((l) => JSON.parse(l)),
        );
        rmSync(f);
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(2, chunks.length) }, worker));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Each scenario's steps by its name: for a few sweeps (a 16 s one is 4 000 steps of four limbs)
export async function trace(list: Scenario[], face = FACE): Promise<Map<string, Step[]>> {
  const out = new Map<string, Step[]>();
  await run(list, face, (sc, steps) => out.set(sc.name, steps));
  return out;
}

// The box's outline (the hull of its corners), and how far inside it a point is (below 0: outside)
function hull(pts: number[][]): number[][] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (q: number[][]) => {
    const hl: number[][] = [];
    for (const x of q) {
      while (hl.length >= 2 && cross(hl[hl.length - 2], hl[hl.length - 1], x) <= 0) hl.pop();
      hl.push(x);
    }
    hl.pop();
    return hl;
  };
  return half(p).concat(half(p.reverse()));
}
function inside(hl: number[][], q: number[]): number {
  let d = Infinity;
  for (let i = 0; i < hl.length; i++) {
    const a = hl[i],
      b = hl[(i + 1) % hl.length],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    d = Math.min(d, ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / l);
  }
  return d;
}

// One limb at one step, as numbers: its length, the side its middle bends to (the signed gap between its middle
// and the line from root to tip), where its hand points, how far inside the box's outline each of its points is,
// and which pass paints it
function measure(l: Limb, box: number[][]) {
  const p = l.p,
    n = p.length - 1,
    hl = hull(box),
    deep = p.map((q) => inside(hl, q));
  let len = 0;
  // of each stretch between two points: the share painted in the second pass, and its length inside the outline
  const two = [0],
    inBox = [0];
  for (let i = 1; i <= n; i++) {
    const seg = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    len += seg;
    // the pass changes at a cut, else half way between the two points
    const cut = (l.cuts ?? []).find((x) => x > i - 1 && x < i) ?? i - 0.5;
    two.push(l.z[i - 1] === l.z[i] ? +(l.z[i] === '2') : l.z[i - 1] === '2' ? cut - (i - 1) : i - cut);
    // from half a limb's width inside the outline on: nearer the edge, the limb goes behind the box there
    inBox.push(seg * Math.max(0, Math.min(1, ((deep[i - 1] + deep[i]) / 2 - 0.018) / 0.03)));
  }
  const cx = p[n][0] - p[0][0],
    cy = p[n][1] - p[0][1],
    m = p[n >> 1];
  const d = l.d ?? [0, 0];
  return {
    len,
    two,
    inBox,
    // none for a limb seen from its end (its ends closer than half its length): the line between them turns
    // at nothing there
    bend: Math.hypot(cx, cy) < len / 2 ? 0 : (cx * (m[1] - p[0][1]) - cy * (m[0] - p[0][0])) / Math.hypot(cx, cy),
    aim: Math.atan2(d[1], d[0]),
    // 0.6 of a limb's width inside the outline and painted before the box: out of sight
    hidden: p.map((_, k) => deep[k] > 0.0216 && l.z[k] === '1'),
    // 0.6 of a limb's width inside the outline: clear of the box's edge, where a limb goes behind it
    deep: deep.map((x) => x > 0.0216),
  };
}

// body: the whole of him jumped at that step (the box's corners did), so the limb only followed; given: the pose
// handed the limb a jump (its wrist or its foot, in the box's frame); neither: the limb's own drawing jumped
export type Finding = {
  kind: Kind;
  scenario: string;
  limb: string;
  i: number;
  t: number;
  v: number;
  body: boolean;
  given: boolean;
};

// a step's change beyond twice the median of the three steps on each side: a jump, not a speed
function beyond(c: number[], i: number): number {
  if (i < 1 || i >= c.length) return 0;
  const near = [];
  for (let j = Math.max(1, i - 3); j <= Math.min(c.length - 1, i + 3); j++) if (j !== i) near.push(c[j]);
  near.sort((x, y) => x - y);
  return c[i] - 2 * (near[near.length >> 1] ?? 0);
}

// How far a limb's stem is painted across an edge of its socket's face onto a face that shows beside it, or over the
// box at all when its socket's face is turned away. The edges
// come from the box's corners (cx, cy, cz in turn: 4, 2 and 1 in a corner's number); an edge the drawing cuts the
// stem along (the limb's edges) lets nothing across
function spill(st: Step, limb: (typeof LIMBS)[number]): number {
  const l = st[limb],
    f = SOCKET[limb],
    a = f >> 1,
    bit = [4, 2, 1];
  let worst = 0;
  if (!st.shows || !l.stem) return 0;
  // abreast of a face turned away the limb is behind the box: none of it is painted over the box's outline
  if (!st.shows[f]) {
    const hl = hull(st.box);
    for (let k = 0; k < l.stem; k++) if (l.z[k] === '2') worst = Math.max(worst, HALF + inside(hl, l.p[k]));
    return worst;
  }
  for (let u = 0; u < 3; u++)
    for (let side = 0; side < 2; side++) {
      if (u === a || !st.shows[2 * u + side]) continue;
      const on = (i: number, ax: number, v: number) => (i & bit[ax] ? 1 : 0) === v,
        ends = st.box.filter((_, i) => on(i, a, f & 1) && on(i, u, side)),
        face = st.box.filter((_, i) => on(i, u, side)),
        c = [0, 1].map((k) => face.reduce((sum, q) => sum + q[k], 0) / 4),
        len = Math.hypot(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1]) || 1,
        n = [-(ends[1][1] - ends[0][1]) / len, (ends[1][0] - ends[0][0]) / len],
        away = (c[0] - ends[0][0]) * n[0] + (c[1] - ends[0][1]) * n[1] > 0 ? -1 : 1;
      const near = (e: number[], i: number, j: number) =>
        Math.hypot(e[i] - ends[0][0], e[i + 1] - ends[0][1]) + Math.hypot(e[j] - ends[1][0], e[j + 1] - ends[1][1]) <
        4e-3;
      if ((l.edges ?? []).some((e) => near(e, 0, 2) || near(e, 2, 0))) continue;
      for (let k = 0; k < l.stem; k++)
        if (l.z[k] === '2')
          worst = Math.max(worst, HALF - away * ((l.p[k][0] - ends[0][0]) * n[0] + (l.p[k][1] - ends[0][1]) * n[1]));
    }
  return worst;
}

// Every step at which a limb does more than LIMITS over a scenario's steps. held: the steps are drawings held on
// twos, which jump from one to the next as the style wants; only what one drawing can get wrong counts
export function analyse(name: string, steps: Step[], held = false): Finding[] {
  const out: Finding[] = [],
    box = [0];
  for (let i = 1; i < steps.length; i++)
    box.push(
      Math.max(...steps[i].box.map((q, k) => Math.hypot(q[0] - steps[i - 1].box[k][0], q[1] - steps[i - 1].box[k][1]))),
    );
  // within a frame at 60 of a jump of all of him, a limb only follows it
  const body = steps.map((_, i) => {
    for (let j = Math.max(1, i - 8); j <= Math.min(steps.length - 1, i + 8); j++)
      if (beyond(box, j) > LIMITS.jump) return true;
    return false;
  });
  for (const limb of LIMBS) {
    const ch: Record<Kind, number[]> = {
        jump: [0],
        len: [0],
        bend: [0],
        aim: [0],
        over: [0],
        wrong: [0],
        socket: [0],
      },
      given = [0];
    let prev = measure(steps[0][limb], steps[0].box);
    for (let i = 1; i < steps.length; i++) {
      const a = steps[i - 1][limb],
        b = steps[i][limb],
        m = measure(b, steps[i].box);
      let jump = 0,
        wrong = 0;
      for (let k = 0; k < b.p.length; k++) {
        // what the box hides at both steps does not show
        if (!(m.hidden[k] && prev.hidden[k]))
          jump = Math.max(jump, Math.hypot(b.p[k][0] - a.p[k][0], b.p[k][1] - a.p[k][1]));
        if (m.deep[k] && b.raw[k] !== '0' && b.raw[k] !== b.z[k]) wrong++;
      }
      // a hand's turn counts by how much of the hand shows; a foot is a stretch of the leg, its toe is in the jump
      const tip = b.p.length - 1;
      let turn = b.d && !(m.hidden[tip] && prev.hidden[tip]) ? Math.abs(m.aim - prev.aim) : 0;
      if (turn > Math.PI) turn = 2 * Math.PI - turn;
      turn *= Math.min(a.k ?? 1, b.k ?? 1) * HAND;
      given.push(Math.max(...b.given.map((x, k) => Math.abs(x - a.given[k]))));
      ch.jump.push(jump);
      ch.len.push(Math.abs(m.len - prev.len));
      // the bend counts when it changes side
      ch.bend.push(m.bend * prev.bend < 0 ? Math.abs(m.bend - prev.bend) : 0);
      ch.aim.push(turn);
      // the length inside the outline that changed pass since the step before
      ch.over.push(m.two.reduce((sum, x, k) => sum + Math.abs(x - prev.two[k]) * m.inBox[k], 0));
      ch.wrong.push(wrong);
      ch.socket.push(spill(steps[i], limb));
      prev = m;
    }
    for (const kind of held ? (['wrong', 'socket'] as Kind[]) : (Object.keys(LIMITS) as Kind[]))
      for (let i = 1; i < steps.length; i++) {
        // a limb may move as far again as what the pose gave it moved (a hand 0.15 from its forearm's control
        // point turns 1 rad when that moves 0.15)
        const v =
          kind === 'wrong' || kind === 'socket'
            ? ch[kind][i]
            : beyond(ch[kind], i) - (kind === 'aim' ? (given[i] / 0.15) * HAND : given[i]);
        if (v > LIMITS[kind])
          out.push({
            kind,
            scenario: name,
            limb,
            i,
            t: steps[i].t,
            v: Math.round(v * 1e4) / 1e4,
            body: body[i],
            given: Math.max(beyond(given, i - 1), beyond(given, i), beyond(given, i + 1)) > LIMITS.jump / 2,
          });
      }
  }
  return out;
}

// a limb's own: neither all of him nor what the pose gave it jumped
export const mine = (x: Finding) => !x.body && !x.given;

// Every scenario's findings
export async function sweep(list: Scenario[], face = FACE): Promise<Finding[]> {
  const found: Finding[] = [];
  await run(list, face, (sc, steps) => found.push(...analyse(sc.name, steps, sc.comic)));
  return found;
}

// what one step gets wrong on its own, however fine the steps
const still = (x: Finding) => x.kind === 'wrong' || x.kind === 'socket';

// The limbs' own findings that are jumps: a fast move shrinks when the steps are four times finer, a jump stays
// (a hand that crosses the box in two frames at 60 changes more in a step than LIMITS and is still one motion)
export async function jumps(found: Finding[], list: Scenario[], face?: string): Promise<Finding[]> {
  const own = found.filter(mine),
    fine = list
      .filter((sc) => !sc.comic && own.some((x) => x.scenario === sc.name && !still(x)))
      .map((sc) => ({
        ...sc,
        dt: sc.dt / 4,
        steps: sc.steps && (sc.steps - 1) * 4 + 1,
        events: sc.events && Object.fromEntries(Object.entries(sc.events).map(([i, e]) => [+i * 4, e])),
        ramps: sc.ramps?.map((r) => ({ ...r, i0: r.i0 * 4, i1: r.i1 * 4 })),
      })),
    again = (await sweep(fine, face)).filter(mine);
  return own.filter(
    (x) =>
      still(x) ||
      again.some(
        (y) => y.scenario === x.scenario && y.kind === x.kind && y.limb === x.limb && Math.abs(y.t - x.t) < 1 / 30,
      ),
  );
}

if (import.meta.main) {
  const arg = (k: string) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : undefined);
  const only = new RegExp(arg('--only') ?? '.');
  const list = scenarios()
    .concat(comicScenarios())
    .filter((sc) => only.test(sc.name));
  const t0 = Date.now(),
    found = await sweep(list, arg('--face'));
  const json = arg('--json');
  if (json) writeFileSync(json, JSON.stringify(found));
  for (const kind of Object.keys(LIMITS) as Kind[]) {
    const f = found.filter((x) => x.kind === kind).sort((a, b) => b.v - a.v),
      own = f.filter(mine);
    console.log(
      kind +
        ': ' +
        own.length +
        ' steps over ' +
        LIMITS[kind] +
        (own.length ? ', worst ' + own[0].v : '') +
        ' (and ' +
        f.filter((x) => x.body).length +
        ' where all of him jumped, ' +
        f.filter((x) => !x.body && x.given).length +
        ' where the pose gave the limb a jump)',
    );
    // the worst of each sweep
    const seen = new Set<string>();
    for (const x of own.filter((y) => !seen.has(y.scenario) && seen.add(y.scenario)).slice(0, 12))
      console.log('  ' + x.v + '  ' + x.scenario + ' ' + x.limb + ' at ' + x.t.toFixed(3) + ' s (step ' + x.i + ')');
  }
  console.log(list.length + ' sweeps in ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
  if (process.argv.includes('--check')) {
    const bad = await jumps(found, list, arg('--face'));
    console.log(bad.length + " of the limbs' own stay at finer steps");
    if (bad.length) process.exit(1);
  }
}

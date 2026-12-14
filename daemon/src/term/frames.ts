// BMO's frames for the terminal: the face's own drawing (qml/face), drawn once headless by Qt (Sequence.qml) at
// FPS, shrunk to a few dozen pixels and kept in ~/.cache/heybmo/term/<hash of the face>/, one deflated file of
// RGBA frames per clip. A change to the face's drawing changes the hash, so the frames are drawn again.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { FALL_KINDS } from '../../../qml/face/acts.mjs';
import { ACT_LENGTHS, KEY_MOVES } from '../../../qml/face/moves.mjs';
import { REACTIONS } from '../../../qml/face/poses.mjs';
import { plan } from '../../../qml/face/skate.mjs';
import { decodePng, type Image } from '../../../shared/png.ts';
import { MOODS, MOVES } from '../../../shared/protocol.ts';
import { CACHE_DIR } from '../config.ts';

const REPO = join(import.meta.dirname, '../../..');
const FACE = join(REPO, 'qml/face');
const SEQUENCE = join(REPO, 'test/render/Sequence.qml');
export const FPS = 12;
// The part of the face's 320 x 360 sheet he moves in, and one pixel here for SCALE x SCALE there: 28 x 40 pixels,
// 28 columns and 20 rows of half blocks
const CROP = { x: 34, y: 0, w: 252, h: 360 };
const SCALE = 9;
export const WIDTH = CROP.w / SCALE;
export const HEIGHT = CROP.h / SCALE;
// a change to the clips or to the shrinking that the face's files do not show
const VERSION = 2;

// A frame: WIDTH x HEIGHT RGBA pixels
export type Frame = Uint8Array;
export type Clip = { frames: Frame[]; loop: boolean };
// What the terminal plays: a clip by name, null while it is not drawn
export type Clips = { get(name: string): Clip | null; width: number; height: number };

type Spec = { name: string; secs: number; loop?: boolean; props?: object; calls?: unknown[][]; warm?: number };
const SONG = {
  id: 'term',
  title: '',
  at: 0,
  len: 4000,
  bpm: 100,
  lead: 0,
  panels: [],
  notes: [0, 600, 1200, 1800, 2400, 3000].map((at) => [at, 500]),
};
const GROOVE = { bpm: 120, t0: 0, b0: 0, energy: 0.7, seed: 7 };
const lenOf = (m: string): number => {
  const keys = (KEY_MOVES as Record<string, { t: number }[]>)[m];
  return (keys ? keys[keys.length - 1].t : ((ACT_LENGTHS as Record<string, number>)[m] ?? 1.5)) + 0.4;
};
const SKATES: [string, string[], number][] = [
  ['skate', ['kickflip'], -1],
  ['skate:ollie', ['ollie'], -1],
  ['skate:tre_flip', ['tre_flip'], -1],
  ['skate:manual', ['manual'], -1],
  ['skate:bail', ['ollie'], 0],
];

// Every clip: his three states (idle, busy: the dance on the spot while he works, talk: the same with his mouth
// going), the dance to music, the moves bmo_act names, the hey and rizz gags, his moods, the falls, the battery
// swap, a song, the faces a poke on his buttons gets
export const SPECS: Spec[] = [
  { name: 'idle', secs: 6, loop: true },
  { name: 'busy', secs: 4, loop: true, props: { dancing: true } },
  { name: 'talk', secs: 4, loop: true, props: { dancing: true, talking: true } },
  { name: 'groove', secs: 4, loop: true, props: { groove: GROOVE } },
  ...[...MOVES.filter((m) => m !== 'skate'), 'hey'].map((m) => ({
    name: m,
    secs: lenOf(m),
    calls: [['doAct', m, '']],
  })),
  ...SKATES.map(([name, tricks, bail]) => ({
    name,
    secs: plan(tricks, bail).len + 0.4,
    calls: [['doAct', 'skate', '', null, { tricks, bail }]],
  })),
  ...MOODS.map((m) => ({ name: `mood:${m}`, secs: lenOf(''), calls: [['doAct', '', m]] })),
  ...FALL_KINDS.map((k) => ({ name: `fall:${k}`, secs: 3.5, props: { dancing: true }, calls: [['fall', 1, 0, k]] })),
  { name: 'swap', secs: 10.2, calls: [['play', 'swap']] },
  { name: 'sing', secs: 4.6, props: { talking: true }, calls: [['singAt', 0, SONG]] },
  ...Object.keys(REACTIONS).map((id) => ({
    name: `poke:${id}`,
    secs: id === 'body' ? 0.5 : 1.2,
    calls: [['poke', id]],
  })),
];

const cacheRoot = (): string => join(CACHE_DIR, 'term');

// The face's drawing, the sequence and the clips as they are now
export function faceHash(): string {
  const h = createHash('sha1').update(JSON.stringify({ VERSION, CROP, SCALE, FPS, SPECS }));
  for (const f of readdirSync(FACE).sort()) h.update(f).update(readFileSync(join(FACE, f)));
  return h.update(readFileSync(SEQUENCE)).digest('hex').slice(0, 12);
}

// The frames as drawn for this face, null when they are not (yet)
export function loadClips(dir = join(cacheRoot(), faceHash())): Clips | null {
  let index: Record<string, { n: number; loop: boolean }>;
  try {
    index = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'));
  } catch {
    return null;
  }
  const loaded = new Map<string, Clip>();
  const size = WIDTH * HEIGHT * 4;
  return {
    width: WIDTH,
    height: HEIGHT,
    // read when first played: the start reads only the idle's file
    get(name) {
      const c = index[name];
      if (!c) return null;
      if (!loaded.has(name)) {
        const all = inflateRawSync(readFileSync(join(dir, `${name.replace(':', '-')}.z`)));
        loaded.set(name, {
          loop: c.loop,
          frames: Array.from({ length: c.n }, (_, i) => all.subarray(i * size, (i + 1) * size)),
        });
      }
      return loaded.get(name) ?? null;
    },
  };
}

// The sheet's crop shrunk to WIDTH x HEIGHT: each pixel the mean of its square, weighed by alpha
export function shrink(img: Image): Frame {
  const out = new Uint8Array(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 0; x < WIDTH; x++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let dy = 0; dy < SCALE; dy++)
        for (let dx = 0; dx < SCALE; dx++) {
          const sx = CROP.x + x * SCALE + dx,
            sy = CROP.y + y * SCALE + dy;
          if (sx >= img.width || sy >= img.height) continue;
          const i = (sy * img.width + sx) * 4,
            al = img.data[i + 3];
          r += img.data[i] * al;
          g += img.data[i + 1] * al;
          b += img.data[i + 2] * al;
          a += al;
        }
      const o = (y * WIDTH + x) * 4;
      if (a) out.set([r / a, g / a, b / a, a / (SCALE * SCALE)], o);
    }
  return out;
}

function qmlBinary(): string | null {
  if (process.env.QML_BIN) return process.env.QML_BIN;
  return ['/usr/lib64/qt6/bin/qml', '/usr/lib/qt6/bin/qml', '/usr/bin/qml6', '/usr/bin/qml'].find(existsSync) ?? null;
}
export const canDraw = (): boolean => qmlBinary() !== null;

function drawClip(qml: string, spec: Spec, dir: string): Promise<void> {
  const n = Math.max(1, Math.round(spec.secs * FPS));
  // a loop starts once his eases settled into it; each frame then runs the face's clocks 1/FPS on. No line boil:
  // at this size it would only rewrite his outline's cells every frame
  const frames = Array.from({ length: n }, (_, i) => ({ $run: i ? 1 / FPS : (spec.warm ?? (spec.loop ? 2 : 0)) }));
  const seq = { out: dir, name: 'f', settle: 40, props: { boil: 0, ...spec.props }, calls: spec.calls ?? [], frames };
  return new Promise((done, fail) => {
    const p = spawn(qml, [SEQUENCE, '--', pathToFileURL(join(FACE, 'Face.qml')).href, JSON.stringify(seq)], {
      env: { ...process.env, QT_QPA_PLATFORM: 'offscreen' },
      stdio: 'ignore',
    });
    p.on('error', fail).on('exit', (code) =>
      code === 0 ? done() : fail(new Error(`${spec.name}: qml exited ${code}`)),
    );
  });
}

// Draws every clip into the cache (bmo --frames, or in the background on a first run); false when it cannot
export async function buildClips(log: (s: string) => void = () => {}): Promise<boolean> {
  const qml = qmlBinary();
  if (!qml) return false;
  const dir = join(cacheRoot(), faceHash());
  if (existsSync(join(dir, 'index.json'))) return true;
  const part = `${dir}.part`;
  // another bmo draws them already (a part folder younger than two minutes)
  if (
    await stat(part).then(
      (s) => Date.now() - s.mtimeMs < 120000,
      () => false,
    )
  )
    return false;
  await rm(part, { recursive: true, force: true });
  await mkdir(part, { recursive: true });
  const index: Record<string, { n: number; loop: boolean }> = {};
  const todo = [...SPECS];
  // three Qt processes at a time
  await Promise.all(
    [0, 1, 2].map(async () => {
      for (let s = todo.shift(); s; s = todo.shift()) {
        const tmp = join(part, s.name.replace(':', '-'));
        await mkdir(tmp);
        await drawClip(qml, s, tmp);
        const pngs = readdirSync(tmp)
          .filter((f) => f.endsWith('.png'))
          .sort();
        const frames = await Promise.all(pngs.map(async (f) => shrink(decodePng(await readFile(join(tmp, f))))));
        await writeFile(`${tmp}.z`, deflateRawSync(Buffer.concat(frames)));
        await rm(tmp, { recursive: true });
        index[s.name] = { n: frames.length, loop: !!s.loop };
        log(s.name);
      }
    }),
  );
  await writeFile(join(part, 'index.json'), JSON.stringify(index));
  await rm(dir, { recursive: true, force: true });
  await rename(part, dir);
  // the frames of an older face go
  for (const old of readdirSync(cacheRoot()))
    if (old !== faceHash()) await rm(join(cacheRoot(), old), { recursive: true, force: true });
  return true;
}

// BMO's frames for the terminal: the face's own drawing (qml/face), drawn once headless by Qt (Sequence.qml) at
// FPS and 4/3 of the sheet's size, kept in ~/.cache/heybmo/term/<hash of the face>/: each frame as a 256-colour PNG
// of his crop (png/, quantize.ts; a frame that comes back is kept once), the picture a terminal with the kitty graphics protocol
// shows, and per clip two deflated files of RGBA dots for the cells of the others (octants, 2 x 4 dots a cell): L
// (6 px of the drawing a dot) and M (8 px). A change to the face's drawing changes the hash: drawn again.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { FALL_KINDS } from '../../../qml/face/acts.mjs';
import { ACT_LENGTHS, KEY_MOVES } from '../../../qml/face/moves.mjs';
import { REACTIONS } from '../../../qml/face/poses.mjs';
import { plan } from '../../../qml/face/skate.mjs';
import { decodePng, encodeIndexed, encodePng, type Image } from '../../../shared/png.ts';
import { MOODS, MOVES } from '../../../shared/protocol.ts';
import { CACHE_DIR } from '../config.ts';
import { facePicture, PICTURED_FACES } from './face-picture.ts';
import { quantize } from './quantize.ts';

const REPO = join(import.meta.dirname, '../../..');
const FACE = join(REPO, 'qml/face');
const SEQUENCE = join(REPO, 'test/render/Sequence.qml');
export const FPS = 12;
export const IDLE_FPS = 8;
// The face's 320 x 360 sheet drawn at 4/3 of its size (427 x 480), and the part he moves in: 336 x 480, sharp in
// a picture of 28 x 20 cells and about 17 MB of PNGs for every clip
const DRAW = 4 / 3;
const CROP = { x: Math.round(34 * DRAW), y: 0, w: 252 * DRAW, h: 360 * DRAW };
// The dots of the cells' frames: L is 28 x 20 cells of octants, M 21 x 15
export const DOTS = { L: { w: 56, h: 80 }, M: { w: 42, h: 60 } };
export const PICTURE = { w: CROP.w, h: CROP.h };
// a change to the clips or to the shrinking that the face's files do not show
const VERSION = 6;

// A frame: RGBA dots (DOTS.L or DOTS.M)
export type Frame = Uint8Array;
// png: each frame's picture (a path); m: the frames at M; fps: its frames a second
export type Clip = { frames: Frame[]; m: Frame[]; png: string[]; loop: boolean; fps: number };
// What the terminal plays: a clip by name, null while it is not drawn
export type Clips = { get(name: string): Clip | null };

// fps: the frames a second it is drawn and played at (FPS when not said)
type Spec = {
  name: string;
  secs: number;
  loop?: boolean;
  fps?: number;
  props?: object;
  calls?: unknown[][];
  warm?: number;
};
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
  // standing still needs fewer frames: 8 a second, the moving ones 12
  { name: 'idle', secs: 6, loop: true, fps: IDLE_FPS },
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
  const h = createHash('sha1').update(JSON.stringify({ VERSION, CROP, DOTS, FPS, SPECS }));
  for (const f of readdirSync(FACE).sort()) h.update(f).update(readFileSync(join(FACE, f)));
  return h.update(readFileSync(SEQUENCE)).digest('hex').slice(0, 12);
}

// A tiny real PNG for the start's question "do you read pictures from files?" (graphics.ts), next to the cache;
// null when it cannot be written
export function probeFile(): string | null {
  const file = join(CACHE_DIR, 'term-probe.png');
  try {
    if (!existsSync(file)) {
      mkdirSync(CACHE_DIR, { recursive: true });
      writeFileSync(file, encodePng({ width: 1, height: 1, data: new Uint8Array([0, 0, 0, 0]) }));
    }
    return file;
  } catch {
    return null;
  }
}

// The frames of this face are drawn
export const framesReady = (): boolean => existsSync(join(cacheRoot(), faceHash(), 'index.json'));

// The frames as drawn for this face, null when they are not (yet)
export function loadClips(dir = join(cacheRoot(), faceHash())): Clips | null {
  let index: Record<string, { n: number; loop: boolean; png: string[]; fps?: number }>;
  try {
    index = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'));
  } catch {
    return null;
  }
  const loaded = new Map<string, Clip>();
  const split = (file: string, n: number, d: { w: number; h: number }) => {
    const all = inflateRawSync(readFileSync(file));
    const size = d.w * d.h * 4;
    return Array.from({ length: n }, (_, i) => all.subarray(i * size, (i + 1) * size));
  };
  return {
    // read when first played: the start reads only the idle's files
    get(name) {
      const c = index[name];
      if (!c) return null;
      if (!loaded.has(name)) {
        const base = join(dir, name.replace(':', '-'));
        loaded.set(name, {
          loop: c.loop,
          fps: c.fps ?? FPS,
          frames: split(`${base}.z`, c.n, DOTS.L),
          m: split(`${base}-m.z`, c.n, DOTS.M),
          png: c.png.map((p) => join(dir, 'png', `${p}.png`)),
        });
      }
      return loaded.get(name) ?? null;
    },
  };
}

// The sheet's crop shrunk to w x h dots: each dot the mean of its square, weighed by alpha
export function shrink(img: Image, w: number, h: number): Frame {
  const out = new Uint8Array(w * h * 4);
  const sx = CROP.w / w;
  const sy = CROP.h / h;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let dy = 0; dy < sy; dy++)
        for (let dx = 0; dx < sx; dx++) {
          const px = CROP.x + Math.floor(x * sx) + dx,
            py = CROP.y + Math.floor(y * sy) + dy;
          if (px >= img.width || py >= img.height) continue;
          const i = (py * img.width + px) * 4,
            al = img.data[i + 3];
          r += img.data[i] * al;
          g += img.data[i + 1] * al;
          b += img.data[i + 2] * al;
          a += al;
        }
      const o = (y * w + x) * 4;
      if (a) out.set([r / a, g / a, b / a, a / (Math.ceil(sx) * Math.ceil(sy))], o);
    }
  return out;
}

// His crop of the sheet, as it is
export function crop(img: Image): Image {
  const data = new Uint8Array(CROP.w * CROP.h * 4);
  for (let y = 0; y < CROP.h && CROP.y + y < img.height; y++) {
    const from = ((CROP.y + y) * img.width + CROP.x) * 4;
    data.set(img.data.subarray(from, from + Math.min(CROP.w, img.width - CROP.x) * 4), y * CROP.w * 4);
  }
  return { width: CROP.w, height: CROP.h, data };
}

function qmlBinary(): string | null {
  if (process.env.QML_BIN) return process.env.QML_BIN;
  return ['/usr/lib64/qt6/bin/qml', '/usr/lib/qt6/bin/qml', '/usr/bin/qml6', '/usr/bin/qml'].find(existsSync) ?? null;
}
export const canDraw = (): boolean => qmlBinary() !== null;

function drawClip(qml: string, spec: Spec, dir: string): Promise<void> {
  const fps = spec.fps ?? FPS;
  const n = Math.max(1, Math.round(spec.secs * fps));
  // a loop starts once his eases settled into it; each frame then runs the face's clocks 1/fps on. No line boil:
  // at this size it would only rewrite his outline's cells every frame
  const frames = Array.from({ length: n }, (_, i) => ({ $run: i ? 1 / fps : (spec.warm ?? (spec.loop ? 2 : 0)) }));
  const seq = {
    out: dir,
    name: 'f',
    settle: 40,
    size: [Math.round(320 * DRAW), 360 * DRAW],
    props: { boil: 0, ...spec.props },
    calls: spec.calls ?? [],
    frames,
  };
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
  // the stacked layout's small faces too (face-picture.ts), kept on disk: about 110 ms each, drawn once
  for (const f of PICTURED_FACES) facePicture(f);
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
  const index: Record<string, { n: number; loop: boolean; png: string[]; fps: number }> = {};
  const todo = [...SPECS];
  await mkdir(join(part, 'png'));
  // two Qt processes at a time (each holds a few hundred MB while it draws)
  await Promise.all(
    [0, 1].map(async () => {
      for (let s = todo.shift(); s; s = todo.shift()) {
        const tmp = join(part, s.name.replace(':', '-'));
        await mkdir(tmp);
        await drawClip(qml, s, tmp);
        const pngs = readdirSync(tmp)
          .filter((f) => f.endsWith('.png'))
          .sort();
        const L: Frame[] = [];
        const M: Frame[] = [];
        const names: string[] = [];
        for (const f of pngs) {
          const img = decodePng(await readFile(join(tmp, f)));
          L.push(shrink(img, DOTS.L.w, DOTS.L.h));
          M.push(shrink(img, DOTS.M.w, DOTS.M.h));
          const picture = crop(img);
          const name = createHash('sha1').update(picture.data).digest('hex').slice(0, 16);
          const file = join(part, 'png', `${name}.png`);
          if (!existsSync(file)) {
            const { index, palette } = quantize(picture);
            await writeFile(file, encodeIndexed(picture.width, picture.height, index, palette));
          }
          names.push(name);
        }
        await writeFile(`${tmp}.z`, deflateRawSync(Buffer.concat(L)));
        await writeFile(`${tmp}-m.z`, deflateRawSync(Buffer.concat(M)));
        await rm(tmp, { recursive: true });
        index[s.name] = { n: L.length, loop: !!s.loop, png: names, fps: s.fps ?? FPS };
        log(s.name);
      }
    }),
  );
  await writeFile(join(part, 'index.json'), JSON.stringify(index));
  await rm(dir, { recursive: true, force: true });
  await rename(part, dir);
  const root = cacheRoot();
  const entries = readdirSync(root).map((name) => ({ name, at: statSync(join(root, name)).mtimeMs }));
  for (const old of staleCaches(entries, faceHash())) await rm(join(root, old), { recursive: true, force: true });
  return true;
}

// The cache folders to delete once a face is drawn: finished ones older than the two newest (this face's and one
// more: another checkout's, so two bmo of two branches do not wipe each other), and drawings left for an hour. A
// folder being drawn (.part) is never one.
export function staleCaches(entries: { name: string; at: number }[], current: string, now = Date.now()): string[] {
  const done = entries.filter((e) => !e.name.endsWith('.part') && e.name !== current).sort((a, b) => b.at - a.at);
  const left = entries.filter((e) => e.name.endsWith('.part') && now - e.at > 3600000);
  return [...done.slice(1), ...left].map((e) => e.name);
}

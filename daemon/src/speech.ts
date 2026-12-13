// BMO's voice: a speech worker turns each sentence into sound and mouth timings, pw-play plays an utterance's
// sentences one after the other at the system's volume, and each sentence's mouth shapes go out to the face, timed
// to when its sound starts. stop() silences him at once: the player is killed, the worker drops what waits, the
// face goes back to rest. Two workers speak the same protocol: Piper (speech-worker.py, light) and the expressive
// voice (speech-expressive.py, Chatterbox), picked by Settings › Voice engine and the PC each time one starts. A
// worker loads on use and is unloaded after 10 minutes without a word, which frees the expressive one's VRAM.
import { type ChildProcessByStdio, execFileSync, spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import type { ExpressiveVoice, ServerEvent, VoiceEngine } from '../../shared/protocol.ts';
import { DATA_DIR } from './config.ts';
import { cudaEnv } from './install/prefill.ts';
import { measure } from './latency.ts';
import { type SpokenMood, speakable } from './say-block.ts';
import { type Song, singEvent, sungShapes } from './sing.ts';
import { envelope, type Phoneme, visemes } from './visemes.ts';

// The venv's python (scripts/install-voice.sh), the worker it runs and the voice it loads
export const PIPER = process.env.BMO_PIPER || join(DATA_DIR, 'piper/bin/python');
const WORKER = join(import.meta.dirname, 'speech-worker.py');
const MODEL = process.env.BMO_VOICE_MODEL || join(import.meta.dirname, '../../assets/voice/bmo.onnx');
// The expressive voice's venv, weights and voice prompt (venv/, hf/, ref.wav, rvc/), big: symlinks into the voice
// lab for now, an installer later
export const EXPRESSIVE = process.env.BMO_EXPRESSIVE || join(DATA_DIR, 'expressive');
export const EXPRESSIVE_WORKER = join(import.meta.dirname, 'speech-expressive.py');
// A voice not used this long is unloaded (the expressive one holds 3 to 4.3 GB of VRAM)
const IDLE_MS = Number(process.env.BMO_VOICE_IDLE_MS) || 10 * 60_000;
// Auto leaves the GPU alone below this much free VRAM (what the voice holds, and a margin): a game or a model
// already uses it. A hybrid holds M3 alone: fish-speech only made its takes, once. Short of it for its voice, Auto
// takes the fast one (Chatterbox Nano) when that fits
export const AUTO_FREE_MB: Record<ExpressiveVoice, number> = {
  'hybrid-bmo': 4500,
  'hybrid-fish': 4500,
  m3: 4500,
  fish: 3000,
  fast: 3500,
};
// From a write to pw-play to the sound being heard: pw-play's own part (its 20 ms buffer; started on a recorded line,
// it takes as long to play its first sound), then what the output holds, asked of PipeWire (latency.ts): 10 ms on
// a wired output, which makes the 30 ms measured there (a second of silence written is played within 10 ms of a
// second; a 630 ms clip in 650 ms), and the default until PipeWire answers. BMO_VOICE_LATENCY_MS: the whole, fixed
const PLAYER_MS = 20;
const LATENCY_MS = 30;
const FIXED_MS = Number(process.env.BMO_VOICE_LATENCY_MS);
// His mouth is ahead of his voice (lipsync.mjs): when nothing plays, a sentence's sound waits this long, behind
// silence, so its first shapes reach the face in time
const HEAD_MS = 50;
// Tests and silent checks: a stream volume (0 is silent) and a target node (a null sink)
const VOLUME = process.env.BMO_VOICE_VOLUME;
const TARGET = process.env.BMO_VOICE_TARGET;
// Lines BMO says from a recording instead of Piper, so they keep an intonation of their own (assets/voice)
const CLIPS_DIR = process.env.BMO_VOICE_CLIPS || join(import.meta.dirname, '../../assets/voice');
export const CLIPS: Record<string, string> = {
  'Hey!': 'hey.wav',
  'Feeling needy, huh?': 'rizz.wav',
  'BMO is so warm!': 'warm.wav',
};
// What Piper is given for a line it says wrong as written, when the line's recording cannot play: run together,
// "needy, huh?" often comes out "needy health?" (whisper heard it in 11 takes of 30; with the pause, in none of 50)
export const PIPER_SAYS: Record<string, string> = { 'Feeling needy, huh?': 'Feeling needy... huh?' };

type Worker = ChildProcessByStdio<Writable, Readable, null>;
type Player = ChildProcessByStdio<Writable, null, null>;
type Utterance = {
  id: string;
  // a reply, or a line of a gag or a fall (which never cuts a reply)
  kind: 'reply' | 'line';
  player: Player | null;
  // texts sent to the worker and not done yet; ended: no more will come
  waiting: number;
  ended: boolean;
  // when the sound written so far ends (ms since the epoch)
  playEnd: number;
};

export function voiceReady(): boolean {
  return existsSync(PIPER);
}

export type Engine = 'light' | 'expressive';
// What the engine choice knows of the PC; freeMb asks the GPU (slow: only when it matters)
export type Machine = { installed: boolean; cuda: boolean; battery: boolean; freeMb: () => number };

// Settings › Voice engine to the engine a worker starts with: the expressive voice needs its files, a CUDA GPU and
// AC power, and Auto also enough free VRAM; anything missing gives the light voice, silently
export function pickEngine(setting: VoiceEngine, m: Machine, voice: ExpressiveVoice = 'hybrid-fish'): Engine {
  if (setting === 'light' || !m.installed || !m.cuda || m.battery) return 'light';
  return setting === 'expressive' || m.freeMb() >= AUTO_FREE_MB[voice] ? 'expressive' : 'light';
}

// On battery: a battery of the PC's own is discharging (a mouse's battery has scope Device; a desktop has none)
export function onBattery(dir = '/sys/class/power_supply'): boolean {
  const read = (n: string, f: string) => {
    try {
      return readFileSync(join(dir, n, f), 'utf8').trim();
    } catch {
      return '';
    }
  };
  try {
    return readdirSync(dir).some(
      (n) => read(n, 'type') === 'Battery' && read(n, 'scope') !== 'Device' && read(n, 'status') === 'Discharging',
    );
  } catch {
    return false;
  }
}

// the files each expressive voice needs (fish-speech runs in a venv of its own, the checks in the main one); a
// hybrid needs fish-speech (and RVC for bmo.onnx's timbre) only until its interjection takes are made
const FISH = ['fish/venv/bin/python', 'fish/checkpoint', 'fish/fish.wav', 'fish/fish.txt'];
const RVC = ['rvc/venv/bin/python', 'rvc/applio', 'rvc/bmo.pth', 'rvc/bmo.index'];
const FILES: Record<ExpressiveVoice, [string[], string[]]> = {
  'hybrid-bmo': [
    ['venv/bin/python', 'hf', 'ref.wav'],
    [...FISH, ...RVC],
  ],
  'hybrid-fish': [['venv/bin/python', 'hf', 'fish/fish.wav'], FISH],
  m3: [['venv/bin/python', 'hf', 'ref.wav'], []],
  fish: [['venv/bin/python', 'hf', ...FISH], []],
  fast: [['venv/bin/python', 'hf/hub/models--ResembleAI--chatterbox-nano', 'fish/fish.wav'], FISH],
};
const has = (fs: string[]) => fs.every((f) => existsSync(join(EXPRESSIVE, f)));

export function machine(voice: ExpressiveVoice = 'hybrid-fish'): Machine {
  const [run, make] = FILES[voice];
  return {
    // the fast voice replays the Fish hybrid's takes
    installed: has(run) && (has([`cache/${voice === 'fast' ? 'hybrid-fish' : voice}/done`]) || has(make)),
    cuda: existsSync('/proc/driver/nvidia/gpus'),
    battery: onBattery(),
    freeMb: () => {
      try {
        const out = execFileSync('nvidia-smi', ['--query-gpu=memory.free', '--format=csv,noheader,nounits'], {
          encoding: 'utf8',
          timeout: 3000,
        });
        return Number(out.split('\n')[0]) || 0;
      } catch {
        return 0;
      }
    },
  };
}

// The expressive worker's environment (the cache's prefill loads it too, install/prefill.ts). The GPU code CUDA's driver
// prepares for M3 (~0.5 GB, ~15 s of a load) goes to the voice's own cache: in the shared ~/.nv one (1 GiB) every CUDA
// program pushes some of it out. A load writes only a third to half of what it prepares (whatever the size, the lock,
// lazy or eager loading), hence the prefill
export function expressiveEnv(voice: ExpressiveVoice): NodeJS.ProcessEnv {
  return {
    ...process.env,
    BMO_EXPRESSIVE: EXPRESSIVE,
    BMO_VOICE_EXPRESSIVE: voice,
    BMO_PIPER: PIPER,
    BMO_VOICE_MODEL: MODEL,
    ...cudaEnv(),
  };
}

export class Speaker {
  private worker: Worker | null = null;
  // the engine the worker runs; Settings › Voice engine; the expressive voice died on its own (light until the
  // setting changes); the idle clock
  private engine: Engine = 'light';
  private setting: VoiceEngine = 'auto';
  private voice: ExpressiveVoice = 'hybrid-fish';
  private broken = false;
  private idle: ReturnType<typeof setTimeout> | null = null;
  private readonly machine: (voice: ExpressiveVoice) => Machine;
  private readonly idleMs: number;
  private sr = 22050;
  private ready = false;
  // texts written before the worker was ready
  private early: string[] = [];
  private now: Utterance | null = null;
  private count = 0;
  private failed = false;
  // a song asked for while a reply is said: it starts once the reply ends
  private queued: (() => void) | null = null;
  // from a write to pw-play to the sound being heard, ms
  private latency = FIXED_MS || LATENCY_MS;
  private readonly broadcast: (ev: ServerEvent) => void;

  constructor(
    broadcast: (ev: ServerEvent) => void,
    o: { machine?: (voice: ExpressiveVoice) => Machine; idleMs?: number } = {},
  ) {
    this.broadcast = broadcast;
    this.machine = o.machine ?? machine;
    this.idleMs = o.idleMs ?? IDLE_MS;
    this.tune();
  }

  // The output's latency, asked again as he starts to speak: the answer comes before his first sound is ready, and
  // serves a recorded line, which starts at once, the next time. shortcut: a Bluetooth output that has not played
  // since it connected may report nothing yet, so the first thing said on it is timed as on a wired one
  private tune(): void {
    if (!FIXED_MS)
      measure(TARGET, (ms) => {
        this.latency = PLAYER_MS + ms;
      });
  }

  // He has said it all. The output still holds the end of the sound (a Bluetooth one, 0.2 s): his mouth goes on
  // until it is heard, unless he speaks again
  private over(): void {
    const held = this.latency - LATENCY_MS;
    if (held < 20) this.broadcast({ type: 'speaking', on: false });
    else
      setTimeout(() => {
        if (!this.now) this.broadcast({ type: 'speaking', on: false });
      }, held);
  }

  // the worker running now: its engine, or null
  get loaded(): Engine | null {
    return this.worker ? this.engine : null;
  }

  // Settings › Voice engine: a worker that runs is replaced now if he is quiet, else at his next words
  // Settings › Voice engine and Expressive voice
  setEngine(v: VoiceEngine, voice: ExpressiveVoice = this.voice): void {
    if (v === this.setting && voice === this.voice) return;
    this.setting = v;
    this.voice = voice;
    this.broken = false;
    if (this.worker && !this.now) {
      this.kill();
      this.warm();
    }
  }

  get speaking(): boolean {
    return !!this.now;
  }
  get speakingReply(): boolean {
    return this.now?.kind === 'reply';
  }

  // loads the voice ahead, so the first sentence is not late: a use, which starts the idle clock again. The engine
  // is picked when a worker starts; on battery the expressive one makes way at once (never mid-sentence)
  warm(): void {
    if (!voiceReady()) return;
    if (this.worker && this.engine === 'expressive' && !this.now && this.machine(this.voice).battery) this.kill();
    if (!this.worker) {
      const [engine, voice] = this.broken ? ['light' as const, this.voice] : this.pick();
      this.start(engine, voice);
    }
    this.touch();
  }

  // the engine and the voice a worker starts with: Auto, short of VRAM only for its voice, takes the fast one if
  // that fits
  private pick(): [Engine, ExpressiveVoice] {
    const m = this.machine(this.voice);
    const engine = pickEngine(this.setting, m, this.voice);
    const vram = engine === 'light' && this.setting === 'auto' && m.installed && m.cuda && !m.battery;
    if (vram && this.voice !== 'fast' && pickEngine('auto', this.machine('fast'), 'fast') === 'expressive')
      return ['expressive', 'fast'];
    return [engine, this.voice];
  }

  // a new utterance, after the one speaking is stopped; its id for add() and end()
  begin(kind: 'reply' | 'line'): string {
    this.stop();
    this.warm();
    const id = `u${++this.count}`;
    this.now = { id, kind, player: this.play(), waiting: 0, ended: false, playEnd: 0 };
    return id;
  }

  // mood: the block's (the expressive voice follows it, Piper does not)
  add(id: string, sentence: string, mood?: SpokenMood): void {
    const u = this.now;
    const text = speakable(sentence);
    if (!u || u.id !== id || !text || !this.worker) return;
    u.waiting++;
    // a reply waits for the expressive voice still loading; a line (a fall, a gag) goes at once
    this.send({ type: 'say', id, text, ...(mood ? { mood } : {}), ...(u.kind === 'line' ? { now: true } : {}) });
  }

  // no more sentences: the player ends once it played what it has
  end(id: string): void {
    const u = this.now;
    if (!u || u.id !== id) return;
    u.ended = true;
    this.finishIfDone(u);
  }

  // a line of a gag or a fall, unless a reply is being said
  line(text: string): void {
    if (this.speakingReply || !voiceReady()) return;
    const clip = CLIPS[text] && join(CLIPS_DIR, CLIPS[text]);
    if (clip && existsSync(clip)) {
      this.clip(clip);
      return;
    }
    const id = this.begin('line');
    this.add(id, (this.engine === 'light' && PIPER_SAYS[text]) || text);
    this.end(id);
  }

  // a song (sing.ts): its take played as a recorded line is (stop() cuts it), its mouth and the face's act sent as it
  // starts. bmo_sing comes after the reply's <say> block: a reply being said ends first
  sing(file: string, song: Song): void {
    if (this.speakingReply) {
      this.queued = () => this.sing(file, song);
      return;
    }
    const at = Date.now() + this.latency;
    this.clip(file);
    this.broadcast(singEvent(song, at));
    this.broadcast({ type: 'mouth', at, shapes: sungShapes(song), len: song.len });
  }

  // the song waiting for the reply's end, now that it ended
  private next(): void {
    const q = this.queued;
    this.queued = null;
    q?.();
  }

  stop(): void {
    const u = this.now;
    this.now = null;
    this.early = [];
    this.queued = null;
    if (!u) return;
    u.player?.kill('SIGKILL');
    this.send({ type: 'cancel' });
    this.broadcast({ type: 'speaking', on: false });
  }

  close(): void {
    this.stop();
    if (this.idle) clearTimeout(this.idle);
    this.kill();
  }

  private start(engine: Engine, voice = this.voice): void {
    const w =
      engine === 'expressive'
        ? spawn(join(EXPRESSIVE, 'venv/bin/python'), [EXPRESSIVE_WORKER], {
            env: expressiveEnv(voice),
            stdio: ['pipe', 'pipe', 'inherit'],
          })
        : spawn(PIPER, [WORKER], {
            env: { ...process.env, BMO_VOICE_MODEL: MODEL },
            stdio: ['pipe', 'pipe', 'inherit'],
          });
    this.worker = w;
    this.engine = engine;
    this.ready = false;
    w.stdin.on('error', () => {});
    const gone = () => {
      if (this.worker !== w) return; // unloaded on purpose
      this.worker = null;
      if (engine === 'expressive' && !this.ready) {
        // the expressive voice could not start: the light one says what waited, silently
        this.broken = true;
        this.start('light');
        return;
      }
      this.ready = false;
      if (engine === 'expressive') this.broken = true;
      this.stop();
    };
    w.on('error', (e) => {
      if (!this.failed) console.error(`bmo voice: ${e.message}`);
      this.failed = true;
      gone();
    });
    w.on('exit', gone);
    createInterface({ input: w.stdout }).on('line', (line) => this.read(line));
  }

  private kill(): void {
    const w = this.worker;
    this.worker = null;
    this.ready = false;
    w?.kill();
  }

  // a voice not used for idleMs is unloaded (not while he speaks); the next use loads it again
  private touch(): void {
    if (this.idle) clearTimeout(this.idle);
    this.idle = setTimeout(() => {
      this.idle = null;
      if (this.now) this.touch();
      else this.kill();
    }, this.idleMs);
    this.idle.unref();
  }

  private send(m: object): void {
    const line = `${JSON.stringify(m)}\n`;
    if (!this.worker) return;
    if (this.ready) this.worker.stdin.write(line);
    else if ((m as { type: string }).type === 'say') this.early.push(line);
  }

  // a recorded line, played like a said one: stop() cuts it, a reply cuts it, its end clears speaking
  private clip(file: string): void {
    this.stop();
    const args = ['--media-role', 'Assistant', '-P', '{ media.name = "BMO speaks" }'];
    if (VOLUME) args.push('--volume', VOLUME);
    if (TARGET) args.push('--target', TARGET);
    const p = spawn('pw-play', [...args, file], { stdio: ['pipe', 'ignore', 'ignore'] });
    p.stdin.on('error', () => {});
    p.on('error', (e) => console.error(`bmo voice: pw-play ${e.message}`));
    const u: Utterance = { id: `u${++this.count}`, kind: 'line', player: p, waiting: 0, ended: true, playEnd: 1 };
    this.now = u;
    this.tune();
    this.broadcast({ type: 'speaking', on: true });
    // the clip's mouth: its phonemes, timed on the recording itself, shipped beside it (<clip>.json,
    // scripts/mouth-marks.py), and its loudness (s16 mono)
    // a song (.flac) has none: sing() sends its own mouth
    if (file.endsWith('.wav'))
      try {
        const { marks } = JSON.parse(readFileSync(file.replace(/\.wav$/, '.json'), 'utf8'));
        const wav = readFileSync(file);
        const pcm = wav.subarray(wav.indexOf('data') + 8);
        const sr = wav.readUInt32LE(24);
        const len = Math.round((pcm.length / 2 / sr) * 1000);
        this.broadcast({
          type: 'mouth',
          at: Date.now() + this.latency,
          shapes: visemes(marks, envelope(pcm, sr)),
          len,
        });
      } catch {
        // a clip without marks: his mouth stays as it is
      }
    p.on('exit', () => {
      if (this.now !== u) return;
      this.now = null;
      this.over();
    });
  }

  private play(): Player | null {
    if (!voiceReady()) return null;
    this.tune();
    const args = ['--raw', '--rate', String(this.sr), '--channels', '1', '--format', 's16', '--latency', '20ms'];
    args.push('--media-role', 'Assistant', '-P', '{ media.name = "BMO speaks" }');
    if (VOLUME) args.push('--volume', VOLUME);
    if (TARGET) args.push('--target', TARGET);
    const p = spawn('pw-play', [...args, '-'], { stdio: ['pipe', 'ignore', 'ignore'] });
    p.stdin.on('error', () => {}); // EPIPE after a kill
    p.on('error', (e) => console.error(`bmo voice: pw-play ${e.message}`));
    p.on('exit', () => {
      const u = this.now;
      if (u?.player !== p) return;
      this.now = null;
      this.over();
      this.next();
    });
    return p;
  }

  private read(line: string): void {
    // biome-ignore lint/suspicious/noExplicitAny: the worker's JSON lines, read field by field
    let m: any;
    try {
      m = JSON.parse(line);
    } catch {
      return;
    }
    if (m.type === 'ready') {
      this.ready = true;
      if (m.sr !== this.sr && this.now?.player && !this.now.playEnd) {
        // the voice has another rate than guessed: a raw player started at the old one is replaced before it played
        // (a clip, playEnd 1, plays its file at its own rate)
        this.sr = m.sr;
        this.now.player.kill('SIGKILL');
        this.now.player = this.play();
      }
      this.sr = m.sr;
      for (const l of this.early.splice(0)) this.worker?.stdin.write(l);
      return;
    }
    const u = this.now;
    if (!u || m.id !== u.id) return;
    if (m.type === 'chunk') this.chunk(u, Buffer.from(String(m.pcm), 'base64'), m.phonemes ?? [], m.mood);
    else if (m.type === 'done') {
      u.waiting--;
      this.finishIfDone(u);
    }
  }

  private chunk(u: Utterance, pcm: Buffer, phonemes: Phoneme[], mood?: string): void {
    if (!u.player || !pcm.length) return;
    const first = !u.playEnd;
    // nothing plays (his first words, or the voice was slower than he speaks): the sound waits for the mouth
    const dry = Date.now() + this.latency > u.playEnd;
    if (dry) u.player.stdin.write(Buffer.alloc(Math.round((this.sr * HEAD_MS) / 1000) * 2));
    const at = dry ? Date.now() + this.latency + HEAD_MS : u.playEnd;
    const len = Math.round((pcm.length / 2 / this.sr) * 1000);
    u.player.stdin.write(pcm);
    u.playEnd = at + len;
    if (first) this.broadcast({ type: 'speaking', on: true });
    const shapes = visemes(phonemes, envelope(pcm, this.sr));
    this.broadcast({ type: 'mouth', at, shapes, len, ...(mood ? { mood } : {}) });
  }

  private finishIfDone(u: Utterance): void {
    if (!u.ended || u.waiting > 0) return;
    if (u.player && u.playEnd) u.player.stdin.end();
    else {
      // nothing was said (an empty block, or no voice): no player to wait for
      u.player?.kill('SIGKILL');
      if (this.now === u) {
        this.now = null;
        this.broadcast({ type: 'speaking', on: false });
        this.next();
      }
    }
  }
}

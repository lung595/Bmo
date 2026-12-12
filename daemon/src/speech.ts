// BMO's voice: Piper (speech-worker.py, spawned once and kept warm) turns each sentence into sound and phoneme
// timings, pw-play plays an utterance's sentences one after the other at the system's volume, and each
// sentence's mouth shapes go out to the face, timed to when its sound starts. stop() silences him at once: the
// player is killed, the worker drops what waits, the face goes back to rest.
import { type ChildProcessByStdio, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import type { ServerEvent } from '../../shared/protocol.ts';
import { speakable } from './say-block.ts';
import { type Phoneme, visemes } from './visemes.ts';

// The venv's python (scripts/install-voice.sh), the worker it runs and the voice it loads
export const PIPER = process.env.BMO_PIPER || join(homedir(), '.local/share/heybmo/piper/bin/python');
const WORKER = join(import.meta.dirname, 'speech-worker.py');
const MODEL = process.env.BMO_VOICE_MODEL || join(import.meta.dirname, '../../assets/voice/bmo.onnx');
// From a write to pw-play to the sound leaving the speakers, about: its 20 ms buffer and the graph's quantum
const LATENCY_MS = Number(process.env.BMO_VOICE_LATENCY_MS) || 60;
// Tests and silent checks: a stream volume (0 is silent) and a target node (a null sink)
const VOLUME = process.env.BMO_VOICE_VOLUME;
const TARGET = process.env.BMO_VOICE_TARGET;
// Lines BMO says from a recording instead of Piper, so they keep an intonation of their own (assets/voice)
const CLIPS_DIR = process.env.BMO_VOICE_CLIPS || join(import.meta.dirname, '../../assets/voice');
export const CLIPS: Record<string, string> = { 'Hey!': 'hey.wav' };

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

export class Speaker {
  private worker: Worker | null = null;
  private sr = 22050;
  private ready = false;
  // texts written before the worker was ready
  private early: string[] = [];
  private now: Utterance | null = null;
  private count = 0;
  private failed = false;
  private readonly broadcast: (ev: ServerEvent) => void;

  constructor(broadcast: (ev: ServerEvent) => void) {
    this.broadcast = broadcast;
  }

  get speaking(): boolean {
    return !!this.now;
  }
  get speakingReply(): boolean {
    return this.now?.kind === 'reply';
  }

  // loads the voice ahead, so the first sentence is not late
  warm(): void {
    if (this.worker || !voiceReady()) return;
    const w = spawn(PIPER, [WORKER], {
      env: { ...process.env, BMO_VOICE_MODEL: MODEL },
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    this.worker = w;
    this.ready = false;
    w.stdin.on('error', () => {});
    w.on('error', (e) => {
      if (!this.failed) console.error(`bmo voice: ${e.message}`);
      this.failed = true;
    });
    w.on('exit', () => {
      if (this.worker !== w) return;
      this.worker = null;
      this.ready = false;
      this.stop();
    });
    createInterface({ input: w.stdout }).on('line', (line) => this.read(line));
  }

  // a new utterance, after the one speaking is stopped; its id for add() and end()
  begin(kind: 'reply' | 'line'): string {
    this.stop();
    this.warm();
    const id = `u${++this.count}`;
    this.now = { id, kind, player: this.play(), waiting: 0, ended: false, playEnd: 0 };
    return id;
  }

  add(id: string, sentence: string): void {
    const u = this.now;
    const text = speakable(sentence);
    if (!u || u.id !== id || !text || !this.worker) return;
    u.waiting++;
    this.send({ type: 'say', id, text });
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
    if (CLIPS[text]) {
      this.clip(join(CLIPS_DIR, CLIPS[text]));
      return;
    }
    const id = this.begin('line');
    this.add(id, text);
    this.end(id);
  }

  stop(): void {
    const u = this.now;
    this.now = null;
    this.early = [];
    if (!u) return;
    u.player?.kill('SIGKILL');
    this.send({ type: 'cancel' });
    this.broadcast({ type: 'speaking', on: false });
  }

  close(): void {
    this.stop();
    this.worker?.kill();
    this.worker = null;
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
    this.broadcast({ type: 'speaking', on: true });
    p.on('exit', () => {
      if (this.now !== u) return;
      this.now = null;
      this.broadcast({ type: 'speaking', on: false });
    });
  }

  private play(): Player | null {
    if (!voiceReady()) return null;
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
      this.broadcast({ type: 'speaking', on: false });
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
      if (m.sr !== this.sr && this.now?.player) {
        // the voice has another rate than guessed: a player started at the old one is replaced before it played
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
    if (m.type === 'chunk') this.chunk(u, Buffer.from(String(m.pcm), 'base64'), m.phonemes ?? []);
    else if (m.type === 'done') {
      u.waiting--;
      this.finishIfDone(u);
    }
  }

  private chunk(u: Utterance, pcm: Buffer, phonemes: Phoneme[]): void {
    if (!u.player || !pcm.length) return;
    const first = !u.playEnd;
    const at = Math.max(Date.now() + LATENCY_MS, u.playEnd);
    const len = Math.round((pcm.length / 2 / this.sr) * 1000);
    u.player.stdin.write(pcm);
    u.playEnd = at + len;
    if (first) this.broadcast({ type: 'speaking', on: true });
    this.broadcast({ type: 'mouth', at, shapes: visemes(phonemes), len });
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
      }
    }
  }
}

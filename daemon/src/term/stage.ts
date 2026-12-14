// What BMO does in the terminal, frame by frame: a loop for his state (idle, busy while he works, talk while his
// words come, groove while he dances to music) and, over it, the clips the daemon's events ask for (a move, a mood,
// a gag, a song) or the chat's commands (a fall, the swap, a poke), one after the other.
import type { Clip, Clips } from './frames.ts';

// A frame to show: a clip's i-th
export type Shot = { clip: Clip; i: number };

// How long his mouth goes on after a piece of his reply came
const TALK_MS = 400;

export class Stage {
  busy = false;
  groove = false;
  talkUntil = 0;
  private queue: string[] = [];
  private once: { clip: Clip; i: number } | null = null;
  private loop = 0;
  readonly clips: Clips;

  constructor(clips: Clips) {
    this.clips = clips;
  }

  // A clip played once (times in a row), after the ones queued; false when it is not drawn
  play(name: string, times = 1): boolean {
    if (!this.clips.get(name)) return false;
    for (let i = 0; i < times; i++) this.queue.push(name);
    return true;
  }

  // a clip plays or waits
  get acting(): boolean {
    return !!this.once || this.queue.length > 0;
  }

  // The daemon's events that move him: bmo_act (a move, a mood, a skate trick), the hey and rizz gags, a song,
  // his voice's mouth
  hear(ev: Record<string, unknown>, now = Date.now()): void {
    if (ev.type === 'delta' || ev.type === 'replace') this.talkUntil = now + TALK_MS;
    else if (ev.type === 'mouth') this.talkUntil = Math.max(this.talkUntil, Number(ev.at) + Number(ev.len));
    else if (ev.type === 'hey' || ev.type === 'rizz' || ev.type === 'sing') this.play(ev.type);
    else if (ev.type === 'act') {
      const tricks = Array.isArray(ev.tricks) ? ev.tricks : [];
      const name =
        ev.move === 'skate'
          ? tricks.length === 1 && this.clips.get(`skate:${tricks[0]}`)
            ? `skate:${tricks[0]}`
            : 'skate'
          : String(ev.move || (ev.mood ? `mood:${ev.mood}` : ''));
      if (name) this.play(name, Math.max(1, Math.min(5, Number(ev.times) || 1)));
    }
  }

  // what plays now: talk while his words come, busy while he works, groove to music, else idle
  get state(): string {
    return this.once
      ? 'act'
      : Date.now() < this.talkUntil
        ? 'talk'
        : this.busy
          ? 'busy'
          : this.groove
            ? 'groove'
            : 'idle';
  }

  // The next frame
  next(now = Date.now()): Shot {
    if (!this.once && this.queue.length)
      this.once = { clip: this.clips.get(this.queue.shift() as string) as Clip, i: 0 };
    if (this.once) {
      const shot = { clip: this.once.clip, i: this.once.i++ };
      if (this.once.i >= this.once.clip.frames.length) this.once = null;
      return shot;
    }
    const name = now < this.talkUntil ? 'talk' : this.busy ? 'busy' : this.groove ? 'groove' : 'idle';
    const clip = this.clips.get(name) ?? (this.clips.get('idle') as Clip);
    return { clip, i: this.loop++ % clip.frames.length };
  }

  // His still frame: the idle's first (at rest, or while a card waits)
  still(): Shot {
    return { clip: this.clips.get('idle') as Clip, i: 0 };
  }

  // the moves queued and playing are dropped (a card came: he waits with you)
  stop(): void {
    this.queue = [];
    this.once = null;
  }
}

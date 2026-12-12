// Space held in the chat: record, stream the level and the mic warnings, then hand back the text for review.
import type { ServerEvent } from '../../shared/protocol.ts';
import { Mic, transcribe, type Warn } from './voice.ts';

export class Dictation {
  private readonly mic = new Mic();
  private lang = 'fr';
  private warned: Warn = null;
  private readonly broadcast: (ev: ServerEvent) => void;

  constructor(broadcast: (ev: ServerEvent) => void) {
    this.broadcast = broadcast;
  }

  handle(m: Record<string, unknown>): void {
    if (m.cancel) {
      this.mic.cancel();
      this.broadcast({ type: 'listen', on: false });
    } else if (m.on) this.start(m.lang);
    else this.finish();
  }

  cancel(): void {
    this.mic.cancel();
  }

  private start(lang: unknown): void {
    if (this.mic.on) return;
    if (typeof lang === 'string') this.lang = lang;
    this.warned = null;
    this.broadcast({ type: 'warn', warn: null });
    this.mic.start(
      (l, w) => {
        this.broadcast({ type: 'level', rms: +l.rms.toFixed(4), peak: +l.peak.toFixed(4) });
        this.warn(w);
      },
      (message) => {
        this.broadcast({ type: 'listen', on: false });
        this.broadcast({ type: 'error', message });
      },
    );
    this.broadcast({ type: 'listen', on: true });
  }

  private finish(): void {
    if (!this.mic.on) return;
    this.mic
      .stop()
      .then((pcm) => {
        this.broadcast({ type: 'listen', on: false });
        this.warn(this.mic.judge.end());
        return transcribe(pcm, this.lang);
      })
      .then(
        (text) => this.broadcast({ type: 'heard', text }),
        (e) => this.broadcast({ type: 'error', message: e.message }),
      );
  }

  private warn(w: Warn): void {
    if (w === this.warned) return;
    this.warned = w;
    this.broadcast({ type: 'warn', warn: w });
  }
}

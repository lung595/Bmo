// `bmo "…"` in a terminal: the chat's live block without the input bar (app.ts). BMO plays while he answers, a
// card is answered with y / n / a, and at the end the block goes and the exchange stays as text. Resolves the exit
// code: 0 once the reply is done, 1 when it failed, 130 on Ctrl+C.
import type { Socket } from 'node:net';
import { App, type Options, type Term } from './app.ts';
import type { Clips } from './frames.ts';

export type { Term };

export const askLive = (text: string, sock: Socket, term: Term, clips: Clips | null, opts: Options): Promise<number> =>
  new App(sock, term, clips, { ...opts, oneShot: text }).run();

// `bmo` alone: the terminal chat (app.ts), the Island's conversation through the daemon.
import type { Socket } from 'node:net';
import { App, type Options, type Term } from './app.ts';
import type { Clips } from './frames.ts';

// Resolves once he left (the exit code)
export const chatLive = (sock: Socket, term: Term, clips: Clips | null, opts: Options): Promise<number> =>
  new App(sock, term, clips, opts).run();

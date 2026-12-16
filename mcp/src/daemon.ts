// bmo-pc's one way to the daemon's socket: a line of JSON out, each JSON line that comes back, and its end. null:
// no daemon answers.
import { createConnection } from 'node:net';
import { createInterface } from 'node:readline';
import { socketPath } from '../../shared/socket.ts';

export type Line = {
  send(o: object): void;
  // biome-ignore lint/suspicious/noExplicitAny: the daemon's events, each caller reads the fields it knows
  on(f: (m: any) => void): void;
  // the daemon went away, or the line was closed
  onClose(f: () => void): void;
  // resolves once the last line is written
  end(o?: object): Promise<void>;
  close(): void;
};

// topics: the broadcasts the caller reads (none by default); the answers to its own asks always come
export function dial(topics: string[] = []): Promise<Line | null> {
  return new Promise((res) => {
    const c = createConnection(socketPath());
    c.once('error', () => res(null));
    c.once('connect', () => {
      c.on('error', () => {});
      // a tool's line: no history and no broadcast but what it reads
      c.write(`${JSON.stringify({ type: 'hello', topics, history: 'none' })}\n`);
      const rl = createInterface({ input: c }).on('error', () => {});
      res({
        send: (o) => {
          if (!c.destroyed) c.write(JSON.stringify(o) + '\n');
        },
        on: (f) =>
          rl.on('line', (l) => {
            let m: unknown;
            try {
              m = JSON.parse(l);
            } catch {
              return;
            }
            if (m && typeof m === 'object') f(m);
          }),
        onClose: (f) => c.once('close', f),
        end: (o) => new Promise((done) => c.end(o ? JSON.stringify(o) + '\n' : '', () => done())),
        close: () => c.destroy(),
      });
    });
  });
}

// JSON lines over a socket: one object per line, both ways.
import type { Socket } from 'node:net';
import { createInterface } from 'node:readline';

export function writeLine(socket: Socket, message: object): void {
  socket.write(`${JSON.stringify(message)}\n`);
}

// Each line that parses as JSON; a client that drops (ECONNRESET) must not take the reader down
export function readLines(socket: Socket, onMessage: (m: Record<string, unknown>) => void): void {
  createInterface({ input: socket })
    .on('error', () => {})
    .on('line', (line) => {
      let m: unknown;
      try {
        m = JSON.parse(line);
      } catch {
        return;
      }
      if (m && typeof m === 'object') onMessage(m as Record<string, unknown>);
    });
}

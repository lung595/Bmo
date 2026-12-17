// Copy text to the Wayland clipboard (/export). wl-copy stays in the background to serve it: only its own exit is
// awaited. The text goes on stdin. Resolves to an error message, or '' when copied.
import { spawn } from 'node:child_process';

export function copyText(text: string): Promise<string> {
  return new Promise((done) => {
    const p = spawn('wl-copy', [], { stdio: ['pipe', 'ignore', 'ignore'] });
    p.on('error', () => done('wl-copy is missing: install wl-clipboard'));
    p.on('exit', (code) => done(code ? 'wl-copy failed' : ''));
    p.stdin.on('error', () => {});
    p.stdin.end(text);
  });
}

// The daemon seen from outside: connect to it (starting it when nothing answers), and ask it from a terminal.
import { spawn } from 'node:child_process';
import { mkdir, open } from 'node:fs/promises';
import { createConnection, type Socket } from 'node:net';
import { dirname, join } from 'node:path';
import { LOG_FILE, SOCKET_PATH } from './config.ts';
import { readLines, writeLine } from './json-lines.ts';

const MAIN = join(import.meta.dirname, 'main.ts');

export function tryConnect(): Promise<Socket | null> {
  return new Promise((done) => {
    const c = createConnection(SOCKET_PATH);
    c.once('connect', () => done(c)).once('error', () => done(null));
  });
}

// Starts the daemon detached when needed, so it outlives this command and DMS
export async function connect(): Promise<Socket> {
  const c = await reach();
  // the terminal reads everything: saying so spares it the wait for a client that says nothing
  writeLine(c, { type: 'hello' });
  return c;
}
async function reach(): Promise<Socket> {
  let c = await tryConnect();
  if (c) return c;
  await mkdir(dirname(LOG_FILE), { recursive: true });
  const log = await open(LOG_FILE, 'a');
  spawn(process.execPath, [MAIN, '--serve'], { detached: true, stdio: ['ignore', log.fd, log.fd] }).unref();
  await log.close();
  for (let i = 0; i < 30 && !c; i++) {
    await new Promise((r) => setTimeout(r, 100));
    c = await tryConnect();
  }
  if (!c) throw new Error(`bmo: the daemon does not start, see ${LOG_FILE}`);
  return c;
}

// `heybmo "…"`: says it and prints the reply as it streams, the tools used on stderr
export async function ask(text: string): Promise<void> {
  // nothing to say gets no reply: it would wait forever
  if (!text.trim()) {
    console.error('usage: heybmo "texte"');
    process.exit(2);
  }
  const c = await connect();
  c.on('error', (e) => {
    console.error(`bmo: ${e.message}`);
    process.exit(1);
  });
  writeLine(c, { type: 'say', text });
  let mine = false; // ignore the end of a turn that was already running
  let wordsCame = false;
  readLines(c, (ev) => {
    if (ev.type === 'user' && ev.text === text.trim()) mine = true;
    else if (!mine) return;
    else if (ev.type === 'delta') {
      wordsCame = true;
      process.stdout.write(String(ev.text));
    } else if (ev.type === 'tool') process.stderr.write(`[${ev.name}] `);
    // the big model took the turn: a terminal cannot take the small one's words back, its reply starts on a new line
    else if (ev.type === 'replace') process.stdout.write('\n');
    else if (ev.type === 'error') {
      console.error(`\nbmo: ${ev.message}`);
      // a turn that failed ends with its error, as in the chat (a brain that dies mid-reply sends no done); end()
      // only half-closes, so a warning's done still comes
      process.exitCode = 1;
      c.end();
    } else if (ev.type === 'done') {
      // the reply came whole: a warning after its first words was no failure
      if (wordsCame) process.exitCode = 0;
      process.stdout.write('\n');
      c.end();
    }
  });
}

// `heybmo --clear`: the whole timeline goes; done once the daemon sends it back empty
export async function clear(): Promise<void> {
  const c = await connect();
  writeLine(c, { type: 'clear' });
  let welcomed = false; // the first history is the one every client gets on connect
  readLines(c, (ev) => {
    if (ev.type !== 'history') return;
    if (welcomed) c.end();
    welcomed = true;
  });
}

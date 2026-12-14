// `bmo "…"` in a terminal: BMO shows inline under the prompt, animated while he thinks and answers, his reply
// streaming under him; a tool's card is a [y/N] question; at the end he goes and only the reply stays, like a
// spinner. The cursor parks at the top left of that live region between frames, so every move is relative and
// the region survives the screen scrolling.
import type { Socket } from 'node:net';
import { readLines, writeLine } from '../json-lines.ts';
import { type Colors, paint, wrap } from './cells.ts';
import { type Clips, FPS } from './frames.ts';
import { Stage } from './stage.ts';

export type Term = { input: NodeJS.ReadStream; output: NodeJS.WriteStream };
export const HIDE = '\x1b[?25l';
export const SHOW = '\x1b[?25h';
const DIM = '\x1b[2m';
const RESET = '\x1b[0m';
// a move that came with the last words finishes before he goes, but not for longer than this
const LAST_MOVE_MS = 3000;

// Resolves the exit code: 0 once the reply is done, 1 when it failed, 130 on Ctrl+C
export function askLive(text: string, sock: Socket, term: Term, clips: Clips, colors: Colors): Promise<number> {
  const { input, output } = term;
  const out = (s: string) => output.write(s);
  const W = clips.width;
  const H = clips.height / 2;
  const stage = new Stage(clips, colors);
  stage.busy = true;
  let height = 0; // the region's lines on screen
  let prevCells: string[] | null = null;
  let prevLines: string[] = [];
  let answer = '';
  let tool = '';
  let mine = false;
  let wordsCame = false;
  let asking: { id: string; done: (yes: boolean | null) => void } | null = null;
  const asks: Record<string, unknown>[] = [];
  let timer: ReturnType<typeof setInterval> | undefined;
  let finish: (code: number) => void = () => {};
  let left = false;

  // the region's lines under him: the tool at work until words come, then the reply's last lines that fit
  const textLines = (): string[] => {
    const cols = Math.max(10, (output.columns || 80) - 1);
    const room = Math.max(1, (output.rows || 24) - H - 1);
    if (!answer) return tool ? [`${DIM}${tool}${RESET}`] : [];
    return wrap(answer, cols).slice(-room);
  };
  // more lines: newlines at the bottom (they scroll the screen when needed), back to the top
  const grow = (to: number) => {
    if (to <= height) return;
    const from = Math.max(height, 1);
    out(`${height > 1 ? `\x1b[${height - 1}B` : ''}${'\n'.repeat(to - from)}${to > 1 ? `\x1b[${to - 1}A` : ''}\r`);
    height = to;
  };
  const frame = () => {
    const lines = textLines();
    grow(H + lines.length);
    const cells = stage.next();
    let s = paint(prevCells, cells, W, 1);
    for (let i = 0; i < Math.max(lines.length, prevLines.length); i++)
      if (lines[i] !== prevLines[i]) s += `\x1b[${H + i}B\x1b[2K${lines[i] ?? ''}\x1b[${H + i}A\r`;
    prevCells = cells;
    prevLines = lines;
    out(s);
  };
  // the region goes: erased from its top to the screen's end
  const erase = () => {
    out(`${RESET}\x1b[J`);
    height = 0;
    prevCells = null;
    prevLines = [];
  };
  const start = () => {
    out(HIDE);
    timer = setInterval(frame, 1000 / FPS);
    frame();
  };
  const stop = () => {
    clearInterval(timer);
    timer = undefined;
  };
  const leave = (code: number) => {
    if (left) return;
    left = true;
    stop();
    erase();
    if (answer) out(`${answer}\n`);
    out(SHOW);
    input.off('data', onKey);
    if (input.isTTY) input.setRawMode(false);
    input.pause();
    output.off('resize', onResize);
    process.off('SIGINT', onInt).off('SIGTERM', onInt);
    sock.end();
    finish(code);
  };

  // a card: asked in the scrollback, where the answer stays
  const nextAsk = () => {
    const ev = asks.shift();
    if (!ev || asking) return;
    stop();
    erase();
    out(`${SHOW}${ev.title}\n  ${ev.detail}\n${ev.why ? `  ${DIM}${ev.why}${RESET}\n` : ''}Allow? [y/N] `);
    asking = {
      id: String(ev.id),
      done: (yes) => {
        asking = null;
        if (yes === null) out('(answered elsewhere)\n');
        else {
          out(`${yes ? 'y' : 'n'}\n`);
          writeLine(sock, { type: 'answer', id: ev.id, yes });
        }
        if (asks.length) nextAsk();
        else start();
      },
    };
  };

  const onKey = (data: Buffer) => {
    const key = data.toString();
    if (key.includes('\x03')) return onInt();
    if (asking) asking.done(/^y/i.test(key));
  };
  // Ctrl+C: the reply stops, what came stays
  const onInt = () => {
    if (asking) out('\n');
    if (mine) writeLine(sock, { type: 'abort' });
    leave(130);
  };
  const onResize = () => {
    // the region from its top again: what the terminal reflowed under it goes
    if (!timer) return;
    erase();
    frame();
  };

  return new Promise((done) => {
    finish = done;
    input.on('data', onKey);
    if (input.isTTY) input.setRawMode(true);
    input.resume();
    output.on('resize', onResize);
    process.on('SIGINT', onInt).on('SIGTERM', onInt);
    sock.on('error', (e) => {
      answer += `${answer ? '\n' : ''}bmo: ${e.message}`;
      leave(1);
    });
    // the daemon went away mid-turn (stopped, crashed): no reply will come
    sock.on('close', () => {
      if (left) return;
      answer += `${answer ? '\n' : ''}bmo: the daemon closed the connection`;
      leave(1);
    });
    writeLine(sock, { type: 'say', text });
    start();
    readLines(sock, (ev) => {
      if (ev.type === 'user' && ev.text === text.trim()) mine = true;
      else if (!mine) return;
      stage.hear(ev);
      if (ev.type === 'delta') {
        wordsCame = true;
        answer += String(ev.text);
      } else if (ev.type === 'replace') answer = String(ev.text);
      else if (ev.type === 'tool') tool = `[${ev.name}]`;
      else if (ev.type === 'ask') {
        asks.push(ev);
        nextAsk();
      } else if (ev.type === 'answered' && asking?.id === ev.id) asking?.done(null);
      else if (ev.type === 'error') {
        answer += `${answer ? '\n' : ''}bmo: ${ev.message}`;
        if (!wordsCame) leave(1);
      } else if (ev.type === 'done') {
        if (ev.text) answer = String(ev.text);
        stage.busy = false;
        const at = Date.now();
        const end = setInterval(() => {
          if (!stage.acting || Date.now() - at > LAST_MOVE_MS) {
            clearInterval(end);
            leave(0);
          }
        }, 50);
      }
    });
  });
}

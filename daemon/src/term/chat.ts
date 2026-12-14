// `bmo` alone: a small chat in the terminal's alternate screen, the Island's conversation through the daemon.
// BMO plays at the top, the exchanges under him, the field at the bottom; Esc or Ctrl+D quits and he waves goodbye.
// A few of the Island's / commands, and the ones that stand for a click or a pull on him there.
import type { Socket } from 'node:net';
import { readLines, writeLine } from '../json-lines.ts';
import { HIDE, SHOW, type Term } from './ask.ts';
import { type Colors, paint, wrap } from './cells.ts';
import { type Clips, FPS } from './frames.ts';
import { Stage } from './stage.ts';

const DIM = '\x1b[2m';
const BOLD = '\x1b[1m';
const RESET = '\x1b[0m';
const BUTTONS = ['dpad', 'tri', 'green', 'red', 'blue', 'pillL', 'pillR', 'body'];
const FALLS = ['back', 'belly', 'side', 'roll', 'head', 'dizzy', 'sit'];
export const HELP = [
  '/new  a new conversation        /clear  erase the whole history',
  '/lang fr|en|auto  replies       /voice off|dictation|always',
  '/stop  stop the reply           /dance  dance to the music, or stop',
  '/act <move> [times]  backflip, frontflip, cartwheel, spin, jump, wave, celebrate, fart, rizz, hey, skate…',
  '/fall [back|side|dizzy…]   /swap  the battery swap   /poke [dpad|tri|green|red|blue|pillL|pillR]',
  'Esc or Ctrl+D quits, Ctrl+C stops a reply',
].join('\n');

type Line = { who: 'you' | 'bmo' | 'note'; text: string };

// Resolves once he left (the exit code)
export function chatLive(sock: Socket, term: Term, clips: Clips | null, colors: Colors): Promise<number> {
  const { input, output } = term;
  const out = (s: string) => output.write(s);
  const W = clips?.width ?? 0;
  const H = clips ? clips.height / 2 : 0;
  const stage = clips ? new Stage(clips, colors) : null;
  const lines: Line[] = [];
  let reply: Line | null = null;
  let field = '';
  let busy = false;
  let prevCells: string[] | null = null;
  let asking: { id: string; done: (yes: boolean | null) => void } | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let finish: (code: number) => void = () => {};
  let left = false;

  const cols = () => output.columns || 80;
  const rows = () => output.rows || 24;
  const note = (text: string) => {
    lines.push({ who: 'note', text });
    draw();
  };
  const sprite = () => {
    if (!stage) return;
    const cells = stage.next();
    const s = paint(prevCells, cells, W, Math.max(0, Math.floor((cols() - W) / 2)));
    prevCells = cells;
    if (s) out(`\x1b[H${s}`);
  };
  // the exchanges, newest at the bottom, then the field
  const draw = () => {
    const width = cols() - 2;
    const room = rows() - H - 2;
    const shown: string[] = [];
    for (const l of lines) {
      const style = l.who === 'you' ? BOLD : l.who === 'note' ? DIM : '';
      const wrapped = wrap(l.who === 'you' ? `› ${l.text}` : l.text, width);
      shown.push(...wrapped.map((w) => `${style}${w}${RESET}`), '');
    }
    const tail = shown.slice(0, -1).slice(-room);
    let s = '';
    for (let i = 0; i < room; i++) s += `\x1b[${H + 1 + i};1H\x1b[2K ${tail[i - (room - tail.length)] ?? ''}`;
    const hint = asking ? 'y or n' : busy ? 'BMO answers… Ctrl+C stops him' : 'Message BMO · /help · Esc quits';
    s += `\x1b[${rows() - 1};1H\x1b[2K${DIM}${'─'.repeat(cols())}${RESET}`;
    const shownField = [...field].slice(-(cols() - 4)).join('');
    s += `\x1b[${rows()};1H\x1b[2K› ${field ? shownField : `${DIM}${hint}${RESET}`}${field ? '▏' : ''}`;
    out(s);
  };
  const full = () => {
    out(`${RESET}\x1b[2J`);
    prevCells = null;
    sprite();
    draw();
  };

  const leave = (code: number) => {
    if (left) return;
    left = true;
    clearInterval(timer);
    input.off('data', onKey);
    if (input.isTTY) input.setRawMode(false);
    input.pause();
    output.off('resize', full);
    process.off('SIGINT', onInt).off('SIGTERM', onInt);
    out(`${RESET}${SHOW}\x1b[?1049l`);
    sock.end();
    finish(code);
  };
  // he waves goodbye (a short wave), then the terminal is back as it was
  const bye = () => {
    if (!stage?.play('wave')) return leave(0);
    setTimeout(() => leave(0), 800);
  };
  const onInt = () => (busy ? writeLine(sock, { type: 'abort' }) : leave(0));

  const ask = (text: string, then: (yes: boolean) => void, id = '') => {
    note(`${text}  [y/N]`);
    asking = {
      id,
      done: (yes) => {
        asking = null;
        if (yes === null) lines[lines.length - 1].text += '  (answered elsewhere)';
        else {
          lines[lines.length - 1].text += yes ? '  y' : '  n';
          then(yes);
        }
        draw();
      },
    };
    draw();
  };

  const command = (cmd: string, arg: string) => {
    const play = (name: string, times = 1) => stage?.play(name, times) || note(`BMO has no ${name} here`);
    if (cmd === 'help') note(HELP);
    else if (cmd === 'new') {
      writeLine(sock, { type: 'new' });
      note('A new conversation starts with the next message.');
    } else if (cmd === 'clear')
      ask('Erase the whole history, here and in the Island?', (yes) => yes && writeLine(sock, { type: 'clear' }));
    else if (cmd === 'lang' && ['fr', 'en', 'auto'].includes(arg)) {
      writeLine(sock, { type: 'set', chatLang: arg });
      note(`Replies: ${arg}`);
    } else if (cmd === 'voice' && ['off', 'dictation', 'always'].includes(arg)) {
      writeLine(sock, { type: 'set', voice: arg });
      note(`Voice: ${arg}`);
    } else if (cmd === 'stop') writeLine(sock, { type: 'abort' });
    else if (cmd === 'dance' && stage) {
      stage.groove = !stage.groove;
      note(stage.groove ? 'BMO dances. /dance again stops him.' : 'BMO stops dancing.');
    } else if (cmd === 'act' && arg) {
      const [move, times] = arg.split(/\s+/);
      play(move, Math.max(1, Math.min(5, Number(times) || 1)));
    } else if (cmd === 'fall')
      play(`fall:${FALLS.includes(arg) ? arg : FALLS[Math.floor(Math.random() * FALLS.length)]}`);
    else if (cmd === 'swap') play('swap');
    else if (cmd === 'poke') play(`poke:${BUTTONS.includes(arg) ? arg : 'body'}`);
    else note(`Unknown command /${cmd}. /help lists them.`);
  };

  const send = () => {
    const text = field.trim();
    field = '';
    if (!text) return draw();
    const m = /^\/(\w+)\s*(.*)$/.exec(text);
    if (m) return command(m[1].toLowerCase(), m[2].trim());
    if (busy) return note('BMO is still answering: Ctrl+C stops him.');
    writeLine(sock, { type: 'say', text });
  };

  const onKey = (data: Buffer) => {
    const key = data.toString();
    if (asking) {
      if (key === '\x03' || key === '\x1b') asking.done(false);
      else asking.done(/^y/i.test(key));
      return;
    }
    if (key === '\x1b' || key === '\x04') return bye();
    if (key === '\x03') return onInt();
    // arrows and other sequences: nothing to do with them in a one-line field
    if (key.startsWith('\x1b')) return;
    for (const ch of key) {
      if (ch === '\r' || ch === '\n') send();
      else if (ch === '\x7f' || ch === '\b') field = [...field].slice(0, -1).join('');
      else if (ch === '\x15') field = '';
      else if (ch >= ' ') field += ch;
    }
    draw();
  };

  const onEvent = (ev: Record<string, unknown>) => {
    stage?.hear(ev);
    if (ev.type === 'history') {
      lines.length = 0;
      for (const m of (ev.messages as { role: string; text: string }[]).slice(-40))
        lines.push({ who: m.role === 'user' ? 'you' : 'bmo', text: m.text });
      busy = !!ev.busy;
      reply = busy ? { who: 'bmo', text: String(ev.reply ?? '') } : null;
      if (reply) lines.push(reply);
    } else if (ev.type === 'user') {
      lines.push({ who: 'you', text: String(ev.text) });
      reply = { who: 'bmo', text: '' };
      lines.push(reply);
      busy = true;
    } else if (ev.type === 'delta' && reply) reply.text += String(ev.text);
    else if (ev.type === 'replace' && reply) reply.text = String(ev.text);
    else if (ev.type === 'done' || ev.type === 'error') {
      if (reply && ev.type === 'done' && ev.text) reply.text = String(ev.text);
      if (ev.type === 'error') note(`bmo: ${ev.message}`);
      if (reply && !reply.text) lines.splice(lines.indexOf(reply), 1);
      reply = null;
      busy = false;
    } else if (ev.type === 'rizz' && ev.line) note(`BMO: ${ev.line}`);
    else if (ev.type === 'ask')
      ask(`${ev.title}: ${ev.detail}`, (yes) => writeLine(sock, { type: 'answer', id: ev.id, yes }), String(ev.id));
    else if (ev.type === 'answered' && asking?.id === ev.id) asking?.done(null);
    else return;
    if (stage) stage.busy = busy;
    draw();
  };

  return new Promise((done) => {
    finish = done;
    out(`\x1b[?1049h${HIDE}`);
    input.on('data', onKey);
    if (input.isTTY) input.setRawMode(true);
    input.resume();
    output.on('resize', full);
    process.on('SIGINT', onInt).on('SIGTERM', onInt);
    sock.on('error', () => leave(1));
    sock.on('close', () => {
      if (!left) {
        leave(1);
        console.error('bmo: the daemon closed the connection');
      }
    });
    readLines(sock, onEvent);
    full();
    if (stage) timer = setInterval(sprite, 1000 / FPS);
  });
}

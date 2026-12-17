// `bmo` as plain text (SPEC §4.11): with --plain, NO_COLOR, TERM=dumb, a pipe, a locale that is not UTF-8 or a
// terminal under 40 x 10. No colour, no drawing, no cursor moves: a prompt, the reply as it comes, each card as a
// line, a question as [y/N] (No by default: there is no card to look at).
import type { Socket } from 'node:net';
import { createInterface } from 'node:readline';
import type { Cmd } from '../../../shared/protocol.ts';
import { readLines, writeLine } from '../json-lines.ts';
import { plainCard } from './commit.ts';
import { COMMANDS } from './menus.ts';

export function plainChat(sock: Socket, input: NodeJS.ReadableStream, output: NodeJS.WritableStream): Promise<number> {
  const out = (s: string) => output.write(s);
  const rl = createInterface({ input, output, terminal: false });
  let asking: { id: string; local?: () => void } | null = null;
  let busy = false;
  let fresh = true;
  const prompt = () => out('> ');
  return new Promise((done) => {
    const leave = (code: number) => {
      rl.close();
      sock.end();
      done(code);
    };
    sock.on('error', () => leave(1));
    sock.on('close', () => leave(0));
    readLines(sock, (ev) => {
      if (ev.type === 'history') prompt();
      else if (ev.type === 'user') {
        busy = true;
        fresh = true;
      } else if (ev.type === 'delta') {
        out(String(ev.text));
        fresh = String(ev.text).endsWith('\n');
      } else if (ev.type === 'toolDone') out(`${fresh ? '' : '\n'}- ${ev.ok ? 'ok' : 'FAILED'}\n`);
      else if (ev.type === 'tool') {
        out(`${fresh ? '' : '\n'}- ${String(ev.name).replace(/^mcp__.+?__/, '')}: `);
        fresh = false;
      } else if (ev.type === 'cmd' && ['done', 'denied'].includes((ev.cmd as Cmd).state))
        out(`${fresh ? '' : '\n'}${plainCard({ key: '', kind: 'cmd', cmd: ev.cmd as Cmd, running: 0 })}\n`);
      else if (ev.type === 'ask') {
        asking = { id: String(ev.id) };
        const always = ev.rule ? `/a = always "${ev.rule}"` : '';
        out(
          `${fresh ? '' : '\n'}BMO asks: ${ev.title}\n  ${String(ev.detail).replace(/\n/g, '\n  ')}\n${ev.why ? `  ${ev.why}\n` : ''}Allow? [y/N${always}] `,
        );
      } else if (ev.type === 'answered' && asking?.id === ev.id) {
        asking = null;
        out('(answered in the Island)\n');
      } else if (ev.type === 'exported') {
        out(ev.error ? `✗ ${ev.error}\n` : `Copied ${ev.count} messages.\n`);
        prompt();
      } else if (ev.type === 'done' || ev.type === 'error') {
        if (ev.type === 'error') out(`${fresh ? '' : '\n'}bmo: ${ev.message}\n`);
        else {
          out(fresh ? '' : '\n');
          if (ev.by) out(`(answered by ${ev.by})\n`);
        }
        busy = false;
        fresh = true;
        prompt();
      }
    });
    rl.on('line', (line) => {
      const t = line.trim();
      if (asking) {
        const a = asking;
        asking = null;
        const yes = /^(y|a)/i.test(t);
        if (a.local) {
          if (yes) a.local();
        } else writeLine(sock, { type: 'answer', id: a.id, yes, ...(/^a/i.test(t) ? { always: true } : {}) });
        return;
      }
      if (t === '/help') {
        out(
          `${COMMANDS.filter((c) => ['new', 'stop', 'export', 'clear', 'exit', 'help'].includes(c.name))
            .map((c) => `/${c.name}  ${c.desc}`)
            .join('\n')}\nCtrl+D leaves\n`,
        );
        return prompt();
      }
      if (t === '/export') return writeLine(sock, { type: 'export' });
      if (t === '/exit') return leave(0);
      if (t === '/new') {
        writeLine(sock, { type: 'new' });
        out('A new conversation starts with the next message.\n');
        return prompt();
      }
      if (t === '/stop') return writeLine(sock, { type: 'abort' });
      if (t === '/clear') {
        asking = { id: '', local: () => writeLine(sock, { type: 'clear' }) };
        return out('Erase the whole history, here and in the Island? [y/N] ');
      }
      if (!t) return prompt();
      if (busy) return out('BMO is still answering: /stop stops him.\n');
      writeLine(sock, { type: 'say', text: line, cwd: process.cwd() });
    });
    rl.on('close', () => leave(0));
  });
}

// Asking the human: a bmo-pc tool asks (run a command, read or write a file), the ask goes to every chat and
// the Island opens; the chat's answer goes back to the tool. Then the command's output streams to the chats
// and the chat's Stop reaches the tool. Every ask of a turn is kept as a command, with what it printed.
import { spawn } from 'node:child_process';
import type { Socket } from 'node:net';
import type { Cmd, ServerEvent } from '../../shared/protocol.ts';
import { writeLine } from './json-lines.ts';

type AskEvent = Extract<ServerEvent, { type: 'ask' }>;

export class Approvals {
  // what the tools asked and ran this turn
  cmds: Cmd[] = [];
  // waiting for an answer: the event (sent again to a chat that connects) and the tool's connection
  private readonly asks = new Map<string, { ev: AskEvent; from: Socket }>();
  // allowed and running: where Stop goes
  private readonly runs = new Map<string, Socket>();
  private readonly broadcast: (ev: ServerEvent, except?: Socket) => void;

  constructor(broadcast: (ev: ServerEvent, except?: Socket) => void) {
    this.broadcast = broadcast;
  }

  // the asks still open, for a chat that just connected
  pending(): AskEvent[] {
    return [...this.asks.values()].map((a) => a.ev);
  }

  ask(m: Record<string, unknown>, from: Socket): void {
    const id = String(m.id);
    const ev: AskEvent = {
      type: 'ask',
      id,
      title: String(m.title),
      detail: String(m.detail),
      why: String(m.why ?? ''),
      admin: m.admin === true,
      kind: String(m.kind ?? ''),
    };
    this.asks.set(id, { ev, from });
    const cmd: Cmd = {
      id,
      title: ev.title,
      command: ev.detail,
      why: ev.why,
      admin: ev.admin,
      kind: ev.kind,
      state: 'ask',
      out: '',
    };
    this.cmds.push(cmd);
    this.update(cmd);
    this.broadcast(ev, from);
    // the card is in the Island: open it
    spawn('dms', ['ipc', 'call', 'heybmo', 'show'], { stdio: 'ignore' }).on('error', () => {});
  }

  answer(id: string, yes: boolean): void {
    const a = this.asks.get(id);
    if (!a) return;
    this.asks.delete(id);
    writeLine(a.from, { type: 'answer', id, yes });
    this.broadcast({ type: 'answered', id });
    this.setState(id, yes ? 'running' : 'denied');
    if (yes) this.runs.set(id, a.from);
  }

  // what a running command printed, from the tool that runs it
  out(id: string, text: string, from: Socket): void {
    if (this.runs.get(id) !== from) return;
    const cmd = this.find(id);
    if (cmd) cmd.out = (cmd.out + text).slice(-20000);
    this.broadcast({ type: 'out', id, text });
  }

  ran(id: string, code: number, from: Socket): void {
    if (this.runs.get(id) !== from) return;
    this.runs.delete(id);
    const cmd = this.find(id);
    if (cmd) {
      cmd.state = 'done';
      cmd.code = code;
      this.update(cmd);
    }
  }

  stop(id: string): void {
    const tool = this.runs.get(id);
    if (tool) writeLine(tool, { type: 'stop', id });
  }

  // a connection closed: its asks are denied, and a file read or write ends with its connection
  drop(socket: Socket): void {
    for (const [id, a] of this.asks)
      if (a.from === socket) {
        this.asks.delete(id);
        this.broadcast({ type: 'answered', id });
        this.setState(id, 'denied');
      }
    for (const [id, s] of this.runs)
      if (s === socket) {
        this.runs.delete(id);
        if (this.find(id)?.state === 'running') this.setState(id, 'done');
      }
  }

  private find(id: string): Cmd | undefined {
    return this.cmds.find((c) => c.id === id);
  }

  private setState(id: string, state: Cmd['state']): void {
    const cmd = this.find(id);
    if (!cmd) return;
    cmd.state = state;
    this.update(cmd);
  }

  // every chat sees each change, without the output (it streams on its own)
  private update(cmd: Cmd): void {
    const { out, ...rest } = cmd;
    this.broadcast({ type: 'cmd', cmd: rest });
  }
}

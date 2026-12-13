// Asking the human: a bmo-pc tool asks (run a command, read or write a file), the ask goes to every chat and
// the Island opens; the chat's answer goes back to the tool. Then the command's output streams to the chats
// and the chat's Stop reaches the tool. A tool that runs without a card (read-only, always allowed) says so and
// streams the same way. Every ask and run of a turn is kept as a command, with what it printed.
// It also keeps Settings › Approvals (shared/trust.ts): a card's Always allow adds its kind to the list.
import { spawn } from 'node:child_process';
import type { Socket } from 'node:net';
import type { Cmd, ServerEvent } from '../../shared/protocol.ts';
import {
  ACCESS,
  type Access,
  CATEGORY_KEYS,
  loadTrust,
  ruleOk,
  saveTrust,
  TRUST_LEVELS,
  type TrustLevel,
} from '../../shared/trust.ts';
import { writeLine } from './json-lines.ts';

type AskEvent = Extract<ServerEvent, { type: 'ask' }>;
// what a call does, to know it again: a DMS call by its target and function (its words may change), else the command
const callOf = (command: string) => command.match(/^dms ipc call \S+ \S+/)?.[0] ?? command;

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
      rule: ruleOk(m.rule) && m.admin !== true ? m.rule : '',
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

  // a tool runs without a card: its row shows at once, running
  run(m: Record<string, unknown>, from: Socket): void {
    const id = String(m.id);
    if (this.find(id)) return;
    const cmd: Cmd = {
      id,
      title: String(m.title),
      command: String(m.detail),
      why: String(m.why ?? ''),
      admin: false,
      kind: String(m.kind ?? ''),
      state: 'running',
      out: '',
      auto: true,
    };
    this.cmds.push(cmd);
    this.runs.set(id, from);
    this.update(cmd);
  }

  // always: yes, and the card's kind is allowed from now on (saved before the tool hears yes)
  answer(id: string, yes: boolean, always = false): void {
    const a = this.asks.get(id);
    if (!a) return;
    this.asks.delete(id);
    if (yes && always && a.ev.rule) this.allow(a.ev.rule);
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

  // failed: the tool judged its answer a failure (the row turns red, the action log says so)
  ran(id: string, code: number, from: Socket, failed?: string): void {
    if (this.runs.get(id) !== from) return;
    this.runs.delete(id);
    const cmd = this.find(id);
    if (cmd) {
      cmd.state = 'done';
      cmd.code = code;
      if (failed) cmd.failed = failed.slice(0, 200);
      this.update(cmd);
      // it worked: the same call that failed before in this turn was fixed by BMO himself
      if (!failed && code === 0)
        for (const x of this.cmds)
          if (x.failed && !x.fixed && x !== cmd && callOf(x.command) === callOf(cmd.command)) {
            x.fixed = true;
            this.update(x);
          }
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

  // Settings › Approvals as saved
  trust(): Extract<ServerEvent, { type: 'trust' }> {
    return { type: 'trust', ...loadTrust() };
  }

  // the settings page changes the level or a category, or removes an always-allowed kind
  setTrust(m: Record<string, unknown>): void {
    const t = loadTrust();
    if (TRUST_LEVELS.includes(m.level as TrustLevel)) t.level = m.level as TrustLevel;
    for (const c of CATEGORY_KEYS) if (ACCESS.includes(m[c] as Access)) t[c] = m[c] as Access;
    if (typeof m.forget === 'string') t.allow = t.allow.filter((r) => r !== m.forget);
    this.save(t);
  }

  private allow(rule: string): void {
    const t = loadTrust();
    if (!ruleOk(rule) || t.allow.includes(rule)) return;
    t.allow.push(rule);
    this.save(t);
  }

  private save(t: ReturnType<typeof loadTrust>): void {
    try {
      saveTrust(t);
    } catch (e) {
      console.error(`bmo: approvals not saved: ${(e as Error).message}`);
    }
    this.broadcast(this.trust());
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

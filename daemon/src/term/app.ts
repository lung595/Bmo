// The bmo terminal (SPEC): BMO and the panel of the exchange in a live block at the bottom of the terminal, the
// input bar and the status bar under them, finished exchanges written above as ordinary text. One client of the
// daemon's socket among others: the Island's conversation, its approvals, its settings. `bmo "question"` is the
// same block without the input bar (oneShot).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import type { Socket } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Cmd, Message, ModelInfo, ProviderInfo, Stats } from '../../../shared/protocol.ts';
import { readLines, writeLine } from '../json-lines.ts';
import { type Art, type ArtKind, CellArt, faceCells, ImageArt } from './art.ts';
import { paint } from './cells.ts';
import { folderOf, inputLines, type MenuRow, menuLines, panelLines, type Status, statusLine } from './chrome.ts';
import { committedLines } from './commit.ts';
import { type Ask, type Choice, exchangeLines, hhmm, hints, type PanelView } from './draw.ts';
import { Editor } from './editor.ts';
import { asked, cardsOf, type Ex, fromHistory, newEx, topicOf, withCmd, withOutput } from './exchange.ts';
import { FACE_PICTURE } from './face-picture.ts';
import { type Clips, FPS, PICTURE, probeFile } from './frames.ts';
import { type Probe, probe } from './graphics.ts';
import { type Key, KeyParser } from './keys.ts';
import { heightsOf, innerOf, type Layout, layoutOf, SIZES, STRIP } from './layout.ts';
import {
  CHOICES,
  type Command,
  HELP,
  listFiles,
  type Choice as MenuChoice,
  type ModelRow,
  matchFiles,
  modelRows,
  searchSent,
  slashMenu,
  slashTab,
} from './menus.ts';
import { type Row, Screen } from './screen.ts';
import { Stage } from './stage.ts';
import { type Colors, type Line, plain, type Role, type Style, seg, setLight } from './style.ts';

export type Term = { input: NodeJS.ReadStream; output: NodeJS.WriteStream };
export type Options = {
  colors: Colors;
  // BMO_ART: a kind forced; null: a picture where the terminal shows one, else octants
  art: ArtKind | null;
  // he stands still (--still, BMO_STILL=1)
  still: boolean;
  cwd: string;
  // `bmo "question"`: the question, no input bar
  oneShot?: string;
};

type Menu =
  | { kind: 'slash'; sel: number }
  | { kind: 'files'; sel: number; query: string; from: number }
  | { kind: 'history'; sel: number; query: string; draft: string }
  | { kind: 'model'; sel: number; query: string };

type Config = {
  provider: string;
  model: string;
  fast: boolean;
  chatLang: string;
  voice: string;
  voiceReady: boolean;
  models: ModelInfo[];
  providers: ProviderInfo[];
};

const S = (fg: Role, more: Style = {}): Style => ({ fg, ...more });
const DIM = S('dim');
// keys typed this soon after a card shows do not answer it (a sentence being typed)
const ASK_GUARD_MS = 400;
// at rest after this long without a key or an event: his loop stops on a still frame
const REST_MS = 60000;
const LAST_MOVE_MS = 3000;
const MODES: Record<string, string> = { ask: 'asks always', readonly: 'reads auto', all: 'all auto' };
const IMAGE = /\.(png|jpe?g|webp|gif)$/i;

export class App {
  private screen: Screen;
  private keys = new KeyParser();
  private stage: Stage | null;
  private art: Art | null = null;
  private artFor = '';
  private faceShown: string[] | null = null;
  private faceName = '';
  private probe: Probe = {
    kitty: false,
    files: false,
    version: '',
    animate: false,
    cell: null,
    row: null,
    light: null,
    done: false,
  };
  private replies: string[] = [];
  private replyWait: ((s: string) => void) | null = null;

  private config: Config | null = null;
  private trust = 'readonly';
  private list: Ex[] = [];
  private sel = -1;
  private committed = new Set<number>();
  private sentHere = 0;
  private mine = false;
  private woke = false;
  private started = false;
  private busy = false;
  private asks: Ask[] = [];
  private chosen: Choice | null = null;
  private askAt = 0;
  private local: Record<string, () => void> = {};

  private editor = new Editor();
  private images: string[] = [];
  private pastes: string[] = [];
  private menu: Menu | null = null;
  private dismissed = '';
  private files: string[] | null = null;
  private focus: 'field' | 'panel' = 'field';
  private view: PanelView = { open: {}, all: false, focus: null, autoOpen: false };
  private back = 0;
  private lastContent = 0;
  private grown = 0;
  private notes: string[] = [];
  private placeholder = '';
  private listening = false;
  private level = 0;
  private firstDelta = 0;
  private chars = 0;
  private armedC = 0;
  private armedEsc = 0;
  private active = Date.now();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pending: ReturnType<typeof setTimeout> | undefined;
  private leaving = false;
  private left = false;
  private finish: (code: number) => void = () => {};

  private sock: Socket;
  private term: Term;
  private opts: Options;

  constructor(sock: Socket, term: Term, clips: Clips | null, opts: Options) {
    this.sock = sock;
    this.term = term;
    this.opts = opts;
    this.screen = new Screen((s) => this.term.output.write(s), opts.colors);
    this.stage = clips ? new Stage(clips) : null;
  }

  private get cols(): number {
    return this.term.output.columns || 80;
  }
  private get rows(): number {
    return this.term.output.rows || 24;
  }
  private write = (m: Record<string, unknown>) => writeLine(this.sock, m);
  private get last(): Ex | undefined {
    return this.list.at(-1);
  }
  private shown(): Ex | null {
    return this.list[this.sel] ?? null;
  }

  // ── start and end ──

  async run(): Promise<number> {
    const { input, output } = this.term;
    input.setRawMode?.(true);
    input.resume();
    input.on('data', this.onData);
    this.probe = await probe(
      (s) => output.write(s),
      () => this.nextReply(),
      300,
      probeFile(),
    );
    if (this.probe.light) setLight(true);
    // bracketed paste, and the kitty keyboard protocol's first level (Shift+Enter, Esc told from Alt)
    output.write('\x1b[?2004h\x1b[>1u');
    this.screen.start(this.probe.row, this.rows, this.cols);
    this.started = true;
    output.on('resize', this.onResize);
    for (const sig of ['SIGTERM', 'SIGHUP'] as const) process.on(sig, this.onSignal);
    return new Promise((done) => {
      this.finish = done;
      this.sock.on('error', () => this.error('bmo: the daemon is not reachable'));
      this.sock.on('close', () => {
        if (!this.left) this.error('bmo: the daemon closed the connection');
      });
      readLines(this.sock, (ev) => this.onEvent(ev));
      if (this.opts.oneShot) {
        this.write({ type: 'say', text: this.opts.oneShot, cwd: this.opts.cwd });
        this.busy = true;
        if (this.stage) this.stage.busy = true;
      }
      this.render();
      this.animate();
    });
  }

  private nextReply(): Promise<string> {
    const r = this.replies.shift();
    if (r !== undefined) return Promise.resolve(r);
    return new Promise((done) => {
      this.replyWait = done;
    });
  }

  private onSignal = () => this.leave(this.opts.oneShot ? 130 : 0);

  private error(message: string) {
    if (this.left) return;
    const e = this.last;
    if (e && (this.busy || this.opts.oneShot)) e.error = { message };
    else this.notes.push(message);
    this.leave(1);
  }

  // he waves, then goes; what stays is the text
  private bye() {
    if (this.leaving) return;
    this.leaving = true;
    if (this.stage?.play('wave') && this.art && !this.opts.still) setTimeout(() => this.leave(0), 800);
    else this.leave(0);
  }

  private leave(code: number) {
    if (this.left) return;
    this.left = true;
    clearTimeout(this.timer);
    clearTimeout(this.pending);
    const { input, output } = this.term;
    input.off('data', this.onData);
    input.setRawMode?.(false);
    input.pause();
    output.off('resize', this.onResize);
    for (const sig of ['SIGTERM', 'SIGHUP'] as const) process.off(sig, this.onSignal);
    const lines: Line[] = [];
    const e = this.opts.oneShot ? this.last : (this.shown() ?? this.last);
    if (e && !this.committed.has(e.at) && (this.opts.oneShot ? this.mine : true))
      lines.push(...committedLines(e, this.cols));
    if (!this.opts.oneShot) lines.push(this.farewell());
    else if (!this.mine && this.notes.length) lines.push(...this.notes.map((n) => [seg(n, S('error'))]));
    this.screen.end(lines);
    output.write('\x1b[<u\x1b[?2004l');
    this.sock.end();
    this.finish(code);
  }

  private farewell(): Line {
    const cost = this.last?.stats && !this.last.stats.unpriced ? ` · $${this.last.stats.conv.toFixed(3)}` : '';
    const n = this.sentHere;
    const tail = this.busy
      ? 'BMO still answers: see the Island, or bmo'
      : 'the conversation goes on in the Island, or with bmo';
    return [seg(' BMO', S('you', { bold: true })), seg(` · ${n} exchange${n === 1 ? '' : 's'}${cost} · ${tail}`, DIM)];
  }

  // ── BMO ──

  private layout(): Layout {
    const l = layoutOf(this.cols, this.rows);
    return l.mode === 'plain' ? { ...l, mode: 'bare' } : l;
  }

  // The drawing for the layout: made again when the size or the kind changes
  private artOf(l: Layout): Art | null {
    const kind: ArtKind = this.opts.art ?? (this.probe.kitty ? 'image' : 'octant');
    // the small face is a picture too where pictures are, half blocks (faceCells) elsewhere
    const small = l.mode === 'stacked' && kind === 'image';
    if (!small && (!this.stage || l.mode !== 'wide' || !l.size || l.size === 'S')) return null;
    const key = small ? 'image:S' : `${kind}:${l.size}`;
    if (key !== this.artFor) {
      if (this.art) this.term.output.write(this.art.free());
      this.art = small
        ? new ImageArt(SIZES.S.w, SIZES.S.h, this.probe.cell, FACE_PICTURE, { files: false, animate: false })
        : kind === 'image'
          ? new ImageArt(l.bmoW, l.bmoH, this.probe.cell, PICTURE, {
              files: this.probe.files,
              animate: this.probe.animate && !this.opts.still,
            })
          : new CellArt(kind, l.size as 'L' | 'M', this.opts.colors);
      this.artFor = key;
      this.screen.art = this.art;
    }
    return this.art;
  }

  private get resting(): boolean {
    return !this.busy && !this.leaving && Date.now() - this.active > REST_MS && !this.stage?.acting;
  }
  private get thinking(): boolean {
    const e = this.last;
    return this.busy && !!e?.live && !e.reply && !this.asks.length;
  }

  // the clock: his frames at the clip's rate (8 a second standing, 12 moving), the thinking dots (3 a second) and
  // the speed (2 a second); stopped at rest
  private animate() {
    if (this.timer || this.left) return;
    let dots = 0;
    let speed = 0;
    const step = () => {
      const l = this.layout();
      if (l.mode === 'wide') this.frame(l, true);
      else if (l.mode === 'stacked') this.face(l);
      const now = Date.now();
      if (this.thinking && Math.floor(now / 333) !== dots) {
        dots = Math.floor(now / 333);
        this.dirty();
      }
      if (this.busy && this.last?.reply && Math.floor(now / 500) !== speed) {
        speed = Math.floor(now / 500);
        this.dirty();
      }
      if (this.resting) {
        this.timer = undefined;
        if (l.mode === 'wide') this.frame(l, false);
        return;
      }
      this.timer = setTimeout(step, 1000 / (this.lastShot?.clip.fps ?? FPS));
    };
    this.timer = setTimeout(step, 1000 / FPS);
  }
  private wake() {
    this.active = Date.now();
    this.animate();
  }

  // his still frame shows: asked to stand still, a card waits, at rest
  private get still(): boolean {
    return !!(this.opts.still || this.asks.length || this.resting);
  }
  private shot(advance: boolean) {
    if (!this.stage) return null;
    if (this.still) return this.stage.still();
    return advance ? this.stage.next() : null;
  }
  private lastShot: ReturnType<Stage['next']> | null = null;
  private frame(l: Layout, advance: boolean) {
    const art = this.artOf(l);
    if (!art || !this.stage) return;
    this.lastShot = this.shot(advance) ?? this.lastShot ?? this.stage.still();
    this.screen.drawArt(this.artRow(l), art.draw(this.lastShot, 1, this.still));
  }
  private artRow(l: Layout): number {
    return Math.max(0, this.screen.height - this.inputHeight - 1 - l.bmoH);
  }
  private inputHeight = 0;

  // the small face of the stacked layout
  private faceNow(): string {
    if (this.asks.length) return 'ask';
    if (this.last?.error && !this.busy) return 'sad';
    const t = Date.now();
    const st = this.stage?.state ?? (this.busy ? 'busy' : 'idle');
    if (st === 'talk') return Math.floor(t / 166) % 2 ? 'talk' : 'idle';
    if (this.busy) return 'think';
    if (st === 'act' || st === 'groove') return 'happy';
    return t % 4000 < 160 ? 'blink' : 'idle';
  }
  private face(l: Layout, force = false) {
    const name = this.faceNow();
    if (name === this.faceName && !force) return;
    this.faceName = name;
    const art = this.artOf(l);
    if (art instanceof ImageArt) {
      this.faceShown = [];
      this.screen.drawArt(0, art.face(name, 0));
      return;
    }
    const cells = faceCells(name, this.opts.colors);
    const s = paint(force ? null : this.faceShown, cells, 16, 0);
    this.faceShown = cells;
    if (l.mode === 'stacked') this.screen.drawArt(0, s);
  }

  private stateWord(): string {
    if (this.asks.length) return 'waiting for you';
    if (this.listening) return 'listening';
    const st = this.stage?.state;
    if (st === 'talk') return 'talking';
    if (this.busy) return this.last?.reply ? 'talking' : 'thinking';
    if (st === 'groove') return 'dancing';
    return 'idle';
  }

  // ── drawing ──

  private dirty() {
    if (this.pending || this.left) return;
    this.pending = setTimeout(() => {
      this.pending = undefined;
      this.render();
    }, 50);
  }

  private modelName(): string {
    const c = this.config;
    if (!c) return '';
    return c.models.find((m) => m.provider === c.provider && m.id === c.model)?.name ?? c.model;
  }

  private status(): Status {
    const e = this.shown();
    const s = e?.stats;
    const ls = [...this.list].reverse().find((x) => x.stats)?.stats;
    let tps: number | null = s?.tps ?? null;
    if (e?.live && this.firstDelta) {
      const secs = (Date.now() - this.firstDelta) / 1000;
      tps = secs > 0.5 ? Math.round(this.chars / 4 / secs) : null;
    }
    const c = this.config;
    const voice = c?.voice ?? 'off';
    return {
      state: e?.error && !this.busy ? 'error' : this.busy || this.asks.length ? 'busy' : 'idle',
      tps,
      tokens: s ? { in: s.in, out: s.out, estimated: s.estimated } : null,
      cost: ls && !ls.unpriced ? ls.conv : null,
      ctx: ls?.window ? ls.ctx / ls.window : null,
      folder: folderOf(this.opts.cwd, homedir()),
      mode: this.asks.length ? 'waiting for you' : (MODES[this.trust] ?? this.trust),
      modeWarn: !!this.asks.length || this.trust === 'all',
      voice: c && !c.voiceReady && voice !== 'off' ? 'voice missing' : `voice ${voice}`,
      voiceWarn: !!c && !c.voiceReady && voice !== 'off',
      lang: (c?.chatLang ?? 'auto').toUpperCase(),
    };
  }

  private thinkingLine(): Line {
    const secs = Math.floor((Date.now() - (this.last?.at ?? Date.now())) / 1000);
    const lit = Math.floor(Date.now() / 333) % 4;
    return [...[0, 1, 2].map((i) => seg('•', S(i < lit ? 'accent' : 'off'))), seg(` thinking… ${secs} s`, DIM)];
  }

  private content(w: number): Line[] {
    const e = this.shown();
    const newest = e === this.last;
    const lines = exchangeLines(e, w, this.view, {
      asks: newest ? this.asks : [],
      chosen: this.chosen,
      notes: this.notes,
      bigButton: !this.busy && newest,
    });
    if (newest && this.thinking && !cardsOf(e as Ex).some((c) => c.kind === 'cmd' && c.cmd.state === 'running')) {
      // the stream's cursor waits as dots and seconds until the first word
      const i = lines.findIndex((l) => l.length === 1 && l[0].t === '█');
      if (i >= 0) lines[i] = this.thinkingLine();
    }
    return lines;
  }

  private inputHints(narrow: boolean): Line {
    const m = this.menu;
    if (this.listening) {
      const bars = '▁▂▃▅▇';
      const n = Math.max(0, Math.min(5, Math.round(this.level * 12)));
      return [
        seg('● listening ', S('error')),
        seg(bars.slice(0, n), S('accent')),
        seg(' · ', DIM),
        ...hints([['Ctrl+Space', 'stops']]),
      ];
    }
    if (this.asks.length)
      return hints([
        ['y', 'allow'],
        ['n', 'deny'],
        ...(this.asks[0].rule ? ([['a', 'always']] as [string, string][]) : []),
        ['←→', 'choose'],
      ]);
    if (m?.kind === 'history')
      return hints([
        ['Enter', 'sends'],
        ['Tab', 'edits'],
        ['Ctrl+R', 'older'],
        ['Esc', 'back'],
      ]);
    if (m)
      return hints([
        ['↑↓', 'choose'],
        ['Enter', m.kind === 'files' ? 'writes it' : 'runs'],
        ['Tab', 'writes'],
        ['Esc', 'closes'],
      ]);
    if (this.focus === 'panel')
      return hints([
        ['Tab', 'next card'],
        ['Enter', 'folds'],
        ['Esc', 'back to the field'],
      ]);
    if (this.editor.text.includes('\n'))
      return hints([
        ['Shift+Enter', 'new line'],
        ['Ctrl+V', 'paste image'],
        ['@', 'file'],
      ]);
    return narrow
      ? hints([
          ['/', 'cmds'],
          ['@', 'file'],
        ])
      : hints([
          ['/', 'commands'],
          ['@', 'file'],
          ['↑', 'history'],
          ['Ctrl+R', 'search'],
        ]);
  }

  private inputRight(): Line {
    const fast = this.config?.fast;
    return [
      seg('Fast', fast ? S('accent', { bold: true }) : DIM),
      seg(' · ', DIM),
      seg(`${this.modelName()} ▾`, S('title')),
      seg(' · ', DIM),
      ...(this.busy ? [seg('Esc', S('key')), seg(' stop', DIM)] : [seg('Enter', S('key')), seg(' send', DIM)]),
    ];
  }

  private chips(): Line {
    const out: Line = [];
    const chip = (t: string) => out.push(seg(` ${t} `, S('onChip', { bg: 'chip' })), seg(' '));
    for (let i = 0; i < this.images.length; i++) chip(`Image #${i + 1}`);
    for (const [i, p] of this.pastes.entries()) chip(`Pasted text #${i + 1} +${p.split('\n').length} lines`);
    for (const m of this.editor.text.matchAll(/(?:^|\s)@(\S+)/g))
      if (existsSync(join(this.opts.cwd, m[1]))) chip(`@${m[1]}`);
    return out.slice(0, -1);
  }

  private menuView(w: number): Line[] | null {
    const m = this.menu;
    if (!m) return null;
    if (m.kind === 'slash') {
      const sm = slashMenu(this.editor.text);
      if (!sm) return null;
      if (sm.unknown)
        return menuLines(
          [seg('Commands', S('title', { bold: true }))],
          [],
          [{ left: [seg(`No commands match "${sm.unknown}"`, DIM)] }],
          -1,
          w,
        );
      const rows: MenuRow[] = sm.items.map((it) => {
        if (!sm.command) {
          const c = it as Command;
          return {
            left: [seg(`/${c.name}`, S(c.danger ? 'error' : 'title', { bold: true })), seg(`  ${c.desc}`, DIM)],
          };
        }
        const c = it as MenuChoice;
        const on = this.currentChoice(sm.command, c);
        return {
          left: [
            seg(c.label, S('title', { bold: true })),
            ...(c.group ? [seg(`  ${c.group}`, DIM)] : []),
            ...(c.desc ? [seg(`  ${c.desc}`, DIM)] : []),
          ],
          right: on ? [seg('✓', S('key'))] : [],
        };
      });
      return menuLines(
        [seg(sm.command ? `/${sm.command}` : 'Commands', S('title', { bold: true }))],
        [seg(String(rows.length), DIM)],
        rows,
        m.sel,
        w,
      );
    }
    if (m.kind === 'files') {
      const list = this.fileMatches(m.query);
      const rows = list.slice(0, 200).map((p) => ({ left: [seg(p, S(p.endsWith('/') ? 'key' : 'title'))] }));
      return menuLines(
        [seg('Files', S('title', { bold: true }))],
        [seg(folderOf(this.opts.cwd, homedir()), DIM)],
        rows,
        m.sel,
        w,
      );
    }
    if (m.kind === 'history') {
      const found = searchSent(this.editor.history, m.query).slice(-50);
      const rows = found.map((t) => {
        const one = t.replace(/\n/g, ' ');
        const i = m.query ? one.toLowerCase().indexOf(m.query.toLowerCase()) : -1;
        const left: Line =
          i < 0
            ? [seg(one)]
            : [
                seg(one.slice(0, i)),
                seg(one.slice(i, i + m.query.length), S('command', { bold: true })),
                seg(one.slice(i + m.query.length)),
              ];
        const at = this.list.findLast((e) => e.ask === t)?.at;
        return { left, right: at ? [seg(new Date(at).toLocaleDateString(), S('quiet'))] : [] };
      });
      return menuLines([seg('History', S('title', { bold: true }))], [seg(`${rows.length}`, DIM)], rows, m.sel, w);
    }
    const rows = this.modelList(m.query).map((r): MenuRow => {
      if ('heading' in r)
        return {
          heading: true,
          left: [seg(r.heading, S('quiet', { bold: true })), ...(r.ready ? [] : [seg(' · not set up', S('command'))])],
        };
      if ('more' in r) return { left: [seg('More models and providers…', S('key'))] };
      return {
        left: [
          seg(r.name, S('title', { bold: true })),
          ...(r.tools ? [] : [seg('  no tools', S('tag', { bg: 'command' }))]),
        ],
        right: [seg(r.facts, DIM), ...(r.current ? [seg('  ✓', S('key'))] : [])],
      };
    });
    return menuLines(
      [seg('Model', S('title', { bold: true }))],
      [seg(m.query ? `"${m.query}"` : 'type to filter', DIM)],
      rows,
      m.sel,
      w,
    );
  }

  private currentChoice(command: string, c: MenuChoice): boolean {
    const cfg = this.config;
    if (!cfg) return false;
    if (command === 'voice') return cfg.voice === c.value;
    if (command === 'lang') return c.setting === 'chatLang' && cfg.chatLang === c.value;
    return false;
  }

  private fileMatches(q: string): string[] {
    this.files ??= listFiles(this.opts.cwd);
    return matchFiles(this.files, q);
  }
  private modelList(q: string): ModelRow[] {
    const c = this.config;
    return c ? modelRows(c.models, c.providers, { provider: c.provider, model: c.model }, q) : [{ more: true }];
  }

  render() {
    // nothing is drawn while the terminal is still being asked what it can do
    if (this.left || !this.started) return;
    clearTimeout(this.pending);
    this.pending = undefined;
    const l = this.layout();
    const one = !!this.opts.oneShot;
    const panelW = l.mode === 'wide' ? l.panelW : l.cols;
    const inner = l.mode === 'wide' ? innerOf(l) : Math.min(100, l.cols - 4);
    const content = this.content(inner);
    // what was read stays where it is while new lines come under it
    if (this.back > 0) this.back += content.length - this.lastContent;
    this.lastContent = content.length;
    // the input bar
    let inp = { lines: [] as Line[], row: 0, col: 0 };
    if (!one) {
      const search = this.menu?.kind === 'history';
      const view = search
        ? {
            rows: [this.menu?.kind === 'history' ? this.menu.query : ''],
            row: 0,
            col: [...(this.menu as { query: string }).query].length,
          }
        : this.editor.view(l.cols - 6);
      inp = inputLines({
        w: l.cols,
        rows: view.rows,
        row: view.row,
        col: view.col,
        placeholder: this.placeholderNow(),
        prefix: search ? 'search ' : '› ',
        chips: search ? [seg('History', S('title', { bold: true }))] : this.chips(),
        left: this.inputHints(l.cols < 100),
        right: this.inputRight(),
        focused: this.focus === 'field' && !this.asks.length && !this.menu,
      });
    }
    this.inputHeight = inp.lines.length;
    const h = heightsOf(l, content.length, inp.lines.length, l.mode === 'wide' ? this.grown : 0);
    if (l.mode === 'wide') this.grown = Math.max(this.grown, h.panel);
    const e = this.shown();
    const n = this.list.length;
    const title: Line =
      l.mode === 'wide' && e
        ? [seg(hhmm(e.at), S('title', { bold: true })), seg(' · ', DIM), seg(topicOf(e), S('title'))]
        : l.mode === 'bare'
          ? [seg('BMO', S('you', { bold: true })), seg(` · ${this.stateWord()}`, S('quiet'))]
          : [];
    const right: Line =
      e && l.mode !== 'stacked' ? [seg(`${this.sel + 1}/${n}${e !== this.last ? ' · → now' : ''}`, S('quiet'))] : [];
    // a card waiting for an answer shows from its top when the panel is too short for all of it
    const askTop = this.asks.length ? content.findIndex((x) => plain(x).startsWith('╭─ BMO asks')) : -1;
    const most = content.length - (h.panel - 2);
    const back = this.back === 0 && askTop >= 0 && askTop < most ? most - askTop : this.back;
    const panel = panelLines(title, right, content, h.panel, panelW, back);
    if (back === this.back) this.back = panel.back;
    const menu = this.menuView(panelW);
    if (menu) {
      const k = Math.min(menu.length, panel.lines.length);
      panel.lines.splice(panel.lines.length - k, k, ...menu.slice(menu.length - k));
    }
    const rows: Row[] = [];
    if (l.mode === 'wide') for (const p of panel.lines) rows.push({ col: l.panelCol, line: p });
    else {
      if (l.mode === 'stacked') {
        const info: Line[] = [
          [seg('BMO', S('you', { bold: true })), seg(` · ${this.stateWord()}`, S('quiet'))],
          e
            ? [seg(hhmm(e.at), S('title', { bold: true })), seg(` · ${topicOf(e)} · ${this.sel + 1}/${n}`, S('title'))]
            : [],
          this.runningChips(),
          [],
          [],
        ];
        for (let i = 0; i < STRIP; i++) rows.push({ col: 18, line: info[i] });
      }
      for (const p of panel.lines) rows.push({ col: 0, line: p });
    }
    for (const r of inp.lines) rows.push({ col: 0, line: r });
    rows.push({ col: 0, line: one ? this.oneShotStatus() : statusLine(this.status(), l.cols) });
    const cursor =
      !one && this.focus === 'field' && !this.asks.length
        ? { row: rows.length - 1 - inp.lines.length + inp.row, col: inp.col }
        : null;
    const art =
      l.mode === 'wide' && this.artOf(l) && this.stage
        ? {
            row: Math.max(0, h.stage - l.bmoH),
            col: 1,
            seq: () => {
              this.lastShot ??= this.stage?.still() ?? null;
              return this.lastShot && this.art ? this.art.draw(this.lastShot, 1, this.still) : '';
            },
          }
        : undefined;
    const before = this.screen.height;
    this.screen.draw(rows, cursor, art);
    if (l.mode === 'stacked' && (before !== this.screen.height || !this.faceShown)) {
      this.faceShown = null;
      this.face(l, true);
    }
  }

  private runningChips(): Line {
    const e = this.last;
    if (!e?.live) return [];
    const out: Line = [];
    for (const t of e.tools.filter((t) => t.ok === undefined).slice(-3))
      out.push(seg(` ${t.name} `, S('onChip', { bg: 'chip' })), seg(' '));
    return out;
  }

  private oneShotStatus(): Line {
    const s = this.status();
    const e = this.last;
    const who = e?.by ? ` · answered by ${e.by}` : this.modelName() ? ` · ${this.modelName()}` : '';
    return [
      seg(this.busy ? ' •' : ' ●', S(this.busy ? 'command' : 'accent')),
      seg(` ${s.tps === null ? '—' : s.tps}`),
      seg(' tok/s', DIM),
      seg(who, DIM),
      seg(' · ', DIM),
      seg(this.asks.length ? 'y allow · n deny' : 'Ctrl+C', S('key')),
      seg(this.asks.length ? '' : ' stops him', DIM),
    ];
  }

  private placeholderNow(): string {
    if (this.asks.length) return this.asks[0].admin ? 'y to allow, Esc to deny' : 'Enter to allow, Esc to deny';
    if (!this.woke) return 'BMO is waking up…';
    if (this.busy) return 'BMO answers… type the next message, Esc stops him';
    return this.placeholder || 'Write to BMO…';
  }

  // ── the daemon ──

  private onEvent(ev: Record<string, unknown>) {
    const one = !!this.opts.oneShot;
    if (ev.type === 'user' && one && !this.mine) {
      if (String(ev.text).startsWith(this.opts.oneShot?.trim() ?? '')) this.mine = true;
      else return;
    }
    // `bmo "…"` follows its own turn only
    const turnEvent = [
      'user',
      'delta',
      'replace',
      'tool',
      'toolDone',
      'cmd',
      'out',
      'done',
      'error',
      'ask',
      'answered',
    ];
    if (one && !this.mine && turnEvent.includes(String(ev.type)) && ev.type !== 'error') return;
    if (ev.type !== 'level') this.wake();
    this.stage?.hear(ev);
    const e = this.last;
    switch (ev.type) {
      case 'history': {
        this.woke = true;
        if (one) break;
        const list = fromHistory(ev.messages as Message[], !!ev.busy, String(ev.reply ?? ''), (ev.cmds as Cmd[]) ?? []);
        this.list = list;
        this.sel = list.length - 1;
        this.busy = !!ev.busy;
        if (this.stage) this.stage.busy = this.busy;
        this.editor.remember(asked(list));
        break;
      }
      case 'config':
        this.config = ev as unknown as Config;
        break;
      case 'trust':
        this.trust = String(ev.level ?? this.trust);
        break;
      case 'user': {
        const shown = this.shown();
        if (shown && !this.committed.has(shown.at) && !one) {
          this.committed.add(shown.at);
          this.screen.commit(committedLines(shown, this.cols));
        }
        const x = newEx(Number(ev.at), String(ev.text), String(ev.session ?? ''));
        x.live = true;
        this.list.push(x);
        this.sel = this.list.length - 1;
        this.view = { open: {}, all: false, focus: null, autoOpen: false };
        this.back = 0;
        this.grown = 0;
        this.notes = [];
        this.placeholder = '';
        this.busy = true;
        this.firstDelta = 0;
        this.chars = 0;
        if (this.stage) this.stage.busy = true;
        this.editor.sent(x.ask);
        break;
      }
      case 'delta':
        if (e?.live) {
          e.reply += String(ev.text);
          this.firstDelta ||= Date.now();
          this.chars += String(ev.text).length;
        }
        break;
      case 'replace':
        if (e?.live) e.reply = String(ev.text);
        break;
      case 'tool':
        if (e?.live)
          e.tools.push({
            name: String(ev.name).replace(/^mcp__.+?__/, ''),
            ...(ev.input ? { input: String(ev.input) } : {}),
            ...(ev.id ? { id: String(ev.id) } : {}),
          });
        break;
      case 'toolDone': {
        const t = e?.tools.find((x) => x.id === ev.id);
        if (t) t.ok = !!ev.ok;
        break;
      }
      case 'cmd':
        if (e) withCmd(e, ev.cmd as Cmd);
        break;
      case 'out':
        if (e) withOutput(e, String(ev.id), String(ev.text));
        break;
      case 'ask':
        this.asks.push(ev as unknown as Ask);
        if (this.asks.length === 1) this.showAsk();
        break;
      case 'answered':
        this.asks = this.asks.filter((a) => a.id !== ev.id);
        if (this.asks.length) this.showAsk();
        break;
      case 'done':
        if (e?.live) {
          e.live = false;
          if (ev.text) e.reply = String(ev.text);
          e.stats = ev.stats as Stats | undefined;
          if (Array.isArray(ev.cmds) && ev.cmds.length)
            e.cmds = (ev.cmds as Cmd[]).map((c) => ({ ...e.cmds.find((x) => x.id === c.id), ...c }));
          e.by = String(ev.by ?? '');
          for (const t of e.tools) t.ok ??= true;
        }
        this.busy = false;
        if (this.stage) this.stage.busy = false;
        if (one) this.endOneShot(0);
        break;
      case 'error': {
        const message = String(ev.message);
        if (e?.live || (one && this.busy)) {
          if (e) {
            e.error = { message, fix: ev.fix ? String(ev.fix) : undefined };
            e.live = false;
          }
          this.busy = false;
          if (this.stage) {
            this.stage.busy = false;
            this.stage.play('mood:tired');
          }
          if (one && !e) this.notes.push(`bmo: ${message}`);
          if (one) this.endOneShot(1);
        } else this.notes.push(`✗ ${message}`);
        break;
      }
      case 'exported':
        this.notes.push(ev.error ? `✗ ${ev.error}` : `Copied ${ev.count} messages.`);
        break;
      case 'deleted': {
        const i = this.list.findIndex((x) => x.at === ev.at);
        if (i >= 0) {
          this.list.splice(i, 1);
          this.sel = Math.min(this.sel, this.list.length - 1);
        }
        break;
      }
      case 'rizz':
        if (ev.line) this.notes.push(`BMO: "${ev.line}"`);
        break;
      case 'listen':
        this.listening = !!ev.on;
        break;
      case 'level':
        this.level = Number(ev.rms) || 0;
        break;
      case 'heard':
        if (ev.text) this.editor.insert(String(ev.text));
        break;
      default:
        return;
    }
    this.dirty();
  }

  private showAsk() {
    this.askAt = Date.now();
    this.chosen = this.asks[0]?.admin ? null : 'allow';
    this.stage?.stop();
    this.menu = null;
  }

  private ended = false;
  private endOneShot(code: number) {
    if (this.ended) return;
    this.ended = true;
    const at = Date.now();
    const wait = setInterval(() => {
      if (code || !this.stage?.acting || Date.now() - at > LAST_MOVE_MS || this.opts.still) {
        clearInterval(wait);
        this.leave(code);
      }
    }, 50);
  }

  // ── keys ──

  private onData = (data: Buffer) => {
    for (const k of this.keys.push(data.toString())) {
      if (k.combo === 'reply') {
        if (this.replyWait) {
          const w = this.replyWait;
          this.replyWait = null;
          w(k.text ?? '');
        } else this.replies.push(k.text ?? '');
        continue;
      }
      if (this.left || this.leaving) continue;
      this.wake();
      this.key(k);
    }
    if (!this.left) this.render();
  };

  private onResize = () => {
    this.screen.resize(this.rows, this.cols);
    this.faceShown = null;
    this.grown = 0;
    this.render();
  };

  private key(k: Key) {
    if (this.asks.length) return this.askKey(k);
    if (this.opts.oneShot) {
      if (k.combo === 'ctrl+c' || k.combo === 'escape') {
        this.write({ type: 'abort' });
        this.leave(130);
      }
      return;
    }
    if (this.menu && this.menuKey(k)) return;
    if (this.focus === 'panel') return this.panelKey(k);
    this.fieldKey(k);
  }

  private answer(choice: Choice) {
    const a = this.asks.shift();
    if (!a) return;
    if (this.local[a.id]) {
      if (choice !== 'deny') this.local[a.id]();
      delete this.local[a.id];
    } else
      this.write({
        type: 'answer',
        id: a.id,
        yes: choice !== 'deny',
        ...(choice === 'always' ? { always: true } : {}),
      });
    if (this.asks.length) this.showAsk();
  }

  private askKey(k: Key) {
    if (k.combo === 'ctrl+c') return this.answer('deny');
    if (Date.now() - this.askAt < ASK_GUARD_MS) return;
    const a = this.asks[0];
    const order: Choice[] = a.rule ? ['deny', 'allow', 'always'] : ['deny', 'allow'];
    const ch = k.combo === 'char' ? (k.text ?? '').toLowerCase() : '';
    if (ch === 'y') return this.answer('allow');
    if (ch === 'n' || k.combo === 'escape') return this.answer('deny');
    if (ch === 'a' && a.rule) return this.answer('always');
    if (this.opts.oneShot) return;
    if (k.combo === 'left' || k.combo === 'right') {
      const i = this.chosen ? order.indexOf(this.chosen) : 1;
      this.chosen = order[Math.max(0, Math.min(order.length - 1, i + (k.combo === 'left' ? -1 : 1)))];
    } else if (k.combo === 'enter' && this.chosen && !(a.admin && this.chosen !== 'deny')) this.answer(this.chosen);
  }

  private focusables(): string[] {
    const e = this.shown();
    if (!e) return [];
    const keys = cardsOf(e).map((c) => c.key);
    return keys;
  }

  private panelKey(k: Key) {
    const keys = this.focusables();
    const i = keys.indexOf(this.view.focus ?? '');
    if (k.combo === 'escape' || !keys.length) {
      this.focus = 'field';
      this.view.focus = null;
      return;
    }
    if (k.combo === 'tab' || k.combo === 'shift+tab' || k.combo === 'down' || k.combo === 'up') {
      const d = k.combo === 'tab' || k.combo === 'down' ? 1 : -1;
      this.view.focus = keys[(i + d + keys.length) % keys.length];
      return;
    }
    const card = cardsOf(this.shown() as Ex).find((c) => c.key === this.view.focus);
    if (!card) return;
    if (k.combo === 'enter' || k.combo === 'space') {
      const was = this.view.open[card.key];
      this.view.open[card.key] = !(was ?? false);
    } else if (k.combo === 'char' && k.text === 'c') {
      const text =
        card.kind === 'cmd'
          ? card.cmd.out?.trim()
            ? card.cmd.out
            : card.cmd.command
          : (card.tool.input ?? card.tool.name);
      this.term.output.write(`\x1b]52;c;${Buffer.from(text).toString('base64')}\x07`);
      this.notes = ['Copied.'];
    } else if (k.combo === 'char' && k.text === 'x' && card.kind === 'cmd' && card.cmd.state === 'running')
      this.write({ type: 'stop', id: card.cmd.id });
    else if (k.combo === 'ctrl+o') this.view.all = !this.view.all;
  }

  private refreshMenu() {
    const t = this.editor.text;
    if (this.menu?.kind === 'history' || this.menu?.kind === 'model') return;
    if (t === this.dismissed) {
      this.menu = null;
      return;
    }
    this.dismissed = '';
    if (t.startsWith('/') && !t.includes('\n') && slashMenu(t)) {
      if (this.menu?.kind !== 'slash') this.menu = { kind: 'slash', sel: 0 };
      return;
    }
    // the word under the cursor starts with @
    const before = [...t].slice(0, this.editor.at).join('');
    const m = /(?:^|\s)@(\S*)$/.exec(before);
    if (m) {
      const from = before.length - m[1].length - 1;
      if (this.menu?.kind !== 'files' || this.menu.query !== m[1])
        this.menu = { kind: 'files', sel: 0, query: m[1], from };
      return;
    }
    this.menu = null;
  }

  private menuCount(): number {
    const m = this.menu;
    if (!m) return 0;
    if (m.kind === 'slash') return slashMenu(this.editor.text)?.items.length ?? 0;
    if (m.kind === 'files') return Math.min(200, this.fileMatches(m.query).length);
    if (m.kind === 'history') return searchSent(this.editor.history, m.query).slice(-50).length;
    return this.modelList(m.query).length;
  }

  // true when the menu took the key
  private menuKey(k: Key): boolean {
    const m = this.menu as Menu;
    const n = this.menuCount();
    const move = (d: number) => {
      m.sel = Math.max(0, Math.min(n - 1, m.sel + d));
      if (m.kind === 'model') {
        const rows = this.modelList(m.query);
        while (rows[m.sel] && 'heading' in rows[m.sel]) m.sel = Math.max(0, Math.min(n - 1, m.sel + (d || 1)));
      }
    };
    if (k.combo === 'up' || k.combo === 'ctrl+p' || (m.kind === 'history' && k.combo === 'ctrl+r')) {
      move(-1);
      return true;
    }
    if (k.combo === 'down' || k.combo === 'ctrl+n') {
      move(1);
      return true;
    }
    if (k.combo === 'escape') {
      if (m.kind === 'history') this.editor.set(m.draft);
      else if (m.kind !== 'model') this.dismissed = this.editor.text;
      this.menu = null;
      return true;
    }
    if (m.kind === 'slash') {
      const sm = slashMenu(this.editor.text);
      if (!sm) return false;
      const item = sm.items[m.sel];
      if (k.combo === 'tab' && item) {
        this.editor.set(slashTab(sm, item));
        m.sel = 0;
        this.refreshMenu();
        return true;
      }
      if (k.combo === 'enter') {
        if (sm.unknown || !item) return true;
        if (!sm.command && CHOICES[(item as Command).name]) {
          this.editor.set(`/${(item as Command).name} `);
          m.sel = 0;
          return true;
        }
        const name = sm.command || (item as Command).name;
        const value = sm.command ? (item as MenuChoice).value : '';
        const setting = sm.command ? (item as MenuChoice).setting : undefined;
        this.editor.clear();
        this.menu = null;
        this.command(name, value, setting);
        return true;
      }
      return false;
    }
    if (m.kind === 'files') {
      if (k.combo === 'tab' || k.combo === 'enter') {
        const path = this.fileMatches(m.query)[m.sel];
        if (path) {
          const chars = [...this.editor.text];
          const end = m.from + 1 + [...m.query].length;
          const text = `${chars.slice(0, m.from).join('')}@${path}${path.endsWith('/') ? '' : ' '}`;
          this.editor.set(text + chars.slice(end).join(''));
          this.editor.at = [...text].length;
        }
        this.menu = null;
        this.refreshMenu();
        return true;
      }
      return false;
    }
    if (m.kind === 'history') {
      const found = searchSent(this.editor.history, m.query).slice(-50);
      if (k.combo === 'enter' || k.combo === 'tab') {
        const t = found[m.sel];
        this.menu = null;
        if (t !== undefined) {
          this.editor.set(t);
          if (k.combo === 'enter') this.send();
        } else this.editor.set(m.draft);
        return true;
      }
      if (k.combo === 'backspace') m.query = [...m.query].slice(0, -1).join('');
      else if (k.combo === 'char') m.query += k.text ?? '';
      else return true;
      m.sel = Math.max(0, searchSent(this.editor.history, m.query).slice(-50).length - 1);
      return true;
    }
    // the models
    if (k.combo === 'enter') {
      const r = this.modelList(m.query)[m.sel];
      this.menu = null;
      if (r && 'more' in r) this.openSettings('brain');
      else if (r && 'id' in r) {
        this.write({ type: 'set', provider: r.provider, model: r.id });
        this.notes = [`BMO thinks with ${r.name} from the next message.`];
      }
      return true;
    }
    if (k.combo === 'backspace') m.query = [...m.query].slice(0, -1).join('');
    else if (k.combo === 'char') m.query += k.text ?? '';
    else return k.combo === 'tab';
    m.sel = this.modelList(m.query).findIndex((r) => 'id' in r);
    if (m.sel < 0) m.sel = 0;
    return true;
  }

  private openModels() {
    const rows = this.modelList('');
    const cur = rows.findIndex((r) => 'current' in r && r.current);
    this.menu = { kind: 'model', sel: Math.max(0, cur < 0 ? rows.findIndex((r) => 'id' in r) : cur), query: '' };
  }

  private openSettings(section = '') {
    try {
      spawn('dms', ['ipc', 'call', 'heybmo', 'openSettings', ...(section ? [section] : [])], {
        stdio: 'ignore',
        detached: true,
      })
        .on('error', () => {})
        .unref();
      this.notes = ["BMO's settings open in his window."];
    } catch {
      this.notes = ['No DMS to open the settings in.'];
    }
  }

  private command(name: string, value = '', setting?: string): void {
    const play = (clip: string) => this.stage?.play(clip) || this.notes.push(`BMO has no ${clip} here.`);
    const random = (list: string[]) => list[Math.floor(Math.random() * list.length)];
    this.notes = [];
    switch (name) {
      case 'export':
        this.write({ type: 'export' });
        break;
      case 'new':
        this.write({ type: 'new' });
        this.placeholder = 'A new conversation: write to BMO…';
        this.notes = ['A new conversation starts with the next message.'];
        break;
      case 'model':
        this.openModels();
        break;
      case 'lang':
        if (!value) {
          this.command('help');
          return;
        }
        if (setting === 'voiceLang') this.notes = [`Dictation: ${value}.`];
        else {
          this.write({ type: 'set', chatLang: value });
          this.notes = [`Replies: ${value}.`];
        }
        break;
      case 'voice':
        if (value) {
          this.write({ type: 'set', voice: value });
          this.notes = [`Voice: ${value}.`];
        }
        break;
      case 'act':
        if (value) play(value);
        break;
      case 'dance':
        if (this.stage) {
          this.stage.groove = !this.stage.groove;
          this.notes = [this.stage.groove ? 'BMO dances. /dance again stops him.' : 'BMO stops dancing.'];
        }
        break;
      case 'stop':
        this.write({ type: 'abort' });
        break;
      case 'settings':
        this.openSettings();
        break;
      case 'fast':
        this.write({ type: 'set', fast: !this.config?.fast });
        this.notes = [`Fast ${this.config?.fast ? 'off' : 'on'}.`];
        break;
      case 'fall':
        play(`fall:${value || random(CHOICES.fall.map((c) => c.value))}`);
        break;
      case 'swap':
        play('swap');
        break;
      case 'poke':
        play(`poke:${value || 'body'}`);
        break;
      case 'help':
        this.notes = HELP.split('\n');
        break;
      case 'exit':
        this.bye();
        break;
      case 'clear': {
        const id = `local:clear:${Date.now()}`;
        this.local[id] = () => {
          this.write({ type: 'clear' });
          this.notes = ['The history is erased, here and in the Island.'];
        };
        this.asks.push({
          id,
          title: 'erase the history',
          detail: 'Erase the whole history, here and in the Island?',
          why: 'This cannot be undone.',
          admin: true,
          kind: 'clear',
          rule: '',
        });
        this.showAsk();
        break;
      }
    }
  }

  private pasteImage(): boolean {
    const types = spawnSync('wl-paste', ['--list-types'], { encoding: 'utf8', timeout: 2000 });
    const type = (types.stdout ?? '').split('\n').find((t) => /^image\/(png|jpeg|webp)$/.test(t.trim()));
    if (!type) return false;
    const img = spawnSync('wl-paste', ['--type', type.trim()], { timeout: 5000, maxBuffer: 64 << 20 });
    if (!img.stdout?.length) return false;
    const dir = process.env.XDG_RUNTIME_DIR || '/tmp';
    const path = join(dir, `heybmo-paste-${Date.now()}.${type.trim().split('/')[1]}`);
    writeFileSync(path, img.stdout, { mode: 0o600 });
    this.images.push(path);
    return true;
  }

  private paste(text: string) {
    const one = text.trim();
    // a picture's path: attached
    const path = one.startsWith('/') || one.startsWith('~') ? one.replace(/^~/, homedir()) : join(this.opts.cwd, one);
    if (!one.includes('\n') && IMAGE.test(one) && existsSync(path)) {
      this.images.push(path);
      return;
    }
    const lines = text.split('\n').length;
    if (lines > 10) {
      this.pastes.push(text);
      this.editor.insert(`[Pasted text #${this.pastes.length} +${lines} lines]`);
    } else this.editor.insert(text);
  }

  private send() {
    let text = this.editor.text;
    const trimmed = text.trim();
    if (trimmed.startsWith('/') && !trimmed.includes('\n')) {
      const m = /^\/(\w+)\s*(.*)$/.exec(trimmed);
      const sm = slashMenu(trimmed);
      if (!m || sm?.unknown) return;
      this.editor.clear();
      this.menu = null;
      const choice = CHOICES[m[1]]?.find((c) => `${c.arg ?? c.value}` === m[2] || c.value === m[2]);
      return this.command(m[1], choice?.value ?? m[2], choice?.setting);
    }
    if (this.busy) return;
    if (!trimmed && !this.images.length) return;
    this.pastes.forEach((p, i) => {
      text = text.replace(new RegExp(`\\[Pasted text #${i + 1} \\+\\d+ lines\\]`), () => p);
    });
    this.write({ type: 'say', text, cwd: this.opts.cwd, ...(this.images.length ? { images: this.images } : {}) });
    this.sentHere++;
    this.editor.clear();
    this.images = [];
    this.pastes = [];
    this.menu = null;
    this.focus = 'field';
  }

  private fieldKey(k: Key) {
    const ed = this.editor;
    const empty = ed.empty;
    const c = k.combo;
    if (c !== 'escape') this.armedEsc = 0;
    if (c !== 'ctrl+c') this.armedC = 0;
    switch (c) {
      case 'char':
        ed.insert(k.text ?? '');
        break;
      case 'paste':
        this.paste(k.text ?? '');
        break;
      case 'enter':
        if (ed.text.endsWith('\\') && ed.at === [...ed.text].length) {
          ed.backspace();
          ed.insert('\n');
        } else this.send();
        break;
      case 'shift+enter':
      case 'alt+enter':
      case 'ctrl+j':
        ed.insert('\n');
        break;
      case 'backspace':
        if (ed.at === 0 && (this.images.length || this.pastes.length)) {
          if (this.images.length) this.images.pop();
          else this.pastes.pop();
        } else ed.backspace();
        break;
      case 'delete':
      case 'ctrl+delete':
        ed.del();
        break;
      case 'left':
        if (empty) this.sel = Math.max(0, this.sel - 1);
        else ed.left();
        if (empty) this.back = 0;
        break;
      case 'right':
        if (empty) this.sel = Math.min(this.list.length - 1, this.sel + 1);
        else ed.right();
        if (empty) this.back = 0;
        break;
      case 'home':
      case 'ctrl+a':
        ed.home();
        break;
      case 'end':
        if (empty) this.back = 0;
        else ed.end();
        break;
      case 'ctrl+e':
        ed.end();
        break;
      case 'ctrl+w':
      case 'alt+backspace':
        ed.killWord();
        break;
      case 'ctrl+u':
        ed.killStart();
        break;
      case 'ctrl+k':
        ed.killEnd();
        break;
      case 'alt+b':
      case 'ctrl+left':
        ed.wordLeft();
        break;
      case 'alt+f':
      case 'ctrl+right':
        ed.wordRight();
        break;
      case 'up':
        if (!ed.up()) ed.older();
        break;
      case 'down':
        if (!ed.down()) ed.newer();
        break;
      case 'ctrl+r':
        this.menu = {
          kind: 'history',
          sel: Math.max(0, searchSent(ed.history, '').slice(-50).length - 1),
          query: '',
          draft: ed.text,
        };
        return;
      case 'alt+p':
        this.openModels();
        return;
      case 'tab':
        if (empty && this.focusables().length) {
          this.focus = 'panel';
          this.view.focus = this.focusables()[0];
        }
        return;
      case 'shift+tab': {
        const level = this.trust === 'ask' ? 'readonly' : 'ask';
        this.write({ type: 'trust', level });
        this.trust = level;
        return;
      }
      case 'ctrl+o':
        this.view.all = !this.view.all;
        return;
      case 'pageup':
        this.back += Math.max(1, this.rows - 12);
        return;
      case 'pagedown':
        this.back = Math.max(0, this.back - Math.max(1, this.rows - 12));
        return;
      case 'escape':
        if (this.busy) this.write({ type: 'abort' });
        else if (!empty) {
          if (Date.now() - this.armedEsc < 1000) {
            ed.clear();
            this.armedEsc = 0;
          } else this.armedEsc = Date.now();
        }
        return;
      case 'ctrl+c':
        if (this.busy) this.write({ type: 'abort' });
        else if (!empty) ed.clear();
        else if (Date.now() - this.armedC < 2000) return this.bye();
        else {
          this.armedC = Date.now();
          this.notes = ['Ctrl+C again to leave.'];
          setTimeout(() => {
            if (this.notes[0] === 'Ctrl+C again to leave.') {
              this.notes = [];
              this.dirty();
            }
          }, 2000);
        }
        return;
      case 'ctrl+d':
        if (empty) this.bye();
        else ed.del();
        return;
      case 'ctrl+l':
        this.screen.invalidate();
        this.faceShown = null;
        return;
      case 'ctrl+space':
        this.write(this.listening ? { type: 'listen', on: false } : { type: 'listen', on: true });
        this.listening = !this.listening;
        return;
      case 'ctrl+v':
        if (!this.pasteImage()) {
          const t = spawnSync('wl-paste', ['--no-newline'], { encoding: 'utf8', timeout: 2000 });
          if (t.stdout) this.paste(t.stdout);
        }
        break;
      default:
        return;
    }
    this.refreshMenu();
  }
}

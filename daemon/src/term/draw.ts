// The live block's parts as lines of cells (SPEC §4): boxes, the tool cards and their output or diff, the
// permission card, the error card, the exchange in the panel, the input bar, the menus and the status bar.
import type { Cmd } from '../../../shared/protocol.ts';
import { type Card, cardsOf, type Ex, mainArg } from './exchange.ts';
import { mdLines } from './md.ts';
import {
  cut,
  type Line,
  pad,
  plain,
  type Role,
  type Style,
  seg,
  spread,
  textWidth,
  width,
  wrapLine,
  wrapText,
} from './style.ts';

const S = (fg: Role, more: Style = {}): Style => ({ fg, ...more });
const DIM = S('dim');

// A rounded box w cells wide: its title left and a note right in the top edge, its body padded inside
export function box(title: Line, right: Line, body: Line[], w: number, border: Role, bottom: Line = []): Line[] {
  const b = S(border);
  const head = right.length ? [seg(' '), ...right, seg(' ─╮', b)] : [seg('╮', b)];
  const room = w - 3 - width(head) - 1;
  const t = cut(title, Math.max(0, room));
  const top: Line = [seg('╭─ ', b), ...t, seg(` ${'─'.repeat(Math.max(0, room - width(t)))}`, b), ...head];
  const foot = bottom.length ? cut(bottom, w - 6) : [];
  const bot: Line = foot.length
    ? [seg('╰─ ', b), ...foot, seg(` ${'─'.repeat(Math.max(0, w - 5 - width(foot)))}╯`, b)]
    : [seg(`╰${'─'.repeat(w - 2)}╯`, b)];
  return [top, ...body.map((l) => [seg('│ ', b), ...pad(l, w - 4), seg(' │', b)]), bot];
}

// keys and their words for an edge: "Enter folds · c copies"
export function hints(list: [string, string][]): Line {
  const out: Line = [];
  list.forEach(([k, what], i) => {
    if (i) out.push(seg(' · ', DIM));
    out.push(seg(k, S('key')), seg(` ${what}`, DIM));
  });
  return out;
}

const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const firstLine = (s: string) => s.split('\n')[0];

// A card's label: a command as the Island writes it, a tool as its name and its main argument
export function labelOf(c: Card): Line {
  if (c.kind === 'tool') {
    const arg = mainArg(c.tool.input);
    return [seg(c.tool.name, S('title')), ...(arg ? [seg(`  ${firstLine(arg)}`, S('quiet'))] : [])];
  }
  const k = c.cmd.kind ?? '';
  const cmd = firstLine(c.cmd.command);
  if (k === '' || k === 'shell') return [seg('$ ', S('command')), seg(cmd, S('command'))];
  if (k === 'read' || k === 'write') return [seg(`${k} ${cmd}`, S('command'))];
  return [seg(`${k} `, S('command')), seg(cmd, S('quiet'))];
}

// A card's state, right-aligned (SPEC §4.3's table)
export function stateOf(c: Card, live: boolean): Line {
  if (c.kind === 'tool') {
    if (c.tool.ok === undefined) return live ? [seg('running…', S('key'))] : [seg('cut short', DIM)];
    return c.tool.ok ? [seg('✓', S('key'))] : [seg('✗ failed', S('error'))];
  }
  const m: Cmd = c.cmd;
  const auto = m.auto ? [seg('auto · ', DIM)] : [];
  if (m.state === 'running') return [...auto, seg('running…', S('key'))];
  if (m.state === 'ask') return [seg('waiting', S('command'))];
  if (m.state === 'denied') return [seg('denied', DIM)];
  if (m.fixed) return [seg('fixed by BMO', DIM)];
  if (m.failed) return [...auto, seg('✗ failed', S('error'))];
  if (m.code !== undefined && m.code !== 0) return [...auto, seg(`✗ exit ${m.code}`, S('error'))];
  const more: string[] = [];
  if (!m.auto) more.push('allowed');
  if (m.code === 0 && !m.auto) more.push('exit 0');
  if (c.ms !== undefined && c.ms > 100) more.push(secs(c.ms));
  return [...auto, seg('✓', S('key')), ...(more.length ? [seg(` ${more.join(' · ')}`, DIM)] : [])];
}

// A unified diff, when a text is one
export function isDiff(text: string): boolean {
  return /^@@ -\d+/m.test(text);
}
export function diffLines(text: string, w: number, max = 16): Line[] {
  const out: Line[] = [];
  let a = 0;
  let b = 0;
  let changes = 0;
  let hidden = 0;
  for (const raw of text.split('\n')) {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(raw);
    if (h) {
      a = Number(h[1]);
      b = Number(h[2]);
      continue;
    }
    if (/^(---|\+\+\+|diff |index )/.test(raw) || !a) continue;
    const sign = raw[0];
    if (sign !== '+' && sign !== '-' && sign !== ' ') continue;
    if (sign !== ' ') changes++;
    if (out.length >= max) {
      if (sign !== ' ') hidden++;
      continue;
    }
    const n = sign === '+' ? b : a;
    const style = sign === '+' ? S('addFg', { bg: 'addBg' }) : sign === '-' ? S('delFg', { bg: 'delBg' }) : S('output');
    const num = seg(String(n).padStart(4), sign === ' ' ? DIM : style);
    out.push(
      pad(
        [num, seg(` ${sign === '-' ? '−' : sign} `, style), seg(raw.slice(1), style)],
        w,
        sign === ' ' ? undefined : style,
      ),
    );
    if (sign !== '+') a++;
    if (sign !== '-') b++;
  }
  if (hidden) out.push([seg(`⋯ ${hidden} more change${hidden > 1 ? 's' : ''}`, DIM)]);
  return changes ? out : [];
}

// A command's output: at most 12 rows (the first 2 and the last 9 around a note), all of it when asked
export function outputLines(out: string, w: number, all: boolean): Line[] {
  const lines = out.replace(/\n+$/, '').split('\n');
  const row = (t: string): Line => cut([seg(t.replace(/\t/g, '  '), S('output'))], w);
  if (all || lines.length <= 12) return lines.map(row);
  return [
    ...lines.slice(0, 2).map(row),
    [seg(`⋯ ${lines.length - 11} lines hidden · `, DIM), seg('Ctrl+O', S('key')), seg(' shows the whole output', DIM)],
    ...lines.slice(-9).map(row),
  ];
}

export type CardView = { open: boolean; focus: boolean; all: boolean };

// A card: one row folded, a box open (a command that runs for over a second: its last 3 lines, live)
export function cardLines(c: Card, w: number, v: CardView, live: boolean): Line[] {
  const label = labelOf(c);
  const state = stateOf(c, live);
  const caret = seg(v.open ? '▾ ' : '▸ ', S(v.focus ? 'accent' : 'quiet'));
  if (!v.open) return [spread([caret, ...label], state, w)];
  let body: Line[] = [];
  if (c.kind === 'cmd') {
    const m = c.cmd;
    if (m.why) body.push(...wrapText(m.why, w - 4, S('key')));
    const text = m.out ?? '';
    if (isDiff(text)) body.push(...diffLines(text, w - 4));
    else if (m.state === 'running' && !v.all) {
      const last = text.replace(/\n+$/, '').split('\n').slice(-3);
      while (last.length < 3) last.push('');
      body.push(...last.map((t) => cut([seg(t, S('output'))], w - 4)));
    } else if (text.trim()) body.push(...outputLines(text, w - 4, v.all));
    if (m.failed) body.push(...wrapText(m.failed, w - 4, S('error')));
    if (!body.length) body = [[seg(m.command, S('output'))]];
  } else body = wrapText(c.tool.input ?? '', w - 4, S('output'));
  const bottom = v.focus
    ? hints([
        ['Enter', 'folds'],
        ['c', 'copies'],
        ...(c.kind === 'cmd' && c.cmd.state === 'running' ? ([['x', 'stops']] as [string, string][]) : []),
        ['Tab', 'next card'],
        ['Esc', 'back to the field'],
      ])
    : [];
  return box([caret, ...label], state, body, w, v.focus ? 'accent' : 'line', bottom);
}

// A text cut every w cells, an empty one kept
function chunks(s: string, w: number): string[] {
  const out: string[] = [];
  let cur = '';
  let n = 0;
  for (const ch of s) {
    const c = textWidth(ch);
    if (n + c > w) {
      out.push(cur);
      cur = '';
      n = 0;
    }
    cur += ch;
    n += c;
  }
  out.push(cur);
  return out;
}

export type Ask = {
  id: string;
  title: string;
  detail: string;
  why: string;
  admin: boolean;
  kind: string;
  rule: string;
};
export type Choice = 'deny' | 'allow' | 'always';

// The permission card (SPEC §4.4): what is asked, the exact command or diff, the buttons and their keys
export function askLines(a: Ask, w: number, chosen: Choice | null, nth: string): Line[] {
  const iw = w - 4;
  const body: Line[] = [];
  if (a.admin)
    body.push([
      seg(' admin ', S('tag', { bg: 'command', bold: true })),
      seg('  the system asks your password, never BMO', S('command')),
    ]);
  if (a.why) body.push(...wrapText(a.why, iw, S('key')));
  body.push([]);
  if (isDiff(a.detail)) body.push(...diffLines(a.detail, iw, 40));
  else {
    // the command whole, wrapped anywhere, never cut
    const shell = a.kind === '' || a.kind === 'shell';
    let first = true;
    for (const para of a.detail.split('\n'))
      for (const piece of chunks((first && shell ? '$ ' : '') + para, iw)) {
        body.push(first && shell ? [seg('$ ', S('command')), seg(piece.slice(2), S('ask'))] : [seg(piece, S('ask'))]);
        first = false;
      }
  }
  body.push([]);
  const btn = (c: Choice, text: string, key: string, style: Style): Line => [
    seg(chosen === c ? '›' : ' ', S('accent')),
    seg(` ${text} `, style),
    seg(`${key} `, { ...style, bold: false, fg: c === 'allow' ? style.fg : 'key' }),
  ];
  const buttons: Line = [
    ...btn('deny', 'Deny', 'Esc', S('title', { bg: 'button' })),
    seg('  '),
    ...btn('allow', 'Allow', a.admin ? 'y' : 'Enter', S('onAccent', { bg: 'accent', bold: true })),
  ];
  if (a.rule) buttons.push(seg('  '), ...btn('always', `Always allow "${a.rule}"`, 'a', S('onChip', { bg: 'chip' })));
  body.push(...(width(buttons) <= iw ? [buttons] : wrapLine(buttons, iw)));
  if (a.rule) {
    body.push([]);
    body.push(
      ...wrapText(
        `Always allow runs every “${a.rule}” command without asking. Settings › Permissions lists them.`,
        iw,
        S('quiet'),
      ),
    );
  }
  return box(
    [seg('BMO asks', S('title', { bold: true })), seg(` · ${a.title}`, S('title'))],
    [...(nth ? [seg(`${nth} · `, DIM)] : []), seg('waiting', S('command'))],
    body,
    w,
    'accent',
  );
}

// An error card: what failed, the way out
export function errorLines(message: string, w: number, fix: boolean, time: string): Line[] {
  const body = wrapText(message, w - 4);
  if (fix)
    body.push([], [seg(' Open settings ', S('onAccent', { bg: 'accent', bold: true })), seg(' Enter', S('key'))]);
  return box([seg('✗ BMO could not answer', S('error', { bold: true }))], [seg(time, DIM)], body, w, 'error');
}

export type PanelView = {
  open: Record<string, boolean>;
  all: boolean;
  focus: string | null;
  autoOpen: boolean;
};

export const hhmm = (at: number): string => {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

// Whether a card is open: as the user left it, else open while it runs for over a second or when it failed
export function isOpen(c: Card, view: PanelView): boolean {
  if (view.all) return true;
  const set = view.open[c.key];
  if (set !== undefined) return set;
  if (c.kind === 'cmd') return (c.cmd.state === 'running' && c.running > 1000) || (!!c.cmd.failed && !c.cmd.fixed);
  return false;
}

// The exchange in the panel, line by line (SPEC §4.2): your line, the cards, the permission cards waiting, the
// reply and who answered, the error; notes at the end
export function exchangeLines(
  e: Ex | null,
  w: number,
  view: PanelView,
  opts: { asks?: Ask[]; chosen?: Choice | null; notes?: string[]; now?: number; bigButton?: boolean } = {},
): Line[] {
  const out: Line[] = [];
  const notes = (opts.notes ?? []).flatMap((n) => wrapText(n, w, DIM));
  if (!e)
    return [
      [seg('> BEEP!', S('you', { bold: true }))],
      [],
      [seg('Write to me below.')],
      ...(notes.length ? [[], ...notes] : []),
    ];
  out.push(cut([seg(`> ${e.ask.toUpperCase()}`, S('you', { bold: true }))], w), []);
  const cards = cardsOf(e, opts.now);
  const asking = new Set((opts.asks ?? []).map((a) => a.id));
  const shown = cards.filter((c) => !(c.kind === 'cmd' && asking.has(c.cmd.id)));
  const many = !e.live && shown.length >= 5;
  const autoHidden = many && !view.autoOpen ? shown.filter((c) => c.kind === 'cmd' && c.cmd.auto && !c.cmd.failed) : [];
  const cardRows = (list: Card[]) =>
    list.flatMap((c) => cardLines(c, w, { open: isOpen(c, view), focus: view.focus === c.key, all: view.all }, e.live));
  const reply: Line[] = [];
  const text = e.reply;
  if (text) {
    const lines = mdLines(text, w, e.live);
    if (e.live && lines.length) (lines.at(-1) as Line).push(seg(' █', S('accent')));
    reply.push(...lines);
  } else if (e.live && !opts.asks?.length) reply.push([seg('█', S('accent'))]);
  if (e.interrupted) reply.push([seg('! Interrupted', S('error'))]);
  if (!e.live && e.by) {
    const who =
      e.by === 'quick command'
        ? [seg('↪ done without a model', S('quiet'))]
        : [seg(`↪ answered by ${e.by}`, S('quiet'))];
    const big = opts.bigButton && (e.by === 'quick command' || e.by.endsWith(' · auto'));
    reply.push([], big ? spread(who, [seg(' Ask the big model ', S('onChip', { bg: 'chip' }))], w) : who);
  }
  const visible = shown.filter((c) => !autoHidden.includes(c));
  if (many) {
    out.push(...reply, []);
    out.push(...cardRows(visible));
    if (autoHidden.length)
      out.push([seg(`▸ ${autoHidden.length} auto command${autoHidden.length > 1 ? 's' : ''}`, S('quiet'))]);
  } else {
    if (visible.length) out.push(...cardRows(visible), []);
    (opts.asks ?? []).slice(0, 1).forEach((a) => {
      out.push(
        ...askLines(a, w, opts.chosen ?? null, opts.asks && opts.asks.length > 1 ? `1/${opts.asks.length}` : ''),
        [],
      );
    });
    out.push(...reply);
  }
  if (e.error) out.push([], ...errorLines(e.error.message, w, e.error.fix === 'settings', hhmm(e.at)));
  if (notes.length) out.push([], ...notes);
  while (out.length && !plain(out.at(-1) as Line).trim() && !(out.at(-1) as Line).length) out.pop();
  return out;
}

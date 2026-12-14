// A reply's markdown drawn in cells, not shown (SPEC §4.2): **bold**, `code` in the key colour, links underlined
// (OSC 8), lists, code blocks with a bar on their left, and the Island's tables, bar charts and gauges
// (exchanges.mjs blocks()). A long code line is cut, never wrapped.
import { blocks } from '../../../qml/chat/exchanges.mjs';
import { cut, type Line, pad, plain, type Seg, type Style, seg, textWidth, width, wrapLine } from './style.ts';

// The inline marks of one line
export function inline(text: string, base?: Style): Line {
  const out: Line = [];
  const re = /\*\*([^*]+)\*\*|__([^_]+)__|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push(seg(text.slice(last, m.index), base));
    if (m[1] ?? m[2]) out.push(seg(m[1] ?? m[2], { ...base, bold: true }));
    else if (m[3]) out.push(seg(m[3], { ...base, fg: 'key' }));
    else out.push(seg(m[4], { ...base, under: true, link: m[5] }));
    last = re.lastIndex;
  }
  if (last < text.length) out.push(seg(text.slice(last), base));
  return out;
}

type Block =
  | { kind: 'text'; text: string }
  | { kind: 'table'; head: string[]; align: string[]; rows: string[][] }
  | { kind: 'bars'; title: string; items: { label: string; text: string; value: number }[] }
  | { kind: 'gauge'; title: string; items: { label: string; text: string; share: number }[] };

function textLines(text: string, w: number): Line[] {
  const out: Line[] = [];
  let fence = false;
  for (const raw of text.split('\n')) {
    if (/^\s*```/.test(raw)) {
      fence = !fence;
      continue;
    }
    if (fence) {
      out.push([seg('│ ', { fg: 'line' }), ...cut([seg(raw.replace(/\t/g, '  '), { fg: 'output' })], w - 2)]);
      continue;
    }
    if (!raw.trim()) {
      out.push([]);
      continue;
    }
    const head = /^#{1,6}\s+(.*)$/.exec(raw);
    if (head) {
      out.push(...wrapLine(inline(head[1], { bold: true }), w));
      continue;
    }
    const item = /^(\s*)(?:[-*+•]|(\d+[.)]))\s+(.*)$/.exec(raw);
    if (item) {
      const indent = Math.min(6, item[1].length);
      const mark = item[2] ? `${item[2]} ` : '- ';
      const lines = wrapLine(inline(item[3]), w - indent - mark.length);
      for (const [i, l] of lines.entries())
        out.push([seg(' '.repeat(indent) + (i ? ' '.repeat(mark.length) : mark)), ...l]);
      continue;
    }
    out.push(...wrapLine(inline(raw), w));
  }
  return out;
}

function table(b: Extract<Block, { kind: 'table' }>, w: number): Line[] {
  const n = b.head.length;
  const cells = [b.head, ...b.rows].map((r) => Array.from({ length: n }, (_, i) => r[i] ?? ''));
  const widths = Array.from({ length: n }, (_, i) => Math.max(1, ...cells.map((r) => textWidth(r[i]))));
  // too wide: the widest column gives way first
  while (widths.reduce((a, b) => a + b + 3, 1) > w && Math.max(...widths) > 3)
    widths[widths.indexOf(Math.max(...widths))]--;
  const rule = (l: string, m: string, r: string): Line => [
    seg(l + widths.map((x) => '─'.repeat(x + 2)).join(m) + r, { fg: 'line' }),
  ];
  const row = (r: string[], bold: boolean): Line => {
    const out: Line = [seg('│', { fg: 'line' })];
    r.forEach((c, i) => {
      const t = cut([seg(c, bold ? { bold: true } : undefined)], widths[i]);
      const gap = ' '.repeat(widths[i] - width(t));
      out.push(
        seg(' '),
        ...(b.align[i] === 'right' ? [seg(gap), ...t] : [...t, seg(gap)]),
        seg(' '),
        seg('│', { fg: 'line' }),
      );
    });
    return out;
  };
  return [
    rule('┌', '┬', '┐'),
    row(cells[0], true),
    rule('├', '┼', '┤'),
    ...cells.slice(1).map((r) => row(r, false)),
    rule('└', '┴', '┘'),
  ];
}

function chart(b: Extract<Block, { kind: 'bars' | 'gauge' }>, w: number): Line[] {
  const out: Line[] = b.title ? [[seg(b.title, { bold: true })]] : [];
  const lw = Math.min(24, Math.max(...b.items.map((i) => textWidth(i.label))));
  const vw = Math.max(...b.items.map((i) => textWidth(i.text)));
  const bw = Math.max(4, w - lw - vw - 4);
  const most = b.kind === 'bars' ? Math.max(...b.items.map((i) => (i as { value: number }).value), 1e-9) : 1;
  for (const it of b.items) {
    const share = b.kind === 'bars' ? (it as { value: number }).value / most : (it as { share: number }).share;
    const n = Math.max(0, Math.round(share * bw));
    out.push([
      ...pad([seg(it.label)], lw),
      seg('  '),
      seg('█'.repeat(n), { fg: 'accent' }),
      seg('━'.repeat(bw - n), { fg: 'off' }),
      seg(' '.repeat(2 + vw - textWidth(it.text))),
      seg(it.text),
    ]);
  }
  return out;
}

// The reply as lines of at most w cells; streaming: a block still coming shows as its raw lines
export function mdLines(text: string, w: number, streaming = false): Line[] {
  const out: Line[] = [];
  for (const b of blocks(text, streaming) as Block[]) {
    if (out.length && b.kind !== 'text') out.push([]);
    if (b.kind === 'text') out.push(...textLines(b.text, w));
    else if (b.kind === 'table') out.push(...table(b, w));
    else out.push(...chart(b, w));
    if (b.kind !== 'text') out.push([]);
  }
  while (out.length && !plain(out.at(-1) as Seg[]).trim()) out.pop();
  return out;
}

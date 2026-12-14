// What an exchange leaves in the terminal's scrollback once the next one starts, or at exit (SPEC §4.9): your
// words as written, each card on one row with its outcome, the reply wrapped to the width of that moment, who
// answered. Ordinary output: no cursor moves, no trailing spaces. And the same as plain text (§4.11).

import { hhmm, labelOf, stateOf } from './draw.ts';
import { type Card, cardsOf, type Ex } from './exchange.ts';
import { mdLines } from './md.ts';
import { type Line, plain, seg, wrapText } from './style.ts';

const GUTTER = 8;

export function committedLines(e: Ex, cols: number): Line[] {
  const w = Math.max(20, cols - GUTTER);
  const body: Line[] = [];
  body.push(...wrapText(`> ${e.ask}`, w, { fg: 'you', bold: true }));
  for (const c of cardsOf(e)) {
    body.push([...labelOf(c), seg('  '), ...stateOf(c, false)]);
    if (c.kind === 'cmd' && (c.cmd.failed || (c.cmd.code ?? 0) !== 0)) {
      if (c.cmd.failed) body.push(...wrapText(c.cmd.failed, w - 2, { fg: 'error' }).map((l) => [seg('  '), ...l]));
      const tail = (c.cmd.out ?? '').replace(/\n+$/, '').split('\n').slice(-5).filter(Boolean);
      body.push(...tail.map((t) => [seg('  '), seg(t.slice(0, w - 2), { fg: 'output' })]));
    }
  }
  if (e.reply) body.push(...mdLines(e.reply, w));
  if (e.interrupted) body.push([seg('! Interrupted', { fg: 'error' })]);
  if (e.error) body.push(...wrapText(`✗ ${e.error.message}`, w, { fg: 'error' }));
  if (e.by)
    body.push([seg(e.by === 'quick command' ? '↪ done without a model' : `↪ answered by ${e.by}`, { fg: 'quiet' })]);
  const out = body.map(
    (l, i): Line => [seg(i ? ' '.repeat(GUTTER) : ` ${hhmm(e.at)}  `, i ? undefined : { fg: 'quiet' }), ...l],
  );
  out.push([]);
  return out;
}

// A card as plain text: "- run_shell: ok"
export function plainCard(c: Card): string {
  if (c.kind === 'tool')
    return `- ${c.tool.name}: ${c.tool.ok === false ? 'FAILED' : c.tool.ok === undefined ? 'cut short' : 'ok'}`;
  const m = c.cmd;
  const what = plain(labelOf(c));
  if (m.state === 'denied') return `- ${what}: denied`;
  if (m.failed) return `- ${what}: FAILED, ${m.failed}`;
  if (m.code !== undefined && m.code !== 0) return `- ${what}: FAILED, exit ${m.code}`;
  return `- ${what}: ok`;
}

// Where the bmo terminal's parts go for a terminal's size (SPEC §3): BMO left of the panel from 100 columns,
// a small face over it from 60, no face from 40, plain text under that. The panel grows upward to fit its
// content, the input bar with its lines; the status bar is always the last row.

export type Size = 'L' | 'M' | 'S';
export type Layout = {
  mode: 'wide' | 'stacked' | 'bare' | 'plain';
  size: Size | null;
  cols: number;
  rows: number;
  // BMO's cells (the S face's in the stacked layout), 0 when he is not drawn
  bmoW: number;
  bmoH: number;
  // the panel's first column (0-based) and its width, edges included
  panelCol: number;
  panelW: number;
};

// L: his frames at 9 px of the drawing a dot, M: at 12; S: the face strip
export const SIZES = { L: { w: 28, h: 20, left: 31 }, M: { w: 21, h: 15, left: 24 }, S: { w: 16, h: 5, left: 0 } };
export const STRIP = 5;

export function layoutOf(cols: number, rows: number): Layout {
  const base = { cols, rows, bmoW: 0, bmoH: 0, panelCol: 0, panelW: cols };
  for (const size of ['L', 'M'] as const) {
    const s = SIZES[size];
    if (cols >= (size === 'L' ? 120 : 100) && rows >= (size === 'L' ? 30 : 22))
      return { ...base, mode: 'wide', size, bmoW: s.w, bmoH: s.h, panelCol: s.left, panelW: cols - s.left };
  }
  if (cols >= 60 && rows >= 16) return { ...base, mode: 'stacked', size: 'S', bmoW: SIZES.S.w, bmoH: SIZES.S.h };
  if (cols >= 40 && rows >= 10) return { ...base, mode: 'bare', size: null };
  return { ...base, mode: 'plain', size: null };
}

// The panel's text width: inside its border and padding, at most 100 columns
export const innerOf = (l: Layout): number => Math.min(100, l.panelW - 4);

// The input bar: one row of text and its two edges, a row more per line up to 8
export const inputRows = (lines: number): number => 2 + Math.max(1, Math.min(8, lines));

// The stage's rows (BMO and the panel, or the face strip and the panel) and the panel's: wide, the panel is BMO's
// height and grows to its content (never below grown, what it reached in this exchange) until two rows of the
// scrollback stay in sight; stacked, it takes the screen
export function heightsOf(l: Layout, content: number, input: number, grown = 0): { stage: number; panel: number } {
  if (l.mode === 'wide') {
    const most = Math.max(l.bmoH, l.rows - input - 1 - 2);
    const panel = Math.min(most, Math.max(l.bmoH, content + 2, grown));
    return { stage: panel, panel };
  }
  const strip = l.mode === 'stacked' ? STRIP : 0;
  const panel = Math.max(3, l.rows - strip - input - 1);
  return { stage: strip + panel, panel };
}

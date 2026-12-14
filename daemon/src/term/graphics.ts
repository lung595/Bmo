// BMO as a real picture where the terminal shows one: the kitty graphics protocol (kitty, Ghostty and what is
// built on it, WezTerm, Konsole). Support is asked at start, never guessed from the terminal's name: a graphics
// query and a device attributes request, the terminal's answers read for a short while (a terminal without the
// protocol answers only the second). The same round asks the cell's size in pixels, the cursor's row and the
// background colour, whether it reads pictures from files and its name (XTVERSION). Each frame is sent once (PNG,
// or its path) and shown by moving one placement, or, where the terminal plays kitty's animations, each clip is
// sent once as an animation the terminal plays itself; they are all deleted at exit.

export type Probe = {
  kitty: boolean;
  // it reads a picture from a file path we give (t=f): almost nothing goes through the pty
  files: boolean;
  // its name and version (XTVERSION), '' when it did not say
  version: string;
  // it plays kitty's animation frames itself (kitty only, by XTVERSION)
  animate: boolean;
  // a cell's size in pixels, the cursor's row (1-based), the background is light; null when not answered
  cell: { w: number; h: number } | null;
  row: number | null;
  light: boolean | null;
  // the device attributes came: everything the terminal would answer has
  done: boolean;
};

const QUERY_ID = 31;
const FILE_ID = 32;
// The questions: pictures, pictures read from a file (a tiny real PNG: file, when there is one to try), the cell's
// size, the background, the cursor's row, the terminal's name, then the device attributes every terminal answers
export const probeQuery = (file: string | null = null): string =>
  `\x1b_Gi=${QUERY_ID},s=1,v=1,a=q,t=d,f=24;AAAA\x1b\\` +
  (file ? `\x1b_Gi=${FILE_ID},a=q,t=f,f=100;${Buffer.from(file).toString('base64')}\x1b\\` : '') +
  '\x1b[16t\x1b]11;?\x1b\\\x1b[6n\x1b[>0q\x1b[c';

// What the terminal's answers so far say
export function readProbe(s: string): Probe {
  const kitty = new RegExp(`\x1b_Gi=${QUERY_ID};OK\x1b\\\\`).test(s);
  const files = kitty && new RegExp(`\x1b_Gi=${FILE_ID};OK\x1b\\\\`).test(s);
  const version = /\x1bP>\|([^\x1b]*)\x1b\\/.exec(s)?.[1] ?? '';
  const c = /\x1b\[6;(\d+);(\d+)t/.exec(s);
  const r = /\x1b\[(\d+);\d+R/.exec(s);
  const bg = /\x1b\]11;rgb:([0-9a-f]+)\/([0-9a-f]+)\/([0-9a-f]+)/i.exec(s);
  let light: boolean | null = null;
  if (bg) {
    const [R, G, B] = bg.slice(1).map((h) => Number.parseInt(h, 16) / (16 ** h.length - 1));
    light = 0.2126 * R + 0.7152 * G + 0.0722 * B > 0.5;
  }
  return {
    kitty,
    files,
    version,
    // only kitty plays them: Ghostty and herdr (libghostty) keep the first frame, so BMO stood still there
    animate: kitty && /^kitty\b/i.test(version),
    cell: c ? { w: Number(c[2]), h: Number(c[1]) } : null,
    row: r ? Number(r[1]) : null,
    light,
    done: /\x1b\[\?[\d;]*c/.test(s),
  };
}

// Asks and waits for the device attributes, at most ms; replies: the answers as they come (the key parser's)
export async function probe(
  write: (s: string) => void,
  replies: () => Promise<string>,
  ms = 300,
  file: string | null = null,
): Promise<Probe> {
  write(probeQuery(file));
  let got = '';
  const until = Date.now() + ms;
  while (Date.now() < until) {
    got += await Promise.race([replies(), new Promise<string>((r) => setTimeout(() => r(''), until - Date.now()))]);
    if (readProbe(got).done) break;
  }
  return readProbe(got);
}

// The protocol's commands (q=2: the terminal answers nothing). A picture goes as its PNG's bytes, or, where the
// terminal reads files (Probe.files), as its path: the terminal reads it, the cache keeps it (t=f deletes nothing)
export function transmit(id: number, png: Buffer | string, control = 'a=t', extra = ''): string {
  const head = `${control},f=100,i=${id}${extra},q=2`;
  if (typeof png === 'string') return `\x1b_G${head},t=f;${Buffer.from(png).toString('base64')}\x1b\\`;
  const b64 = png.toString('base64');
  let out = '';
  for (let i = 0; i < b64.length; i += 4096) {
    const more = i + 4096 < b64.length ? 1 : 0;
    out += i
      ? `\x1b_Gm=${more};${b64.slice(i, i + 4096)}\x1b\\`
      : `\x1b_G${head},m=${more};${b64.slice(0, 4096)}\x1b\\`;
  }
  return out;
}
// An animation (kitty's frames): a frame added after the first, shown gap ms; the first frame's gap; play it from
// its first frame, loops times (1: for ever)
export const addFrame = (id: number, png: Buffer | string, gap: number): string =>
  transmit(id, png, 'a=f', `,z=${gap}`);
export const play = (id: number, gap: number, loops: number): string =>
  `\x1b_Ga=a,i=${id},r=1,z=${gap},q=2\x1b\\\x1b_Ga=a,i=${id},c=1,s=3,v=${loops},q=2\x1b\\`;
// shown at the cursor over cols x rows cells, the cursor left where it is
export const place = (id: number, cols: number, rows: number): string =>
  `\x1b_Ga=p,i=${id},p=1,c=${cols},r=${rows},C=1,q=2\x1b\\`;
// its placement goes, the picture stays in the terminal (to show it again)
export const unplace = (id: number): string => `\x1b_Ga=d,d=i,i=${id},q=2\x1b\\`;
// the picture goes for good
export const forget = (id: number): string => `\x1b_Ga=d,d=I,i=${id},q=2\x1b\\`;

// The cells a picture of w x h pixels takes in a box of cols x rows cells, its proportions kept (a cell's size
// known), bottom-aligned and centred: its size and its offset in the box
export function fitBox(
  w: number,
  h: number,
  cols: number,
  rows: number,
  cell: { w: number; h: number } | null,
): { cols: number; rows: number; dx: number; dy: number } {
  if (!cell) return { cols, rows, dx: 0, dy: 0 };
  let c = cols;
  let r = Math.round((cols * cell.w * h) / w / cell.h);
  if (r > rows) {
    r = rows;
    c = Math.max(1, Math.round((rows * cell.h * w) / h / cell.w));
  }
  return { cols: c, rows: r, dx: Math.floor((cols - c) / 2), dy: rows - r };
}

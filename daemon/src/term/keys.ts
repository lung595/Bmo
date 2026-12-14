// The terminal's input as keys: legacy bytes, xterm's modifier sequences, the kitty keyboard protocol's CSI u
// (Shift+Enter), modifyOtherKeys, Alt as an Esc prefix, bracketed paste (held until its end, across chunks), and
// the terminal's own replies to a query, kept apart.

export type Key = {
  // 'enter', 'ctrl+r', 'shift+enter', 'alt+p', 'up', 'ctrl+left', 'char' (text), 'paste' (text), 'reply' (text)
  combo: string;
  text?: string;
};

const NAMED: Record<number, string> = {
  13: 'enter',
  9: 'tab',
  27: 'escape',
  127: 'backspace',
  32: 'space',
  8: 'backspace',
};
const TILDE: Record<string, string> = {
  1: 'home',
  2: 'insert',
  3: 'delete',
  4: 'end',
  5: 'pageup',
  6: 'pagedown',
  7: 'home',
  8: 'end',
};
const LETTER: Record<string, string> = {
  A: 'up',
  B: 'down',
  C: 'right',
  D: 'left',
  H: 'home',
  F: 'end',
  Z: 'shift+tab',
};

// 1 + shift 1, alt 2, ctrl 4 (xterm's and kitty's)
function withMods(name: string, mod: number): string {
  const m = Math.max(0, mod - 1);
  return `${m & 4 ? 'ctrl+' : ''}${m & 2 ? 'alt+' : ''}${m & 1 ? 'shift+' : ''}${name}`;
}
// a key code of CSI u or modifyOtherKeys
function codeKey(code: number, mod: number): Key {
  const name = NAMED[code] ?? String.fromCodePoint(code).toLowerCase();
  if (mod <= 1 && !NAMED[code]) return { combo: 'char', text: String.fromCodePoint(code) };
  // Shift and a letter is the letter itself
  if (mod === 2 && !NAMED[code]) return { combo: 'char', text: String.fromCodePoint(code) };
  return { combo: withMods(name, mod) };
}

const PASTE_END = '\x1b[201~';

export class KeyParser {
  private paste: string | null = null;

  push(data: string): Key[] {
    const keys: Key[] = [];
    let s = data;
    while (s.length) {
      if (this.paste !== null) {
        const end = s.indexOf(PASTE_END);
        if (end < 0) {
          this.paste += s;
          break;
        }
        keys.push({ combo: 'paste', text: (this.paste + s.slice(0, end)).replace(/\r\n?/g, '\n') });
        this.paste = null;
        s = s.slice(end + PASTE_END.length);
        continue;
      }
      const [key, used] = one(s);
      if (key?.combo === 'paste-start') this.paste = '';
      else if (key) {
        const last = keys.at(-1);
        // typed text in one go comes out as one key
        if (key.combo === 'char' && last?.combo === 'char') last.text += key.text ?? '';
        else keys.push(key);
      }
      s = s.slice(used);
    }
    return keys;
  }
}

// The first key of s and how many code units it took
function one(s: string): [Key | null, number] {
  const c = s.charCodeAt(0);
  if (c === 0x1b) {
    if (s.length === 1) return [{ combo: 'escape' }, 1];
    const n = s[1];
    if (n === '[') {
      // CSI: parameters then a final byte
      const m = /^\x1b\[([<>?=]?)([\d;:]*)([\x20-\x2f]*)([\x40-\x7e])/.exec(s);
      if (!m) return [{ combo: 'escape' }, 1];
      const [all, priv, params, , fin] = m;
      const p = params.split(';').map((x) => Number.parseInt(x.split(':')[0] || '0', 10));
      if (params === '200' && fin === '~') return [{ combo: 'paste-start' }, all.length];
      // the terminal's answers: cursor position, device attributes, window sizes, modes
      if (priv || fin === 'R' || fin === 't' || fin === 'c' || fin === 'y')
        return [{ combo: 'reply', text: all }, all.length];
      if (fin === 'u') return [codeKey(p[0], p[1] || 1), all.length];
      if (fin === '~') {
        if (p[0] === 27) return [codeKey(p[2], p[1]), all.length];
        const name = TILDE[p[0]];
        return [name ? { combo: withMods(name, p[1] || 1) } : null, all.length];
      }
      const name = LETTER[fin];
      if (!name) return [null, all.length];
      return [{ combo: name === 'shift+tab' ? name : withMods(name, p[1] || 1) }, all.length];
    }
    if (n === 'O' && s.length > 2) {
      const name = LETTER[s[2]];
      return [name ? { combo: name } : null, 3];
    }
    // OSC and APC (a picture's answer, the background colour): up to ST or BEL
    if (n === ']' || n === '_' || n === 'P') {
      const end = /\x1b\\|\x07/.exec(s.slice(2));
      const len = end ? 2 + end.index + end[0].length : s.length;
      return [{ combo: 'reply', text: s.slice(0, len) }, len];
    }
    // Alt and a key
    const [k, used] = one(s.slice(1));
    if (!k) return [null, 1 + used];
    if (k.combo === 'char') return [{ combo: `alt+${(k.text ?? '').toLowerCase()}` }, 1 + used];
    if (k.combo === 'escape') return [{ combo: 'escape' }, 1];
    return [{ combo: k.combo.startsWith('alt+') ? k.combo : `alt+${k.combo}` }, 1 + used];
  }
  if (c === 13) return [{ combo: 'enter' }, 1];
  if (c === 10) return [{ combo: 'ctrl+j' }, 1];
  if (c === 9) return [{ combo: 'tab' }, 1];
  if (c === 127 || c === 8) return [{ combo: 'backspace' }, 1];
  if (c === 0) return [{ combo: 'ctrl+space' }, 1];
  if (c < 32) return [{ combo: `ctrl+${String.fromCharCode(c + 96)}` }, 1];
  const cp = s.codePointAt(0) as number;
  const len = cp > 0xffff ? 2 : 1;
  return [{ combo: 'char', text: s.slice(0, len) }, len];
}

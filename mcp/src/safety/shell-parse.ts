// A strict reading of a bash command line, for deciding whether it may run without a card: plain words (quotes and
// escapes as bash reads them, ~ and globs expanded like bash would) in simple commands joined by plain pipes.
// Anything else fails, and a failure means the card: chaining (; && || & newline), substitutions ($ and
// backticks, in double quotes too), subshells and groups, braces, comments, input and here-doc redirections, and
// every output redirection but to /dev/null or between stdout and stderr.
import { readdirSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

// glob: the word as a pattern (quoted special characters escaped), when it has an unquoted * ? or [
type Word = { text: string; glob: string | null; quotedFrom: number };
export type Command = { assigns: string[]; argv: string[] };
export type Parsed = { ok: true; commands: Command[] } | { ok: false; why: string };

// Most words a glob may expand to before the line counts as too broad to check
const MAX_MATCHES = 500;

const fail = (why: string): Parsed => ({ ok: false, why });
const END = /^[\s|&;<>()]|^$/;
// the output redirections allowed, at an unquoted > or &
const REDIRECT = [/^&>>?[ \t]*\/dev\/null(?=[\s|]|$)/, /^>>?[ \t]*\/dev\/null(?=[\s|]|$)/, /^>&[12](?=[\s|]|$)/];

function lex(line: string, home: string): { ok: true; pipeline: Word[][] } | { ok: false; why: string } {
  const pipeline: Word[][] = [];
  let words: Word[] = [];
  let text = '';
  let glob = '';
  let inWord = false;
  let hasGlob = false;
  let quotedFrom = -1;
  const end = () => {
    if (inWord) words.push({ text, glob: hasGlob ? glob : null, quotedFrom });
    text = '';
    glob = '';
    inWord = false;
    hasGlob = false;
    quotedFrom = -1;
  };
  const lit = (c: string, quoted: boolean) => {
    if (quoted && quotedFrom < 0) quotedFrom = text.length;
    text += c;
    glob += quoted && '*?[]\\'.includes(c) ? '\\' + c : c;
    inWord = true;
  };
  const bad = (c: string) => c < ' ' && c !== '\t';
  let i = 0;
  while (i < line.length) {
    const c = line[i];
    if (c === ' ' || c === '\t') {
      end();
      i++;
    } else if (c === '\n') return { ok: false, why: 'more than one line' };
    else if (bad(c) || c === '\x7f') return { ok: false, why: 'a control character' };
    else if (c === "'") {
      const j = line.indexOf("'", i + 1);
      if (j < 0) return { ok: false, why: 'an unclosed quote' };
      for (const ch of line.slice(i + 1, j)) {
        if (bad(ch)) return { ok: false, why: 'a control character' };
        lit(ch, true);
      }
      if (quotedFrom < 0) quotedFrom = text.length;
      inWord = true;
      i = j + 1;
    } else if (c === '"') {
      if (quotedFrom < 0) quotedFrom = text.length;
      inWord = true;
      i++;
      for (;;) {
        const d = line[i];
        if (d === undefined) return { ok: false, why: 'an unclosed quote' };
        if (d === '"') {
          i++;
          break;
        }
        if (d === '$' || d === '`') return { ok: false, why: 'a substitution' };
        if (bad(d) || d === '\n') return { ok: false, why: 'a control character' };
        if (d === '\\' && line[i + 1] !== undefined && '$`"\\'.includes(line[i + 1])) {
          lit(line[i + 1], true);
          i += 2;
        } else {
          lit(d, true);
          i++;
        }
      }
    } else if (c === '\\') {
      const e = line[i + 1];
      if (e === undefined || e === '\n' || bad(e)) return { ok: false, why: 'a trailing backslash' };
      lit(e, true);
      i += 2;
    } else if (c === '$' || c === '`') return { ok: false, why: 'a substitution' };
    else if (c === '#' && !inWord) return { ok: false, why: 'a comment' };
    else if (';(){}<!'.includes(c) && !(c === '!' && inWord)) return { ok: false, why: `"${c}"` };
    else if (c === '|') {
      if (line[i + 1] === '|' || line[i + 1] === '&') return { ok: false, why: `"|${line[i + 1]}"` };
      end();
      if (!words.length) return { ok: false, why: 'an empty command' };
      pipeline.push(words);
      words = [];
      i++;
    } else if (c === '>' || c === '&') {
      // a lone digit just before > is the stream redirected (2>/dev/null)
      if (c === '>' && inWord && quotedFrom < 0 && /^[0-9]$/.test(text)) {
        text = '';
        glob = '';
        inWord = false;
      }
      end();
      const m = REDIRECT.map((r) => line.slice(i).match(r)).find(Boolean);
      if (!m) return { ok: false, why: c === '&' ? 'a background or && command' : 'a redirection' };
      i += m[0].length;
    } else if (c === '~' && !inWord) {
      if (!END.test(line.slice(i + 1)) && line[i + 1] !== '/') return { ok: false, why: 'a ~user path' };
      text += home;
      glob += home.replace(/[*?[\]\\]/g, '\\$&');
      inWord = true;
      quotedFrom = 0;
      i++;
    } else {
      if ('*?['.includes(c)) hasGlob = true;
      lit(c, false);
      i++;
    }
  }
  end();
  if (!words.length) return { ok: false, why: pipeline.length ? 'an empty command' : 'nothing to run' };
  pipeline.push(words);
  return { ok: true, pipeline };
}

// One part of a glob as a regular expression; null when it has no wildcard
function segmentRe(seg: string): RegExp | null {
  let re = '';
  let wild = false;
  for (let i = 0; i < seg.length; i++) {
    const c = seg[i];
    if (c === '\\' && i + 1 < seg.length) re += seg[++i].replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    else if (c === '*') {
      re += '[^/]*';
      wild = true;
    } else if (c === '?') {
      re += '[^/]';
      wild = true;
    } else if (c === '[') {
      const close = seg.indexOf(']', i + 2);
      if (close < 0) re += '\\[';
      else {
        let set = seg.slice(i + 1, close);
        if (set[0] === '!') set = '^' + set.slice(1);
        re += '[' + set.replace(/\\/g, '\\\\') + ']';
        wild = true;
        i = close;
      }
    } else re += c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  }
  return wild ? new RegExp('^' + re + '$') : null;
}

const unquote = (s: string) => s.replace(/\\(.)/g, '$1');

// What bash would make of a glob in cwd: the matches in order, or the word itself when none (no nullglob).
// Hidden names match only a part that starts with a dot. null: too many to check.
export function expandGlob(pattern: string, cwd: string): string[] | null {
  const abs = isAbsolute(unquote(pattern));
  const parts = pattern.split('/').filter((p, i) => p || i === 0);
  let found = [abs ? '/' : ''];
  for (const part of parts) {
    if (!part) continue;
    const re = segmentRe(part);
    const next: string[] = [];
    for (const base of found) {
      if (!re) {
        next.push(base ? join(base, unquote(part)) : unquote(part));
        continue;
      }
      let names: string[];
      try {
        names = readdirSync(resolve(cwd, base || '.'));
      } catch {
        continue;
      }
      for (const n of names.sort()) {
        if (n.startsWith('.') && !part.startsWith('.')) continue;
        if (re.test(n)) next.push(base ? join(base, n) : n);
        if (next.length > MAX_MATCHES) return null;
      }
    }
    found = next;
  }
  return found.length ? found : [unquote(pattern)];
}

const ASSIGN = /^[A-Za-z_][A-Za-z0-9_]*=/;

// The command line as commands of a pipeline, each with its leading assignments and its words, expanded
export function parseShell(line: string, home: string, cwd: string): Parsed {
  const lexed = lex(line, home);
  if (!lexed.ok) return fail(lexed.why);
  const commands: Command[] = [];
  for (const words of lexed.pipeline) {
    const assigns: string[] = [];
    let k = 0;
    while (k < words.length && ASSIGN.test(words[k].text)) {
      const w = words[k];
      if (w.quotedFrom >= 0 && w.quotedFrom <= w.text.indexOf('=')) break;
      if (w.glob) return fail('a glob in an assignment');
      assigns.push(w.text);
      k++;
    }
    const argv: string[] = [];
    for (const w of words.slice(k)) {
      if (!w.glob) {
        argv.push(w.text);
        continue;
      }
      if (!argv.length) return fail('a glob as the program');
      // POSIX classes, equivalence classes, collating symbols and a set opening on ]: the glob's regex cannot follow them
      if (/\[([:=.]|[!^]?\])/.test(w.glob)) return fail('a character class in a glob');
      const hits = expandGlob(w.glob, cwd);
      if (!hits) return fail('a glob with too many matches');
      argv.push(...hits);
    }
    if (!argv.length) return fail('only assignments');
    commands.push({ assigns, argv });
  }
  return { ok: true, commands };
}

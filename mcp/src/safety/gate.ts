// Whether a command or a file runs at once or shows a card, from the trust level (Settings › Approvals), what the
// command does (programs.ts) and where it reaches (sensitive.ts). Admin always asks, and so does anything that
// touches a private place, whatever the level. rule: the kind the card may offer to always allow ('' for none).
import type { Trust } from '../../../shared/trust.ts';
import { checkCommand } from './programs.ts';
import { sensitivePath, sensitiveText, sensitiveTree } from './sensitive.ts';
import { parseShell } from './shell-parse.ts';

export type Decision = { auto: boolean; rule: string; why: string };

const ask = (why: string, rule = ''): Decision => ({ auto: false, rule, why });
const go = (why: string): Decision => ({ auto: true, rule: '', why });

// Variables a command may set for itself: the ones that change only how it prints
const HARMLESS_VARS = /^(LC_[A-Z]+|LANG|LANGUAGE|TZ|COLUMNS|LINES|NO_COLOR|TERM|SYSTEMD_COLORS)=/;
const ADMIN = /(^|[\s;&|(`$])(sudo|pkexec|doas|su|run0)(\s|$)/;
const DESTRUCTIVE =
  /^(rm|rmdir|shred|dd|mkfs.*|wipefs|fdisk|sfdisk|parted|truncate|mv|cp|chmod|chown|chgrp|find|rsync)$/;

// The first private thing a command reaches, '' when none
function reaches(argv: string[], notPaths: Set<number> | undefined, recurse: string[], home: string, cwd: string) {
  for (let i = 1; i < argv.length; i++) {
    if (notPaths?.has(i)) continue;
    const w = argv[i];
    const text = sensitiveText(w);
    if (text) return text;
    const value = w.startsWith('-') ? (w.includes('=') ? w.slice(w.indexOf('=') + 1) : '') : w;
    if (value) {
      const p = sensitivePath(value, home, cwd);
      if (p) return p;
    }
  }
  for (const r of recurse) {
    const t = sensitiveTree(r, home, cwd);
    if (t) return t;
  }
  return '';
}

export function decideShell(
  command: string,
  o: { admin?: boolean; cwd: string; home: string; trust: Trust },
): Decision {
  if (o.admin) return ask('admin');
  if (o.trust.level === 'ask') return ask('Settings › Approvals: always ask');
  const where = sensitivePath(o.cwd, o.home);
  if (where) return ask(`it runs in ${where}`);
  const parsed = parseShell(command, o.home, o.cwd);
  if (!parsed.ok) {
    if (o.trust.level !== 'all') return ask(`it has ${parsed.why}`);
    if (ADMIN.test(command)) return ask('admin');
    // its targets cannot be told apart: a destructive program in it asks
    if (
      /(^|[^\w-])(rm|rmdir|shred|dd|mkfs[.\w]*|wipefs|fdisk|sfdisk|parted|truncate|mv|cp|chmod|chown|chgrp|find|rsync)(\s|$)/.test(
        command,
      )
    )
      return ask(`it has ${parsed.why} and a destructive program`);
    // ~ and $HOME as bash would expand them, so the places under home are told apart
    const words = command
      .replace(/\$\{?HOME\}?|(?<![\w~])~(?=\/|$|[\s;&|)])/g, () => o.home)
      .split(/[\s;&|()<>`$"']+/)
      .filter(Boolean);
    const hit =
      words.map(sensitiveText).find(Boolean) ?? words.map((w) => sensitivePath(w, o.home, o.cwd)).find(Boolean);
    return hit ? ask(`it touches ${hit}`) : go('Settings › Approvals: everything but admin');
  }
  const checks = parsed.commands.map((c) => ({ c, k: checkCommand(c.argv) }));
  for (const { c, k } of checks) {
    const bad = c.assigns.find((a) => !HARMLESS_VARS.test(a));
    if (bad) return ask(`it sets ${bad.split('=')[0]}`);
    const hit = reaches(c.argv, k.notPaths, k.recurse ?? [], o.home, o.cwd);
    if (hit) return ask(`it touches ${hit}`);
  }
  if (o.trust.level === 'all') {
    const admin = checks.find(({ k }) => k.v === 'strict' && /^(sudo|pkexec|doas|su|run0)$/.test(k.why.split(' ')[0]));
    if (admin) return ask('admin');
    // a destructive program aimed at home, / or a folder holding private places still asks
    for (const { c } of checks) {
      if (!DESTRUCTIVE.test(c.argv[0].split('/').pop() ?? '')) continue;
      const hit = c.argv
        .slice(1)
        .filter((w) => !w.startsWith('-'))
        .map((w) => sensitiveTree(w, o.home, o.cwd))
        .find(Boolean);
      if (hit) return ask(`it would destroy ${hit}`);
    }
    return go('Settings › Approvals: everything but admin');
  }
  const strict = checks.find(({ k }) => k.v === 'strict');
  if (strict) return ask(strict.k.why);
  const rest = checks.filter(({ k }) => k.v !== 'safe');
  if (!rest.length) return go('read-only');
  if (rest.every(({ k }) => k.key && o.trust.allow.includes(k.key)))
    return go(`always allowed: ${[...new Set(rest.map(({ k }) => k.key))].join(', ')}`);
  const keys = [...new Set(rest.map(({ k }) => k.key))];
  return ask(rest[0].k.why, keys.length === 1 ? keys[0] : '');
}

// Reading a file: private ones always ask; others ask only when the level says so
export function decideRead(path: string, o: { home: string; trust: Trust }): Decision {
  const hit = sensitivePath(path, o.home);
  if (hit) return ask(`private: ${hit}`);
  return o.trust.level === 'ask' ? ask('Settings › Approvals: always ask') : go('read-only');
}

// Writing a file asks, but at the level that allows everything but admin; a private one always asks
export function decideWrite(path: string, o: { home: string; trust: Trust }): Decision {
  const hit = sensitivePath(path, o.home);
  if (hit) return ask(`private: ${hit}`);
  return o.trust.level === 'all' ? go('Settings › Approvals: everything but admin') : ask('it writes');
}

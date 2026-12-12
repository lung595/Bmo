// How much BMO may do without a card (Settings › Approvals), in ~/.config/heybmo/approvals.json (0600). The
// daemon writes it (the settings page, a card's Always allow); the MCP server's tools read it at every call, so a
// change holds at once, whichever AI calls them.
//   level: ask (every command and file read asks), readonly (read-only commands and files run at once, the
//          default), all (everything but admin and private files runs at once)
//   systemRead: the "System (read)" category, system_info: off, ask or allowed (the default)
//   allow: the commands the user always allows ("journalctl", "git status"), whatever the level but ask
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const TRUST_LEVELS = ['ask', 'readonly', 'all'] as const;
export type TrustLevel = (typeof TRUST_LEVELS)[number];
export const ACCESS = ['off', 'ask', 'allowed'] as const;
export type Access = (typeof ACCESS)[number];
export type Trust = { level: TrustLevel; systemRead: Access; allow: string[] };

export const defaultTrust = (): Trust => ({ level: 'readonly', systemRead: 'allowed', allow: [] });

export const trustFile = (): string =>
  join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'heybmo', 'approvals.json');

// Programs a card never offers to always allow: admin, shells and interpreters (they run anything), wrappers that
// run another command, and the ones that destroy data
export const NEVER_ALWAYS = new Set([
  'sudo',
  'su',
  'doas',
  'pkexec',
  'run0',
  'sh',
  'bash',
  'zsh',
  'fish',
  'dash',
  'ksh',
  'csh',
  'tcsh',
  'python',
  'python2',
  'python3',
  'perl',
  'ruby',
  'node',
  'nodejs',
  'deno',
  'bun',
  'lua',
  'php',
  'awk',
  'gawk',
  'sed',
  'eval',
  'exec',
  'source',
  '.',
  'env',
  'xargs',
  'nohup',
  'setsid',
  'timeout',
  'nice',
  'ionice',
  'chroot',
  'unshare',
  'nsenter',
  'script',
  'expect',
  'watch',
  'systemd-run',
  'flatpak-spawn',
  'distrobox-enter',
  'toolbox',
  'busybox',
  'rm',
  'rmdir',
  'shred',
  'dd',
  'mkfs',
  'wipefs',
  'fdisk',
  'sfdisk',
  'cfdisk',
  'gdisk',
  'sgdisk',
  'parted',
  'mkswap',
  'truncate',
  'crontab',
  'at',
  'tee',
  'secret-tool',
]);

// A rule is a program, or a program and its subcommand: lowercase words of safe characters
export function ruleOk(rule: unknown): rule is string {
  if (typeof rule !== 'string' || !/^[a-z0-9][a-z0-9._+-]{0,40}( [a-z0-9][a-z0-9._-]{0,40})?$/.test(rule)) return false;
  const prog = rule.split(' ')[0];
  return !NEVER_ALWAYS.has(prog) && !/^mkfs/.test(prog);
}

// What the file holds, each field checked; a missing or broken file gives the defaults
export function loadTrust(file = trustFile()): Trust {
  const d = defaultTrust();
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return d;
  }
  return {
    level: TRUST_LEVELS.includes(j.level as TrustLevel) ? (j.level as TrustLevel) : d.level,
    systemRead: ACCESS.includes(j.systemRead as Access) ? (j.systemRead as Access) : d.systemRead,
    allow: Array.isArray(j.allow) ? [...new Set(j.allow.filter(ruleOk))].slice(0, 200) : [],
  };
}

// Written whole (a temp file renamed), readable only by the user
export function saveTrust(t: Trust, file = trustFile()): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(t, null, 2) + '\n', { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, file);
}

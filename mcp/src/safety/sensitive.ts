// Private places BMO never reads without a card, whatever the trust level: keys, keyrings, password stores,
// browser profiles, tokens, .env files, shell histories, the system's secrets. A path is checked as written and
// once its symlinks are resolved, so a link into ~/.ssh is as private as ~/.ssh.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';

// Folders private wherever they are (a component of the path)
const DIRS = new Set([
  '.ssh',
  '.gnupg',
  '.password-store',
  '.mozilla',
  '.librewolf',
  '.waterfox',
  '.floorp',
  '.thunderbird',
  '.aws',
  '.azure',
  '.kube',
  '.docker',
  '.pki',
  '.gcloud',
  'keyrings',
  'kwalletd',
  'TelegramDesktop',
]);
// Under ~/.config: browsers, password managers, tokens, BMO's own keys and approvals
const CONFIG_DIRS = [
  /^google-chrome/,
  /^chromium$/,
  /^BraveSoftware$/,
  /^vivaldi/,
  /^microsoft-edge/,
  /^opera/,
  /^yandex-browser/,
  /^gh$/,
  /^hub$/,
  /^rclone$/,
  /^gcloud$/,
  /^Bitwarden/,
  /^1Password$/,
  /^keepassxc$/,
  /^Signal$/,
  /^discord/,
  /^Element$/,
  /^heybmo$/,
];
// Under ~/.cache: what the user copied and the notifications they got, kept by DMS (cliphist's too); they belong to
// the clipboard and notifications categories of Settings › Approvals, never to a plain read
const CACHE_PLACES = [/^dms\/clipboard(\/|$)/, /^dms\/notification_history\.json$/, /^cliphist(\/|$)/];
// Flatpak apps whose data is a browser profile or holds an account's keys (~/.var/app/<id>)
const FLATPAK_BROWSERS =
  /^(org\.mozilla\.|io\.gitlab\.librewolf|com\.google\.Chrome|org\.chromium\.|com\.brave\.|com\.microsoft\.Edge|com\.vivaldi\.|com\.opera\.|org\.torproject\.|one\.ablaze\.floorp|app\.zen_browser|com\.bitwarden\.|com\.discordapp\.|org\.signal\.|im\.riot\.|org\.telegram\.|org\.keepassxc\.)/;
// File names private wherever they are
const NAMES = [
  /^\.env(\..*)?$/,
  /^\.envrc$/,
  /\.(pem|key|p12|pfx|jks|keystore|kdbx|kwl|ovpn|gpg-agent)$/i,
  /^id_/,
  /^\.netrc$/,
  /^\.pgpass$/,
  /^\.git-credentials$/,
  /^\.npmrc$/,
  /^\.pypirc$/,
  /^\.(X|ICE)authority$/,
  /^\.?credentials(\.json)?$/,
  /^secrets?\.(ya?ml|json|toml|env)$/i,
  /_history$/,
  /^\.histfile$/,
  /^keys\.json$/,
];
// System places
const SYSTEM = [
  /^\/etc\/g?shadow/,
  /^\/etc\/sudoers(\.d)?(\/|$)/,
  /^\/etc\/security\/opasswd$/,
  /^\/etc\/ssh(\/|$)/,
  /^\/etc\/pki\/tls\/private(\/|$)/,
  /^\/etc\/NetworkManager\/system-connections(\/|$)/,
  /^\/etc\/wireguard(\/|$)/,
  /^\/root(\/|$)/,
  /^\/var\/lib\/(sss|iwd|bluetooth)(\/|$)/,
  /^\/proc\/[^/]+\/(task\/[^/]+\/)?(environ|mem)$/,
  /^\/proc\/kcore$/,
  /^\/dev\/(k?mem|port)$/,
];

// Obsidian's vaults, from its own list (~/.config/obsidian, else the Flatpak's): the first list found is the one
type Vault = { path: string; ts?: number; open?: boolean };
function vaults(): Vault[] {
  const home = homedir();
  for (const f of [
    join(process.env.XDG_CONFIG_HOME || join(home, '.config'), 'obsidian/obsidian.json'),
    join(home, '.var/app/md.obsidian.Obsidian/config/obsidian/obsidian.json'),
  ]) {
    if (!existsSync(f)) continue;
    try {
      const v = Object.values(JSON.parse(readFileSync(f, 'utf8'))?.vaults ?? {}) as Vault[];
      return v.filter((x) => typeof x?.path === 'string' && x.path.startsWith('/'));
    } catch {
      return [];
    }
  }
  return [];
}
// The vault the notes tool works in: the one open in Obsidian, else the last opened; null when there is none
export function obsidianVault(): string | null {
  const v = vaults();
  return (v.find((x) => x.open) ?? v.sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0))[0])?.path ?? null;
}

// Why the path (absolute, normalized) is private, '' when it is not
function lexical(p: string, home: string): string {
  for (const r of SYSTEM) if (r.test(p)) return p;
  // the notes belong to their access category of Settings › Approvals, never to a plain read
  if (vaults().some((v) => p === v.path || p.startsWith(v.path + sep))) return 'the Obsidian vault';
  const parts = p.split(sep).filter(Boolean);
  for (const c of parts) if (DIRS.has(c)) return c;
  if (p === home || p.startsWith(home + sep)) {
    const rel = p.slice(home.length + 1).split(sep);
    if (rel[0] === '.config' && rel[1] && CONFIG_DIRS.some((r) => r.test(rel[1]))) return `.config/${rel[1]}`;
    if (rel[0] === '.var' && rel[1] === 'app' && rel[2] && FLATPAK_BROWSERS.test(rel[2])) return `.var/app/${rel[2]}`;
    const cached = rel[0] === '.cache' ? rel.slice(1).join('/') : '';
    if (CACHE_PLACES.some((r) => r.test(cached))) return `.cache/${cached.split('/').slice(0, 2).join('/')}`;
  }
  const name = basename(p);
  for (const r of NAMES) if (r.test(name)) return name;
  return '';
}

// The path with its symlinks resolved; a path that does not exist yet keeps its missing end
export function real(p: string): string {
  let head = p;
  let tail = '';
  for (let i = 0; i < 64; i++) {
    if (existsSync(head)) {
      try {
        return tail ? join(realpathSync(head), tail) : realpathSync(head);
      } catch {
        return p;
      }
    }
    const up = dirname(head);
    if (up === head) return p;
    tail = tail ? join(basename(head), tail) : basename(head);
    head = up;
  }
  return p;
}

// Why the path is private ('' when it is not), as written (relative to cwd) and through its links
export function sensitivePath(path: string, home: string, cwd = home): string {
  const abs = resolve(cwd, path);
  return lexical(abs, home) || lexical(real(abs), home);
}

// The places a recursive read must not enter: a folder that holds one of them is private as a whole
function roots(home: string): string[] {
  return [
    ...[...DIRS].filter((d) => d.startsWith('.')).map((d) => join(home, d)),
    join(home, '.local/share/keyrings'),
    join(home, '.cache/dms/clipboard'),
    join(home, '.cache/dms/notification_history.json'),
    join(home, '.cache/cliphist'),
    join(home, '.config'),
    join(home, '.var/app'),
    '/etc/shadow',
    '/etc/sudoers.d',
    '/etc/ssh',
    '/etc/pki/tls/private',
    '/etc/NetworkManager/system-connections',
    '/root',
    '/var/lib/sss',
    '/proc',
    '/dev',
    ...vaults().map((v) => v.path),
  ];
}

// A folder searched recursively: private when it is, or when it holds a private place
export function sensitiveTree(path: string, home: string, cwd = home): string {
  const why = sensitivePath(path, home, cwd);
  if (why) return why;
  for (const t of new Set([resolve(cwd, path), real(resolve(cwd, path))])) {
    if (t === home) return t;
    const inside = roots(home).find((r) => t === '/' || r === t || r.startsWith(t + sep));
    if (inside) return inside;
  }
  return '';
}

// A word of a command that names something private, even when it is not a path on its own (an option's value,
// a pattern): its parts are checked by name
export function sensitiveText(word: string): string {
  for (const part of word.split(/[/=:,]/)) {
    if (!part) continue;
    if (DIRS.has(part)) return part;
    if (/^g?shadow-?$|^sudoers$|^environ$/.test(part)) return part;
    for (const r of NAMES) if (r.test(part)) return part;
  }
  return '';
}

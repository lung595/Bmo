// What BMO knows of this PC without asking, and what the user asked him to remember: small files in
// ~/.local/share/heybmo/knowledge. pc.md, the profile (hardware, Fedora, desktop, sound outputs, paired devices,
// connections, printers, folders, DMS's IPC targets), is made from read-only commands at the daemon's start and goes
// into his prompt, so a version, an address or an output's name costs no tool call; pc-detail.md holds what is too
// long for it (every DMS IPC function, the screens), read with read_file when needed. prefs.md holds the memories
// the user accepted on a card (bmo-pc's memory tool). Never a secret: no password, key or serial number, and home is ~.
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { cpus, homedir, totalmem } from 'node:os';
import { join } from 'node:path';
import { knowledgeDir } from '../../shared/skills.ts';

export { knowledgeDir };

// What each part of the prompt may weigh at most, in characters (about four per token)
const PROFILE_MAX = 2400;
const PREFS_MAX = 1600;

// A command's output, '' when it fails or is missing (tests give a fake)
export type Run = (cmd: string, args: string[]) => Promise<string>;
const run: Run = (cmd, args) =>
  new Promise((done) => execFile(cmd, args, { timeout: 5000, maxBuffer: 4 << 20 }, (e, out) => done(e ? '' : out)));
const read = (p: string) => readFile(p, 'utf8').catch(() => '');

const tilde = (s: string) => s.split(homedir()).join('~');

// dms ipc show: "target x" then "  function f(a: string): string" lines, as { x: ['f(a)', ...] }
export function ipcTargets(text: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  let cur = '';
  for (const line of text.split('\n')) {
    const t = line.match(/^target (\S+)/);
    if (t) {
      cur = t[1];
      out[cur] = [];
    }
    const f = line.match(/^\s+function (\w+)\(([^)]*)\)/);
    if (f && cur)
      out[cur].push(
        `${f[1]}(${f[2]
          .split(',')
          .map((a) => a.split(':')[0].trim())
          .filter(Boolean)
          .join(',')})`,
      );
  }
  return out;
}

// the DMS functions he reaches for most, in the profile itself (no read of pc-detail.md first); the rest there
const INLINE = ['theme', 'brightness'];

export async function buildProfile(r: Run = run, home = homedir()): Promise<{ short: string; detail: string }> {
  const [osr, kernel, cpuinfo, lspci, bat, niriV, outputs, sinks, paired, conns, printers, dirs, dnf, flat, ipc] =
    await Promise.all([
      read('/etc/os-release'),
      read('/proc/sys/kernel/osrelease'),
      read('/proc/cpuinfo'),
      r('lspci', []),
      readdir('/sys/class/power_supply').catch(() => [] as string[]),
      r('niri', ['msg', 'version']),
      r('niri', ['msg', '--json', 'outputs']),
      r('pactl', ['-f', 'json', 'list', 'sinks']),
      r('bluetoothctl', ['devices', 'Paired']),
      r('nmcli', ['-t', '-f', 'NAME,TYPE', 'connection', 'show']),
      r('lpstat', ['-e']),
      read(join(home, '.config/user-dirs.dirs')),
      r('rpm', ['-q', '--qf', '%{VERSION}', 'dnf5']),
      r('flatpak', ['list', '--app', '--columns=application']),
      r('dms', ['ipc', 'show']),
    ]);
  const os = osr.match(/^PRETTY_NAME="?([^"\n]*)/m)?.[1] || 'Linux';
  const cpu = cpuinfo.match(/^model name\s*:\s*(.*)$/m)?.[1]?.trim();
  const gpus = lspci
    .split('\n')
    .filter((l) => /VGA|3D|Display/.test(l))
    .map((l) => l.replace(/^.*?: /, '').replace(/ \(rev \w+\)$/, ''));
  const json = (s: string) => {
    try {
      return JSON.parse(s);
    } catch {
      return null;
    }
  };
  const screens = Object.values((json(outputs) ?? {}) as Record<string, Record<string, unknown>>).map((o) => {
    const modes = (o.modes as { width: number; height: number; refresh_rate: number }[]) ?? [];
    const m = modes[o.current_mode as number] ?? modes[0];
    return `${o.name} ${[o.make, o.model].filter(Boolean).join(' ')}${m ? ` ${m.width}x${m.height} ${Math.round(m.refresh_rate / 1000)} Hz` : ''}`;
  });
  const outs = ((json(sinks) ?? []) as { name: string; description: string }[]).map(
    (s) => `${s.name} (${s.description})`,
  );
  const devices = [...paired.matchAll(/^Device (\S+) (.+)$/gm)].map((m) => `${m[2]} (${m[1]})`);
  const links = conns
    .split('\n')
    .map((l) => l.split(':'))
    .filter((p) => p[0] && p[1] && p[1] !== 'loopback')
    .map((p) => `${p[0]} (${p[1].replace(/^802-11-wireless$/, 'wifi').replace(/^802-3-ethernet$/, 'ethernet')})`);
  const folders = [...dirs.matchAll(/^XDG_\w+_DIR="\$HOME\/([^"]+)"/gm)].map((m) => `~/${m[1]}`);
  const targets = ipcTargets(ipc);
  const others = Object.keys(targets).filter((t) => !INLINE.includes(t));
  const apps = flat.split('\n').filter(Boolean).length;
  const line = (label: string, items: string[], none = 'none') =>
    `- ${label}: ${items.length ? items.join('; ') : none}`;
  const short = [
    `- System: ${os}, kernel ${kernel.trim() || '?'}; ${cpu ?? 'CPU'} (${cpus().length} threads), ${Math.round(totalmem() / 2 ** 30)} GB RAM${gpus.length ? `; GPU ${gpus.join(', ')}` : ''}; ${bat.some((b) => b.startsWith('BAT')) ? 'a battery' : 'no battery (a desktop)'}`,
    `- Desktop: niri ${niriV.match(/Compositor version: (\S+)/)?.[1] ?? ''} (config ~/.config/niri/config.kdl), DMS (settings ~/.config/dms/settings.json)${screens.length ? `; screens: ${screens.join(', ')}` : ''}`,
    line('Sound outputs', outs),
    line('Bluetooth, paired', devices),
    line('Saved network connections', links),
    line('Printers', printers.split('\n').filter(Boolean)),
    line('Folders', folders),
    `- Packages: dnf${dnf ? ` (dnf5 ${dnf.trim()})` : ''}, flatpak (${apps} apps), fwupd for firmware`,
    Object.keys(targets).length
      ? `- DMS IPC (dms ipc call <target> <function> [args]): ${[
          ...INLINE.filter((t) => targets[t]).map((t) => `${t}: ${targets[t].join(', ')}`),
          others.length
            ? `other targets ${others.join(', ')}, their functions in ${tilde(join(knowledgeDir(), 'pc-detail.md'))}`
            : '',
        ]
          .filter(Boolean)
          .join('; ')}`
      : '',
  ]
    .filter(Boolean)
    .map(tilde)
    .join('\n')
    .slice(0, PROFILE_MAX);
  const detail = [
    '# This PC, in detail (BMO reads it when the profile in his prompt is not enough)',
    '',
    '## DMS IPC: dms ipc call <target> <function> [args]',
    ...Object.entries(targets).map(([t, fns]) => `- ${t}: ${fns.join(' ')}`),
    '',
    '## Screens',
    ...screens.map((s) => `- ${s}`),
  ]
    .map(tilde)
    .join('\n');
  return { short, detail };
}

// The files written when what they say changed (a profile that changes busts the prompt's cache, so no date in it)
export async function refreshProfile(r: Run = run, dir = knowledgeDir()): Promise<string> {
  const { short, detail } = await buildProfile(r);
  await mkdir(dir, { recursive: true });
  for (const [name, text] of [
    ['pc.md', short],
    ['pc-detail.md', detail],
  ]) {
    if ((await read(join(dir, name))) === text) continue;
    await writeFile(join(dir, `${name}.tmp`), text);
    await rename(join(dir, `${name}.tmp`), join(dir, name));
  }
  return short;
}

// What goes into the prompt: the profile and the accepted memories, each cut to its size. Read at each turn, at once
// (two small files): a change shows at the next message and the turn waits on nothing.
export function readKnowledge(dir = knowledgeDir()): { profile: string; prefs: string } {
  const get = (name: string) => {
    try {
      return readFileSync(join(dir, name), 'utf8').trim();
    } catch {
      return '';
    }
  };
  return { profile: get('pc.md').slice(0, PROFILE_MAX), prefs: get('prefs.md').slice(-PREFS_MAX) };
}

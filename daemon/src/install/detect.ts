// What the installer finds on this PC, read once when Settings › System › Dependencies (or the first run) asks and again after
// each install, never in a loop: which commands and files are there (one fixed sh, the names as its arguments, as
// Shelf's Tools.qml does), the package manager (the first of dnf, zypper, pacman, apt-get), an atomic system
// (/run/ostree-booted), the system's name (/etc/os-release, only for the words), the graphics card (local/hardware.ts),
// the battery and the charger (/sys/class/power_supply), the network (NetworkManager: online, metered) and the room
// left in BMO's folder.
import { execFile } from 'node:child_process';
import { access, readdir, readFile, statfs } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Hardware } from '../local/hardware.ts';
import { MANAGERS, type Manager } from './catalog.ts';

export type Power = { battery: number | null; onBattery: boolean };
export type Net = { online: boolean; metered: boolean };
export type Probe = {
  found: Set<string>;
  manager: Manager | '';
  atomic: boolean;
  os: string;
  hw: Hardware;
  power: Power;
  net: Net;
  freeMB: number;
};

export type Run = (cmd: string, args: string[]) => Promise<string>;
const run: Run = (cmd, args) =>
  new Promise((done) => execFile(cmd, args, { timeout: 8000 }, (e, out) => done(e ? '' : String(out))));

// The commands found (sbin too: Debian keeps it out of a user's PATH) and the files that exist, one line each
const SCRIPT =
  'PATH=$PATH:/usr/sbin:/sbin; for t; do case $t in /*) [ -e "$t" ] && echo "$t";; *) command -v "$t" >/dev/null 2>&1 && echo "$t";; esac; done; true';
export async function found(names: string[], r: Run = run): Promise<Set<string>> {
  const out = await r('sh', ['-c', SCRIPT, 'sh', ...names]);
  return new Set(out.split('\n').filter(Boolean));
}

// "Fedora Linux 45 (Workstation Edition)" reads "Fedora Linux 45"
export function osName(text: string): string {
  const v = (k: string) => new RegExp(`^${k}="?([^"\\n]*)"?$`, 'm').exec(text)?.[1] ?? '';
  return [v('NAME'), v('VERSION_ID')].filter(Boolean).join(' ') || 'Linux';
}

// A battery that discharges, or batteries and no charger online: on battery; its level the batteries' mean
export async function power(sys = '/sys/class/power_supply'): Promise<Power> {
  const read = (f: string) =>
    readFile(f, 'utf8').then(
      (s) => s.trim(),
      () => '',
    );
  let mains = false;
  let discharging = false;
  const levels: number[] = [];
  for (const d of await readdir(sys).catch(() => [])) {
    const type = await read(join(sys, d, 'type'));
    if (type === 'Mains' || type === 'USB') mains ||= (await read(join(sys, d, 'online'))) === '1';
    if (type !== 'Battery' || (await read(join(sys, d, 'scope'))) === 'Device') continue;
    const level = Number(await read(join(sys, d, 'capacity')));
    if (Number.isFinite(level)) levels.push(level);
    discharging ||= (await read(join(sys, d, 'status'))) === 'Discharging';
  }
  if (!levels.length) return { battery: null, onBattery: false };
  return {
    battery: Math.round(levels.reduce((a, b) => a + b, 0) / levels.length),
    onBattery: discharging || !mains,
  };
}

// NetworkManager's connectivity ("full", "limited", "portal", "none"); without nmcli BMO takes it as online
export function net(connectivity: string, metered: string): Net {
  const c = connectivity.trim();
  return {
    online: c !== 'none' && c !== 'portal',
    metered: metered.split('\n').some((l) => l.trim().startsWith('yes')),
  };
}

export async function freeMB(dir: string): Promise<number> {
  for (let d = dir; ; d = dirname(d)) {
    const s = await statfs(d).catch(() => null);
    if (s) return Math.floor((s.bavail * s.bsize) / 2 ** 20);
    if (d === dirname(d)) return 0;
  }
}

export async function probe(o: {
  names: string[];
  dataDir: string;
  hardware: () => Promise<Hardware>;
  run?: Run;
  sys?: string;
  osRelease?: string;
  ostree?: string;
}): Promise<Probe> {
  const r = o.run ?? run;
  const [have, os, atomic, hw, pw, conn, metered, free] = await Promise.all([
    found([...o.names, ...MANAGERS, 'rpm-ostree', 'nmcli'], r),
    readFile(o.osRelease ?? '/etc/os-release', 'utf8').catch(() => ''),
    access(o.ostree ?? '/run/ostree-booted').then(
      () => true,
      () => false,
    ),
    o.hardware(),
    power(o.sys),
    r('nmcli', ['-t', '-g', 'CONNECTIVITY', 'general']),
    r('nmcli', ['-t', '-g', 'GENERAL.METERED', 'device', 'show']),
    freeMB(o.dataDir),
  ]);
  return {
    found: have,
    manager: atomic ? '' : (MANAGERS.find((m) => have.has(m)) ?? ''),
    atomic: atomic && have.has('rpm-ostree'),
    os: osName(os),
    hw,
    power: pw,
    net: have.has('nmcli') ? net(conn, metered) : { online: true, metered: false },
    freeMB: free,
  };
}

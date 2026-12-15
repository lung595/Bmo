// The PC's state for system_info, read without a shell and without root: /proc and /sys first, a few read-only
// programs (df, nvidia-smi, nmcli, dnf, flatpak) when needed. Each part is one compact line. The pending
// updates are slow to learn (dnf may refresh its metadata), so their count is kept a few minutes on disk.
// BMO_SYS_ROOT puts /proc, /sys, /etc and /run elsewhere (the tests' fake system).
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { availableParallelism, homedir, networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { run } from '../run.ts';

export const PARTS = [
  'os',
  'load',
  'memory',
  'temps',
  'disks',
  'battery',
  'gpu',
  'network',
  'processes',
  'updates',
] as const;
export type Part = (typeof PARTS)[number];
// What a call without parts reads: everything but the slow updates
export const DEFAULT_PARTS: Part[] = PARTS.filter((p) => p !== 'updates');

const UPDATES_TTL = 10 * 60 * 1000;
const root = () => process.env.BMO_SYS_ROOT ?? '';
const at = (p: string) => join(root() || '/', p);
const read = (p: string) =>
  readFile(at(p), 'utf8').then(
    (s) => s.trim(),
    () => '',
  );
const list = (p: string) => readdir(at(p)).catch(() => [] as string[]);
const gib = (bytes: number) => (bytes / 2 ** 30).toFixed(1);
const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);

export function osRelease(text: string): string {
  const v = (k: string) => text.match(new RegExp(`^${k}=("?)(.*)\\1$`, 'm'))?.[2] ?? '';
  return v('PRETTY_NAME') || [v('NAME'), v('VERSION')].filter(Boolean).join(' ');
}

async function os(): Promise<string> {
  const [rel, kernel, host] = await Promise.all([
    read('etc/os-release'),
    read('proc/sys/kernel/osrelease'),
    read('proc/sys/kernel/hostname'),
  ]);
  return [osRelease(rel) || 'unknown', kernel && `kernel ${kernel}`, host && `host ${host}`]
    .filter(Boolean)
    .join(' · ');
}

export function uptimeText(secs: number): string {
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}

async function load(): Promise<string> {
  const [up, avg] = await Promise.all([read('proc/uptime'), read('proc/loadavg')]);
  const l = avg.split(/\s+/);
  return `up ${uptimeText(Number(up.split(/\s+/)[0]) || 0)} · load ${l.slice(0, 3).join(' ')} (${availableParallelism()} CPUs)`;
}

export function meminfo(text: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of text.matchAll(/^(\w+):\s+(\d+)\s*kB/gm)) out[m[1]] = Number(m[2]) * 1024;
  return out;
}

async function memory(): Promise<string> {
  const m = meminfo(await read('proc/meminfo'));
  const used = (m.MemTotal ?? 0) - (m.MemAvailable ?? 0);
  const swapUsed = (m.SwapTotal ?? 0) - (m.SwapFree ?? 0);
  return (
    `RAM ${gib(used)}/${gib(m.MemTotal ?? 0)} GiB used (${pct(used, m.MemTotal ?? 0)}%)` +
    (m.SwapTotal ? ` · swap ${gib(swapUsed)}/${gib(m.SwapTotal)} GiB` : ' · no swap')
  );
}

// hwmon drivers by what they measure
const SENSOR_NAMES: [RegExp, string][] = [
  [/^(k10temp|coretemp|zenpower|cpu_thermal|x86_pkg_temp)/, 'CPU'],
  [/^nvme/, 'NVMe'],
  [/^(amdgpu|nouveau|radeon|i915|xe)$/, 'GPU'],
  [/^(iwlwifi|ath|mt7)/, 'Wi-Fi'],
  [/^acpitz/, 'board'],
  [/^(r8169|igc|e1000|atlantic)/, 'Ethernet'],
  [/^(drivetemp|sata)/, 'disk'],
];

async function temps(): Promise<string> {
  const out: string[] = [];
  for (const h of (await list('sys/class/hwmon')).sort()) {
    const dir = `sys/class/hwmon/${h}`;
    const name = await read(`${dir}/name`);
    const files = (await list(dir)).filter((f) => /^temp\d+_input$/.test(f));
    let best: { t: number; label: string } | null = null;
    for (const f of files) {
      const t = Number(await read(`${dir}/${f}`)) / 1000;
      if (!Number.isFinite(t) || t <= 0 || t > 150) continue;
      const label = await read(`${dir}/${f.replace('_input', '_label')}`);
      if (!best || t > best.t) best = { t, label };
    }
    if (!best) continue;
    const kind = SENSOR_NAMES.find(([r]) => r.test(name))?.[1] ?? name;
    out.push(`${kind} ${Math.round(best.t)}°C${best.label ? ` (${name} ${best.label})` : ` (${name})`}`);
  }
  if (!out.length)
    for (const z of (await list('sys/class/thermal')).filter((x) => x.startsWith('thermal_zone')).sort()) {
      const t = Number(await read(`sys/class/thermal/${z}/temp`)) / 1000;
      if (t > 0) out.push(`${(await read(`sys/class/thermal/${z}/type`)) || z} ${Math.round(t)}°C`);
    }
  return out.join(' · ') || 'no sensor found';
}

// df -PT -B1's lines, one per file system (btrfs subvolumes share one), its mount points joined
export function dfLines(text: string): string {
  const seen = new Map<string, { type: string; size: number; used: number; mounts: string[] }>();
  for (const line of text.split('\n').slice(1)) {
    const f = line.trim().split(/\s+/);
    if (f.length < 7) continue;
    const [dev, type, size, used] = f;
    const mount = f.slice(6).join(' ');
    const e = seen.get(dev);
    if (e) e.mounts.push(mount);
    else seen.set(dev, { type, size: Number(size), used: Number(used), mounts: [mount] });
  }
  return [...seen.values()]
    .filter((e) => e.size > 0)
    .sort((a, b) => b.size - a.size)
    .slice(0, 6)
    .map((e) => {
      const m = e.mounts.sort((a, b) => a.length - b.length);
      return `${m.slice(0, 3).join(' ')} ${gib(e.used)}/${gib(e.size)} GiB (${pct(e.used, e.size)}%) ${e.type}`;
    })
    .join(' · ');
}

async function disks(): Promise<string> {
  const x = ['tmpfs', 'devtmpfs', 'squashfs', 'overlay', 'efivarfs', 'fuse.portal', 'fuse.gvfsd-fuse'];
  const r = await run('df', ['-PT', '-B1', ...x.flatMap((t) => ['-x', t])], { timeout: 5000 });
  return dfLines(r.out) || 'unknown';
}

const hm = (h: number) => {
  const m = Math.round(h * 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};
// How long until empty or full at the present draw, from energy (µWh, µW) or charge (µAh, µA); '' when idle or unknown
async function timeLeft(d: string, status: string): Promise<string> {
  const n = async (f: string) => Number(await read(`${d}/${f}`)) || 0;
  const [eNow, eFull, pNow, cNow, cFull, iNow] = await Promise.all(
    ['energy_now', 'energy_full', 'power_now', 'charge_now', 'charge_full', 'current_now'].map(n),
  );
  const [now, full, rate] = pNow ? [eNow, eFull, pNow] : [cNow, cFull, iNow];
  if (!rate || !full) return '';
  if (status === 'Discharging') return `, ${hm(now / rate)} left`;
  if (status === 'Charging') return `, full in ${hm((full - now) / rate)}`;
  return '';
}

async function battery(): Promise<string> {
  const out: string[] = [];
  let ac: boolean | null = null;
  for (const s of (await list('sys/class/power_supply')).sort()) {
    const d = `sys/class/power_supply/${s}`;
    const type = await read(`${d}/type`);
    if (type === 'Mains') ac = (await read(`${d}/online`)) === '1' || ac === true;
    if (type !== 'Battery') continue;
    const [cap, status, scope, model] = await Promise.all(
      ['capacity', 'status', 'scope', 'model_name'].map((f) => read(`${d}/${f}`)),
    );
    const who = scope === 'Device' ? `device ${model || s}` : 'PC';
    out.push(`${who} ${cap || '?'}% ${status.toLowerCase() || 'unknown'}${await timeLeft(d, status)}`);
  }
  if (!out.some((x) => x.startsWith('PC'))) out.unshift('no PC battery');
  if (ac !== null) out.push(ac ? 'on AC' : 'on battery');
  return out.join(' · ');
}

// nvidia-smi --query-gpu=name,temperature.gpu,utilization.gpu,memory.used,memory.total --format=csv,noheader,nounits
export function nvidiaLines(text: string): string {
  return text
    .split('\n')
    .filter((l) => l.includes(','))
    .map((l) => {
      const [name, temp, util, used, total] = l.split(',').map((x) => x.trim());
      return `${name} · ${Math.round(Number(temp))}°C · ${util}% busy · VRAM ${gib(Number(used) * 2 ** 20)}/${gib(Number(total) * 2 ** 20)} GiB`;
    })
    .join(' · ');
}

async function gpu(): Promise<string> {
  const r = await run(
    'nvidia-smi',
    ['--query-gpu=name,temperature.gpu,utilization.gpu,memory.used,memory.total', '--format=csv,noheader,nounits'],
    { timeout: 5000 },
  );
  const out: string[] = [];
  if (r.code === 0 && r.out) out.push(nvidiaLines(r.out));
  for (const c of (await list('sys/class/drm')).filter((x) => /^card\d+$/.test(x)).sort()) {
    const d = `sys/class/drm/${c}/device`;
    const busy = await read(`${d}/gpu_busy_percent`);
    if (!busy) continue;
    const [used, total] = await Promise.all([read(`${d}/mem_info_vram_used`), read(`${d}/mem_info_vram_total`)]);
    out.push(`${c} · ${busy}% busy${total ? ` · VRAM ${gib(Number(used))}/${gib(Number(total))} GiB` : ''}`);
  }
  return out.join(' · ') || 'no GPU stats (no nvidia-smi, no amdgpu)';
}

// /proc/net/route's default route's interface
export function defaultIface(route: string): string {
  for (const l of route.split('\n').slice(1)) {
    const f = l.trim().split(/\s+/);
    if (f[1] === '00000000' && f[7] === '00000000') return f[0];
  }
  return '';
}

async function network(): Promise<string> {
  const def = defaultIface(await read('proc/net/route'));
  const ifs = Object.entries(networkInterfaces())
    .filter(([n]) => n !== 'lo' && !/^(docker|veth|br-|virbr|podman)/.test(n))
    .map(([n, a]) => {
      const v4 = (a ?? []).filter((x) => x.family === 'IPv4' && !x.internal).map((x) => x.address);
      return v4.length ? `${n}${n === def ? ' (default)' : ''} ${v4.join(' ')}` : '';
    })
    .filter(Boolean);
  const r = await run('nmcli', ['-t', '-f', 'NAME,TYPE,DEVICE', 'connection', 'show', '--active'], { timeout: 4000 });
  const active =
    r.code === 0
      ? r.out
          .split('\n')
          .map((l) => l.split(':'))
          .filter((f) => f.length >= 3 && !/loopback|bridge/.test(f[1]))
          .map(
            ([name, type, dev]) =>
              `${type.replace('802-11-wireless', 'Wi-Fi').replace('802-3-ethernet', 'wired')} "${name}" on ${dev}`,
          )
      : [];
  return [...ifs, ...active].join(' · ') || (def ? `default ${def}` : 'offline');
}

// Each process's CPU time and memory, from /proc/<pid>/stat
async function sample(): Promise<{ total: number; procs: Map<string, { name: string; cpu: number; rss: number }> }> {
  const stat = await read('proc/stat');
  const total = (stat.split('\n')[0] ?? '')
    .split(/\s+/)
    .slice(1)
    .reduce((n, x) => n + (Number(x) || 0), 0);
  const procs = new Map<string, { name: string; cpu: number; rss: number }>();
  const pids = (await list('proc')).filter((p) => /^\d+$/.test(p));
  await Promise.all(
    pids.map(async (pid) => {
      const s = await read(`proc/${pid}/stat`);
      const close = s.lastIndexOf(')');
      if (close < 0) return;
      const name = s.slice(s.indexOf('(') + 1, close);
      const f = s.slice(close + 2).split(' ');
      procs.set(pid, { name, cpu: Number(f[11]) + Number(f[12]), rss: Number(f[21]) * 4096 });
    }),
  );
  return { total, procs };
}

export function topProcesses(
  a: Awaited<ReturnType<typeof sample>>,
  b: Awaited<ReturnType<typeof sample>>,
  cpus: number,
): string {
  const dt = b.total - a.total || 1;
  const by = new Map<string, { cpu: number; rss: number; n: number }>();
  for (const [pid, p] of b.procs) {
    const before = a.procs.get(pid);
    const cpu = before ? (100 * cpus * (p.cpu - before.cpu)) / dt : 0;
    const e = by.get(p.name) ?? { cpu: 0, rss: 0, n: 0 };
    e.cpu += Math.max(0, cpu);
    e.rss += p.rss;
    e.n++;
    by.set(p.name, e);
  }
  const all = [...by.entries()];
  const n = (e: { n: number }) => (e.n > 1 ? ` ×${e.n}` : '');
  const cpu = all
    .filter(([, e]) => e.cpu >= 0.5)
    .sort((x, y) => y[1].cpu - x[1].cpu)
    .slice(0, 5)
    .map(([k, e]) => `${k}${n(e)} ${Math.round(e.cpu)}%`);
  const ram = all
    .sort((x, y) => y[1].rss - x[1].rss)
    .slice(0, 5)
    .map(([k, e]) => `${k}${n(e)} ${gib(e.rss)} GiB`);
  return `CPU: ${cpu.join(', ') || 'all idle'} | RAM: ${ram.join(', ')}`;
}

async function processes(): Promise<string> {
  const a = await sample();
  await new Promise((r) => setTimeout(r, 400));
  return topProcesses(a, await sample(), availableParallelism());
}

// dnf check-update's package lines (name.arch version repo)
export function dnfUpdates(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim().split(/\s+/))
    .filter((f) => f.length === 3 && /^[\w.+-]+\.(x86_64|noarch|i686|aarch64|src|ppc64le|s390x)$/.test(f[0]))
    .map((f) => f[0].replace(/\.[^.]+$/, ''));
}

const cacheFile = () => join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'heybmo', 'updates.json');
// once updates are installed, the next read learns them again
export const forgetUpdates = () => rm(cacheFile(), { force: true });

async function updates(): Promise<string> {
  try {
    const c = JSON.parse(await readFile(cacheFile(), 'utf8'));
    if (Date.now() - c.at < UPDATES_TTL && typeof c.text === 'string')
      return `${c.text} (checked ${Math.round((Date.now() - c.at) / 60000)} min ago)`;
  } catch {}
  const ostree = (await list('run')).includes('ostree-booted');
  const [dnf, flat, tree] = await Promise.all([
    ostree ? null : run('dnf', ['check-update', '-q', '--assumeno'], { timeout: 45000, input: '' }),
    run('flatpak', ['remote-ls', '--updates', '--columns=application'], { timeout: 30000 }),
    ostree ? run('rpm-ostree', ['upgrade', '--check'], { timeout: 45000 }) : null,
  ]);
  const parts: string[] = [];
  if (dnf) {
    const names = dnfUpdates(dnf.out);
    if (dnf.code === 0 || dnf.code === 100)
      parts.push(
        `dnf ${names.length}${names.length ? ` (${names.slice(0, 8).join(', ')}${names.length > 8 ? ', …' : ''})` : ''}`,
      );
    else parts.push('dnf: could not check');
  }
  if (tree)
    parts.push(
      tree.code === 0 && /AvailableUpdate/i.test(tree.out)
        ? 'rpm-ostree: a new image is available'
        : tree.code === 0
          ? 'rpm-ostree: up to date'
          : 'rpm-ostree: could not check',
    );
  const apps = flat.code === 0 ? flat.out.split('\n').filter((l) => l.trim()) : null;
  parts.push(
    apps
      ? `flatpak ${apps.length}${apps.length ? ` (${apps.slice(0, 5).join(', ')})` : ''}`
      : 'flatpak: none or not installed',
  );
  const text = parts.join(' · ');
  await mkdir(join(cacheFile(), '..'), { recursive: true }).catch(() => {});
  await writeFile(cacheFile(), JSON.stringify({ at: Date.now(), text })).catch(() => {});
  return `${text} (checked now)`;
}

const READERS: Record<Part, () => Promise<string>> = {
  os,
  load,
  memory,
  temps,
  disks,
  battery,
  gpu,
  network,
  processes,
  updates,
};

// The asked parts, one line each, in PARTS order
export async function systemInfo(parts: Part[] = DEFAULT_PARTS): Promise<string> {
  const want = PARTS.filter((p) => parts.includes(p));
  const lines = await Promise.all(
    want.map((p) =>
      READERS[p]().then(
        (t) => `${p}: ${t}`,
        (e) => `${p}: unavailable (${e?.message ?? e})`,
      ),
    ),
  );
  return lines.join('\n');
}

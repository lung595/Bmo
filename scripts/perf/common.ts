// What the perf scripts share: where Qt's qml is, a sample's statistics, the JSON they write to docs/perf/data.
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const DATA = join(import.meta.dirname, '../../docs/perf/data');

export function qmlBinary(): string {
  if (process.env.QML_BIN) return process.env.QML_BIN;
  for (const p of ['/usr/lib64/qt6/bin/qml', '/usr/lib/qt6/bin/qml', '/usr/bin/qml6', '/usr/bin/qml'])
    if (existsSync(p)) return p;
  throw new Error('Qt 6 `qml` not found; set QML_BIN');
}

export function stats(xs: number[]): { n: number; mean: number; median: number; p95: number; max: number } {
  const s = [...xs].sort((a, b) => a - b);
  const at = (q: number) => s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0;
  const r = (x: number) => Math.round(x * 100) / 100;
  return {
    n: s.length,
    mean: r(s.reduce((a, b) => a + b, 0) / (s.length || 1)),
    median: r(at(0.5)),
    p95: r(at(0.95)),
    max: r(s.at(-1) ?? 0),
  };
}

// A process's CPU (user + system ticks) and its threads' context switches (each a wakeup or a preemption: powertop's
// count needs root, this one does not)
export type ProcSample = { ticks: number; switches: number; rssKb: number };
export async function sampleProc(pid: number): Promise<ProcSample | null> {
  try {
    const stat = (await readFile(`/proc/${pid}/stat`, 'utf8')).split(') ')[1].split(' ');
    let switches = 0;
    for (const t of await readdir(`/proc/${pid}/task`)) {
      const s = await readFile(`/proc/${pid}/task/${t}/status`, 'utf8').catch(() => '');
      for (const m of s.matchAll(/ctxt_switches:\s+(\d+)/g)) switches += Number(m[1]);
    }
    const rss = (await readFile(`/proc/${pid}/status`, 'utf8')).match(/VmRSS:\s+(\d+)/);
    return { ticks: Number(stat[11]) + Number(stat[12]), switches, rssKb: rss ? Number(rss[1]) : 0 };
  } catch {
    return null;
  }
}

// pids by a pattern on "name<tab>command line"
export async function pidsOf(re: RegExp): Promise<number[]> {
  const out: number[] = [];
  for (const d of await readdir('/proc')) {
    if (!/^\d+$/.test(d)) continue;
    // the process's name, a tab, then its command line (BMO's processes rename themselves: daemon/src/names.ts)
    const comm = (await readFile(`/proc/${d}/comm`, 'utf8').catch(() => '')).trim();
    const cmd = comm + '\t' + (await readFile(`/proc/${d}/cmdline`, 'utf8').catch(() => '')).replaceAll('\0', ' ');
    if (re.test(cmd) && !cmd.includes('scripts/perf/')) out.push(Number(d));
  }
  return out;
}

// CPU % of one core and switches a second over `seconds`, per named group of processes
export async function watch(
  groups: Record<string, RegExp>,
  seconds: number,
): Promise<Record<string, { cpuPct: number; switchesPerS: number; rssMb: number; pids: number[] }>> {
  const HZ = 100;
  const pids: Record<string, number[]> = {};
  for (const [k, re] of Object.entries(groups)) pids[k] = await pidsOf(re);
  const before = new Map<number, ProcSample>();
  for (const p of Object.values(pids).flat()) {
    const s = await sampleProc(p);
    if (s) before.set(p, s);
  }
  const t0 = Date.now();
  await new Promise((r) => setTimeout(r, seconds * 1000));
  const dt = (Date.now() - t0) / 1000;
  const out: Record<string, { cpuPct: number; switchesPerS: number; rssMb: number; pids: number[] }> = {};
  for (const [k, ps] of Object.entries(pids)) {
    let ticks = 0;
    let sw = 0;
    let rss = 0;
    for (const p of ps) {
      const a = before.get(p);
      const b = await sampleProc(p);
      if (!a || !b) continue;
      ticks += b.ticks - a.ticks;
      sw += b.switches - a.switches;
      rss += b.rssKb;
    }
    out[k] = {
      cpuPct: Math.round((ticks / HZ / dt) * 1000) / 10,
      switchesPerS: Math.round(sw / dt),
      rssMb: Math.round(rss / 1024),
      pids: ps,
    };
  }
  return out;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function writeData(name: string, data: unknown): Promise<void> {
  await mkdir(DATA, { recursive: true });
  await writeFile(
    join(DATA, name + '.json'),
    JSON.stringify({ at: new Date().toISOString(), ...(data as object) }, null, 1) + '\n',
  );
}

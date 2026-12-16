// Wakeups a second of quickshell, the daemon and BMO's workers, BMO hidden then shown (the Island open at rest).
// powertop's count needs root: run as root, `powertop --csv` is read too; else each thread's context switches
// (/proc/<pid>/task/*/status: every wakeup is one, plus preemptions) stand for it.
// `node scripts/perf/wakeups.ts [label] [seconds]` writes docs/perf/data/wakeups-<label>.json.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sleep, watch, writeData } from './common.ts';
import { GROUPS, ipc, keepHistory, silentDaemon } from './shell-cpu.ts';

// powertop's own wakeups a second for the lines that name our processes (root only)
function powertop(secs: number): Record<string, number> | null {
  if (process.getuid?.() !== 0) return null;
  const dir = mkdtempSync(join(tmpdir(), 'bmo-powertop-'));
  try {
    const csv = join(dir, 'p.csv');
    execFileSync('powertop', ['--csv=' + csv, '--time=' + secs], { stdio: 'ignore' });
    const out: Record<string, number> = {};
    for (const line of readFileSync(csv, 'utf8').split('\n')) {
      const m = line.match(/^([^;]*);\s*([\d.]+)\s*;[^;]*;\s*Process;\s*.*?(qs|bmo[\w-]*|node|python)/);
      if (m) out[line.split(';').slice(3, 5).join(' ').trim()] = Number(m[2]);
    }
    return out;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const label = process.argv[2] ?? 'now';
  const secs = Number(process.argv[3] ?? 30);
  const restore = keepHistory();
  const daemon = await silentDaemon();
  const out: Record<string, unknown> = {};
  try {
    ipc('hide');
    await sleep(3000);
    out.hidden = await watch(GROUPS, secs);
    out.hiddenPowertop = powertop(secs);
    ipc('show');
    await sleep(5000);
    out.shown = await watch(GROUPS, secs);
    out.shownPowertop = powertop(secs);
    ipc('hide');
  } finally {
    daemon.kill();
    await sleep(1000);
    restore();
  }
  console.log(JSON.stringify(out, null, 1));
  await writeData('wakeups-' + label, out);
}

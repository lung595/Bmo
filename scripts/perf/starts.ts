// The daemon's and bmo-pc's start time and memory, this tree against a git ref, interleaved so both see the same
// machine: `node scripts/perf/starts.ts label [passes] --base ref` writes starts-<label>.json and starts-<label>-base.json.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { daemonStart, mcpStart } from './backend.ts';
import { stats, writeData } from './common.ts';
import { keepHistory } from './shell-cpu.ts';

const ROOT = join(import.meta.dirname, '../..');
const args = process.argv.slice(2);
const at = args.indexOf('--base');
const base = at >= 0 ? args.splice(at, 2)[1] : 'HEAD';
const label = args[0] ?? 'now';
const passes = Number(args[1] ?? 5);

// the ref's code beside this tree's node_modules
const dir = mkdtempSync(join(tmpdir(), 'bmo-base-'));
execFileSync('sh', ['-c', `git -C "${ROOT}" archive ${base} | tar -x -C "${dir}"`]);
for (const m of ['node_modules', 'daemon/node_modules', 'mcp/node_modules'])
  try {
    symlinkSync(join(ROOT, m), join(dir, m));
  } catch {}

const restore = await keepHistory();
const runs: Record<string, { daemon: { ms: number; rssMb: number }[]; mcp: { ms: number; rssMb: number }[] }> = {
  now: { daemon: [], mcp: [] },
  base: { daemon: [], mcp: [] },
};
try {
  for (let i = 0; i < passes; i++)
    for (const [k, root] of [
      ['base', dir],
      ['now', ROOT],
    ] as const) {
      runs[k].daemon.push(await daemonStart(root));
      runs[k].mcp.push(await mcpStart(root));
    }
} finally {
  await restore();
}
for (const [k, r] of Object.entries(runs)) {
  const out = {
    ref: k === 'base' ? base : 'tree',
    daemonMs: stats(r.daemon.map((x) => x.ms)),
    daemonRssMb: stats(r.daemon.map((x) => x.rssMb)),
    mcpMs: stats(r.mcp.map((x) => x.ms)),
    mcpRssMb: stats(r.mcp.map((x) => x.rssMb)),
  };
  writeData(k === 'base' ? `starts-${label}-base` : `starts-${label}`, out);
  console.log(k, JSON.stringify(out));
}

// The back end's costs: the daemon's and bmo-pc's start time and memory (RSS), the Island's opening (cold: no
// daemon yet; warm: it runs), and the time to the first word of a reply, per brain (the claude CLI, and the local
// one when installed). Talks to the real daemon (silent) and puts the history and the brain setting back after.
// `node scripts/perf/backend.ts [label]` writes docs/perf/data/backend-<label>.json.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pidsOf, sampleProc, sleep, stats, writeData } from './common.ts';
import { ipc, keepHistory } from './shell-cpu.ts';

const ROOT = join(import.meta.dirname, '../..');
const SOCK = join(process.env.XDG_RUNTIME_DIR ?? '/tmp', 'heybmo.sock');
const PROVIDERS = join(homedir(), '.config/heybmo/providers.json');
const env = { ...process.env, BMO_VOICE_VOLUME: '0', BMO_FRAMES: 'off' };

const canConnect = () =>
  new Promise<boolean>((r) => {
    const s = connect(SOCK, () => {
      s.end();
      r(true);
    }).on('error', () => r(false));
  });
const stopDaemon = async () => {
  try {
    execFileSync('pkill', ['-x', 'bmo']);
  } catch {}
  for (let i = 0; i < 50 && (await pidsOf(/^bmo\t/)).length; i++) await sleep(100);
};
const rssMb = async (pid: number) => Math.round(((await sampleProc(pid))?.rssKb ?? 0) / 1024);

// from spawn to the socket answering, then its memory once settled
export async function daemonStart(root = ROOT) {
  await stopDaemon();
  const t0 = performance.now();
  const d = spawn('node', [join(root, 'daemon/src/main.ts'), '--serve'], { env, stdio: 'ignore' });
  while (!(await canConnect())) await sleep(5);
  const ms = performance.now() - t0;
  await sleep(3000);
  const rss = await rssMb(d.pid ?? 0);
  d.kill();
  await sleep(500);
  return { ms: Math.round(ms), rssMb: rss };
}

// bmo-pc over stdio: from spawn to its answer to initialize, then its memory after tools/list
export async function mcpStart(root = ROOT) {
  const t0 = performance.now();
  const p = spawn('node', [join(root, 'mcp/src/main.ts')], { env, stdio: ['pipe', 'pipe', 'ignore'] });
  let buf = '';
  const answered = (id: number) =>
    new Promise<void>((r) =>
      p.stdout.on('data', (c) => {
        buf += c;
        if (buf.includes('"id":' + id)) r();
      }),
    );
  const send = (o: object) => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n');
  send({
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'perf', version: '0' } },
  });
  await answered(1);
  const ms = performance.now() - t0;
  send({ method: 'notifications/initialized' });
  send({ id: 2, method: 'tools/list' });
  await answered(2);
  await sleep(1000);
  const rss = await rssMb(p.pid ?? 0);
  p.kill();
  return { ms: Math.round(ms), rssMb: rss };
}

// toggle until the sheet's face has painted; and until the daemon's socket answers (the chat starts it when cold)
async function islandOpen() {
  ipc('hide');
  await sleep(1500);
  const t0 = performance.now();
  ipc('toggle');
  const socket = (async () => {
    while (!(await canConnect())) await sleep(5);
    return Math.round(performance.now() - t0);
  })();
  while (!/^\d/.test(ipc('paintMs'))) await sleep(10);
  const ms = Math.round(performance.now() - t0);
  return { ms, socketMs: await socket };
}

// a question from the terminal: ms to the first byte of the reply, and to its end
async function firstWord(question: string) {
  const t0 = performance.now();
  let first = 0;
  await new Promise<void>((r) => {
    const p = spawn('node', [join(ROOT, 'daemon/src/main.ts'), question], { env, stdio: ['ignore', 'pipe', 'ignore'] });
    p.stdout.on('data', () => {
      first ||= performance.now() - t0;
    });
    p.on('exit', () => r());
  });
  return { firstMs: Math.round(first), totalMs: Math.round(performance.now() - t0) };
}

async function brainRuns(n: number) {
  const runs = [];
  for (let i = 0; i < n; i++) runs.push(await firstWord('Quelle heure est-il à Tokyo, en une phrase ?'));
  return { runs, first: stats(runs.map((r) => r.firstMs)) };
}

if (import.meta.main) {
  const label = process.argv[2] ?? 'now';
  const out: Record<string, unknown> = {};
  const restore = keepHistory();
  const providers = existsSync(PROVIDERS) ? readFileSync(PROVIDERS) : null;
  try {
    const ds = [];
    for (let i = 0; i < 5; i++) ds.push(await daemonStart());
    out.daemonStart = { ms: stats(ds.map((d) => d.ms)), rssMb: stats(ds.map((d) => d.rssMb)) };
    const ms = [];
    for (let i = 0; i < 5; i++) ms.push(await mcpStart());
    out.mcpStart = { ms: stats(ms.map((d) => d.ms)), rssMb: stats(ms.map((d) => d.rssMb)) };
    // cold: no daemon, the chat starts one; warm: the same daemon, opened again
    const cold = [];
    const warm = [];
    for (let i = 0; i < 3; i++) {
      await stopDaemon();
      cold.push(await islandOpen());
      await sleep(4000);
      warm.push(await islandOpen());
    }
    // with the chat open: how many bmo-pc run, and the daemon's memory
    await sleep(5000);
    const pcs = await pidsOf(/^bmo-pc\t/);
    const daemons = await pidsOf(/^bmo\t/);
    out.island = {
      coldMs: stats(cold.map((c) => c.ms)),
      warmMs: stats(warm.map((c) => c.ms)),
      coldSocketMs: stats(cold.map((c) => c.socketMs)),
      bmoPcWhileOpen: pcs.length,
      bmoPcRssMb: await Promise.all(pcs.map(rssMb)),
      daemonRssMb: await Promise.all(daemons.map(rssMb)),
    };
    ipc('hide');
    // the brain in use (warm daemon), then the local one when it is installed
    await stopDaemon();
    spawn('node', [join(ROOT, 'daemon/src/main.ts'), '--serve'], { env, stdio: 'ignore' });
    await sleep(3000);
    const cfg = providers ? JSON.parse(String(providers)) : {};
    out['brain:' + (cfg.provider ?? '?') + '/' + (cfg.model ?? '?')] = await brainRuns(5);
    const local = (cfg.pins ?? []).find((p: { provider: string }) => p.provider === 'llama');
    if (local) {
      await stopDaemon();
      writeFileSync(PROVIDERS, JSON.stringify({ ...cfg, provider: 'llama', model: local.model }, null, 2));
      spawn('node', [join(ROOT, 'daemon/src/main.ts'), '--serve'], { env, stdio: 'ignore' });
      await sleep(3000);
      out['brain:llama/' + local.model] = await brainRuns(5);
    }
  } finally {
    await stopDaemon();
    if (providers) writeFileSync(PROVIDERS, providers);
    restore();
  }
  console.log(JSON.stringify(out, null, 1));
  await writeData('backend-' + label, out);
}

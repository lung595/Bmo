// What the daemon writes to disk while a reply streams: a history of 200 exchanges (about 1.3 MB) and a fake
// claude that streams 130 pieces over 4 s, against a git ref (interleaved), from /proc/<pid>/io's wchar (every
// write call, the socket's few kB included: write_bytes misses a tmpfs).
// `node scripts/perf/history-io.ts label [passes] --base ref` writes history-io-<label>(-base).json.
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { sleep, stats, writeData } from './common.ts';

const ROOT = join(import.meta.dirname, '../..');
const args = process.argv.slice(2);
const at = args.indexOf('--base');
const base = at >= 0 ? args.splice(at, 2)[1] : 'HEAD';
const label = args[0] ?? 'now';
const passes = Number(args[1] ?? 3);

const FAKE = `#!/usr/bin/env node
require('readline').createInterface({ input: process.stdin }).on('line', async () => {
  const out = (o) => console.log(JSON.stringify(o));
  for (let i = 0; i < 130; i++) {
    out({ type: 'stream_event', event: { delta: { type: 'text_delta', text: 'mot' + i + ' ' } } });
    await new Promise((r) => setTimeout(r, 30));
  }
  out({ type: 'result', result: 'x', total_cost_usd: 0, usage: { input_tokens: 1, output_tokens: 1 }, modelUsage: {} });
});
`;

function history(): string {
  const h = [];
  const words = 'Le petit robot range la chambre et chante une chanson pour Finn et Jake. '.repeat(40);
  for (let i = 0; i < 200; i++) {
    h.push({ role: 'user', text: 'question ' + i, at: 1000 + i * 10, session: 's' });
    h.push({ role: 'bmo', text: words + i, at: 1005 + i * 10 });
  }
  return JSON.stringify({ v: 2, session: 's', turns: 1, conv: 0, active: 1, forget: false, history: h });
}

const writes = (pid: number) => Number(/wchar: (\d+)/.exec(readFileSync(`/proc/${pid}/io`, 'utf8'))?.[1] ?? 0);

async function once(root: string): Promise<number> {
  const dir = mkdtempSync(join(tmpdir(), 'bmo-io-'));
  writeFileSync(join(dir, 'claude'), FAKE);
  chmodSync(join(dir, 'claude'), 0o755);
  writeFileSync(join(dir, 'history.json'), history());
  const d = spawn(process.execPath, [join(root, 'daemon/src/main.ts'), '--serve'], {
    env: {
      ...process.env,
      PATH: dir + ':' + process.env.PATH,
      XDG_RUNTIME_DIR: dir,
      BMO_HISTORY: join(dir, 'history.json'),
      XDG_CONFIG_HOME: join(dir, 'config'),
      XDG_CACHE_HOME: join(dir, 'cache'),
      XDG_DATA_HOME: join(dir, 'data'),
      BMO_VOICE_VOLUME: '0',
      BMO_FRAMES: 'off',
    },
    stdio: 'ignore',
  });
  await sleep(2500);
  const s = connect(join(dir, 'heybmo.sock'));
  await new Promise((r) => s.on('connect', r));
  let w0 = 0;
  await new Promise<void>((done) => {
    createInterface({ input: s }).on('line', (l) => {
      const ev = JSON.parse(l);
      if (ev.type === 'user') w0 = writes(d.pid ?? 0);
      else if (ev.type === 'done') done();
    });
    s.write(JSON.stringify({ type: 'say', text: 'raconte' }) + '\n');
  });
  // what the streaming wrote, before the turn's own save (it may land just after done)
  const bytes = writes(d.pid ?? 0) - w0;
  s.end();
  d.kill();
  await sleep(300);
  return bytes;
}

const dir = mkdtempSync(join(tmpdir(), 'bmo-base-'));
execFileSync('sh', ['-c', `git -C "${ROOT}" archive ${base} | tar -x -C "${dir}"`]);
for (const m of ['node_modules', 'daemon/node_modules', 'mcp/node_modules'])
  try {
    symlinkSync(join(ROOT, m), join(dir, m));
  } catch {}
const runs: Record<string, number[]> = { now: [], base: [] };
for (let i = 0; i < passes; i++) {
  runs.base.push(await once(dir));
  runs.now.push(await once(ROOT));
}
for (const [k, r] of Object.entries(runs)) {
  const out = { ref: k === 'base' ? base : 'tree', writtenKb: stats(r.map((b) => Math.round(b / 1024))) };
  writeData(k === 'base' ? `history-io-${label}-base` : `history-io-${label}`, out);
  console.log(k, JSON.stringify(out));
}

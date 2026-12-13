// llama.cpp's own llama-server, installed in BMO's data folder without root: the build named by llama.cpp's latest
// stable release (its nightly-tag.txt), in the archive for the best backend this PC can run (hardware.ts), checked
// against the sha256 GitHub publishes, its paths read before tar unpacks it, then asked which devices it sees. A build
// that sees no GPU (a driver too old, a library missing) is dropped for the next backend, down to the CPU. Nothing
// downloaded is run but llama-server itself.
import { execFile } from 'node:child_process';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { arch } from 'node:os';
import { join } from 'node:path';
import { download, type Progress } from './download.ts';
import { type Backend, type Hardware, pickBackends } from './hardware.ts';

const releases = () => process.env.BMO_LLAMA_RELEASES || 'https://api.github.com/repos/ggml-org/llama.cpp/releases';

type Asset = { name: string; browser_download_url: string; digest?: string | null; size?: number };
// notice: why an NVIDIA card runs without CUDA and what to do ('' when it runs with CUDA, or has no NVIDIA card)
export type Engine = {
  build: string;
  version: string;
  backend: Backend;
  dir: string;
  devices: string[];
  at: number;
  notice: string;
};

const cpu = arch() === 'arm64' ? 'arm64' : 'x64';
// the archives of each backend (CUDA's runtime comes apart, unpacked next to it: llama-server's RUNPATH is $ORIGIN)
const ARCHIVES: Record<Backend, RegExp[]> = {
  'cuda-13': [
    new RegExp(`^llama-b\\d+-bin-ubuntu-cuda-13[\\d.]*-${cpu}\\.tar\\.gz$`),
    new RegExp(`^cudart-llama-b\\d+-bin-ubuntu-cuda-13[\\d.]*-${cpu}\\.tar\\.gz$`),
  ],
  'cuda-12': [
    new RegExp(`^llama-b\\d+-bin-ubuntu-cuda-12[\\d.]*-${cpu}\\.tar\\.gz$`),
    new RegExp(`^cudart-llama-b\\d+-bin-ubuntu-cuda-12[\\d.]*-${cpu}\\.tar\\.gz$`),
  ],
  vulkan: [new RegExp(`^llama-b\\d+-bin-ubuntu-vulkan-${cpu}\\.tar\\.gz$`)],
  cpu: [new RegExp(`^llama-b\\d+-bin-ubuntu-${cpu}\\.tar\\.gz$`)],
};
// the device a backend must list to count as working
const DEVICE: Record<Backend, string> = { 'cuda-13': 'CUDA', 'cuda-12': 'CUDA', vulkan: 'Vulkan', cpu: '' };

// biome-ignore lint/suspicious/noExplicitAny: GitHub's JSON, read field by field
async function getJson(url: string): Promise<any> {
  const r = await fetch(url, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'heyBMO' },
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
  return r.json();
}

// The build behind the latest stable release (v1.1.1 → b12977), with its archives
export async function latestBuild(): Promise<{ tag: string; version: string; assets: Asset[] }> {
  const stable = await getJson(`${releases()}/latest`);
  const note: Asset | undefined = stable.assets?.find((a: Asset) => a.name === 'nightly-tag.txt');
  const tag = note
    ? (await (await fetch(note.browser_download_url, { signal: AbortSignal.timeout(20000) })).text()).trim()
    : String(stable.tag_name);
  if (!/^b\d{1,7}$/.test(tag)) throw new Error(`unexpected llama.cpp build name "${tag.slice(0, 20)}"`);
  const rel = await getJson(`${releases()}/tags/${tag}`);
  return { tag, version: String(stable.tag_name), assets: Array.isArray(rel.assets) ? rel.assets : [] };
}

function run(cmd: string, args: string[], cwd?: string): Promise<string> {
  return new Promise((done, fail) =>
    execFile(cmd, args, { cwd, timeout: 60000, maxBuffer: 16 * 2 ** 20 }, (e, out, err) =>
      e ? fail(Object.assign(e, { stderr: String(err) })) : done(`${out}${err}`),
    ),
  );
}

// tar's own listing first: a path that is absolute or climbs out, or a link that points out, refuses the archive
export async function unpack(archive: string, into: string): Promise<void> {
  for (const line of (await run('tar', ['-tvzf', archive])).split('\n').filter(Boolean)) {
    const [name, target] = line.replace(/^\S+\s+\S+\s+\d+\s+\S+\s+\S+\s+/, '').split(/ -> | link to /);
    for (const p of [name, target].filter((x): x is string => x !== undefined))
      if (p.startsWith('/') || p.split('/').includes('..')) throw new Error(`unsafe path in the archive: ${p}`);
  }
  await mkdir(into, { recursive: true });
  await run('tar', ['-xzf', archive, '-C', into, '--strip-components=1', '--no-same-owner']);
}

// "CUDA0: NVIDIA GeForce RTX 5080 (15898 MiB, 8261 MiB free)"; a binary that cannot start says why
export async function listDevices(dir: string): Promise<string[]> {
  try {
    const out = await run(join(dir, 'llama-server'), ['--list-devices'], dir);
    return out
      .split('\n')
      .map((l) => /^\s+(\w+\d+: .+)$/.exec(l)?.[1])
      .filter((d): d is string => !!d);
  } catch (e) {
    const err = String((e as { stderr?: string }).stderr ?? e);
    if (/libssl\.so\.3|libcrypto\.so\.3/.test(err))
      throw new Error('llama.cpp needs OpenSSL 3 (on Fedora: sudo dnf install openssl3-libs)');
    if (/GLIBC_[\d.]+' not found/.test(err)) throw new Error('this system is too old for this build (glibc)');
    throw new Error(`llama-server does not start: ${err.trim().split('\n').pop()?.slice(0, 160)}`);
  }
}

export async function installed(dir: string): Promise<Engine | null> {
  try {
    const e: Engine = JSON.parse(await readFile(join(dir, 'engine.json'), 'utf8'));
    return e.dir === join(dir, 'engine', `${e.build}-${e.backend}`) ? { ...e, notice: e.notice ?? '' } : null;
  } catch {
    return null;
  }
}

// An NVIDIA card on Vulkan or the CPU: why (CUDA failed, or could not be tried) and what would bring CUDA back
export function cudaNotice(hw: Hardware, backend: Backend, failed: string[]): string {
  if (backend.startsWith('cuda') || !hw.gpus.some((g) => g.vendor === 'nvidia')) return '';
  const on = backend === 'vulkan' ? 'Vulkan' : 'the CPU';
  const cuda = failed.filter((f) => f.startsWith('cuda'));
  const glibc = Number(hw.glibc.split('.')[1]) || 0;
  if (!cuda.length && hw.nvidia && glibc < 38)
    return `This system is too old for llama.cpp's CUDA builds (glibc older than 2.38): BMO uses ${on}, slower to read his prompt.`;
  const why = cuda.length ? `CUDA did not start (${cuda.join('; ')})` : `CUDA cannot run with this NVIDIA driver`;
  return `${why}: BMO uses ${on}, slower to read his prompt. Update the NVIDIA driver (580 or newer) for the fastest replies.`;
}

// Installs the latest stable build (or updates to it); the build that ran before stays until the new one works
export async function install(
  dir: string,
  hw: Hardware,
  o: { progress?: Progress; signal?: AbortSignal } = {},
): Promise<Engine> {
  const rel = await latestBuild();
  const failed: string[] = [];
  for (const backend of pickBackends(hw)) {
    const assets = ARCHIVES[backend].map((re) => rel.assets.find((a) => re.test(a.name)));
    if (assets.some((a) => !a)) {
      failed.push(`${backend}: not in ${rel.tag}`);
      continue;
    }
    const target = join(dir, 'engine', `${rel.tag}-${backend}`);
    try {
      await rm(target, { recursive: true, force: true });
      // one progress for the backend's archives together (CUDA's build, then its runtime)
      const total = (assets as Asset[]).reduce((n, a) => n + (a.size ?? 0), 0);
      let before = 0;
      for (const a of assets as Asset[]) {
        const sum = /^sha256:([0-9a-f]{64})$/.exec(a.digest ?? '')?.[1];
        if (!sum) throw new Error(`${a.name} comes with no published checksum`);
        // each download in a folder of its own, gone once unpacked
        const file = join(dir, 'downloads', 'engine', a.name, a.name);
        const progress = (done: number, size: number) => o.progress?.(before + done, total || size);
        await download(a.browser_download_url, file, { sha256: sum, progress, signal: o.signal });
        before += a.size ?? 0;
        await unpack(file, target);
        await rm(join(dir, 'downloads', 'engine', a.name), { recursive: true, force: true });
      }
      const devices = await listDevices(target);
      if (DEVICE[backend] && !devices.some((d) => d.startsWith(DEVICE[backend])))
        throw new Error(`it sees no ${DEVICE[backend]} device`);
      const notice = cudaNotice(hw, backend, failed);
      const engine: Engine = {
        build: rel.tag,
        version: rel.version,
        backend,
        dir: target,
        devices,
        at: Date.now(),
        notice,
      };
      await writeFile(join(dir, 'engine.json.tmp'), JSON.stringify(engine, null, 2));
      await rename(join(dir, 'engine.json.tmp'), join(dir, 'engine.json'));
      for (const old of await readdir(join(dir, 'engine')))
        if (old !== `${rel.tag}-${backend}`) await rm(join(dir, 'engine', old), { recursive: true, force: true });
      return engine;
    } catch (e) {
      // stopped: the parts stay, to resume
      if (o.signal?.aborted) throw e;
      failed.push(`${backend}: ${(e as Error).message}`);
      await rm(target, { recursive: true, force: true });
      for (const a of assets as Asset[])
        await rm(join(dir, 'downloads', 'engine', a.name), { recursive: true, force: true });
    }
  }
  throw new Error(`llama.cpp could not be installed (${failed.join('; ')})`);
}

export async function uninstall(dir: string): Promise<void> {
  await rm(join(dir, 'engine.json'), { force: true });
  await rm(join(dir, 'engine'), { recursive: true, force: true });
  await rm(join(dir, 'downloads', 'engine'), { recursive: true, force: true });
}

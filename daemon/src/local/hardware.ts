// What this PC offers a local model, read without installing anything: its graphics cards (maker, memory, shared
// or not) from sysfs and nvidia-smi, RAM and cores, glibc and the Vulkan loader. pickBackends() turns it into the
// llama.cpp builds to try, best first, always ending on the CPU.
import { execFile } from 'node:child_process';
import { access, readdir, readFile } from 'node:fs/promises';
import { availableParallelism, totalmem } from 'node:os';
import { join } from 'node:path';
import type { VoiceDevice } from '../../../shared/protocol.ts';

export type Gpu = { vendor: 'nvidia' | 'amd' | 'intel' | 'other'; name: string; vramMiB: number; shared: boolean };
export type Hardware = {
  gpus: Gpu[];
  ramMiB: number;
  // the RAM's bandwidth in GB/s from its modules (0: unknown), what a shared GPU or the processor reads weights at
  ramGBs: number;
  cores: number;
  // "2.44", '' without glibc
  glibc: string;
  vulkan: boolean;
  // the driver's major version and the GPU's compute capability (CUDA 13 needs 7.5)
  nvidia: { driver: number; cap: number } | null;
};
export type Backend = 'cuda-13' | 'cuda-12' | 'vulkan' | 'cpu';

const VENDORS: Record<string, Gpu['vendor']> = { '0x10de': 'nvidia', '0x1002': 'amd', '0x8086': 'intel' };
const LIB_DIRS = [
  '/usr/lib64',
  '/usr/lib',
  '/usr/lib/x86_64-linux-gnu',
  '/usr/lib/aarch64-linux-gnu',
  '/lib64',
  '/lib',
];

// nvidia-smi's CSV: "NVIDIA GeForce RTX 5080, 16303, 620.85.02, 12.0"
export function parseNvidia(csv: string): { gpus: Gpu[]; nvidia: Hardware['nvidia'] } {
  const rows = csv
    .trim()
    .split('\n')
    .map((l) => l.split(',').map((s) => s.trim()))
    .filter((r) => r.length >= 3 && r[0]);
  if (!rows.length) return { gpus: [], nvidia: null };
  return {
    gpus: rows.map((r) => ({ vendor: 'nvidia', name: r[0], vramMiB: Number(r[1]) || 0, shared: false })),
    nvidia: { driver: Number.parseInt(rows[0][2], 10) || 0, cap: Number(rows[0][3]) || 0 },
  };
}

// The builds to try, best first. CUDA's builds need glibc 2.38 (Ubuntu 24.04), the others 2.34; CUDA 13 runs on
// driver 580 and later and Turing or newer, 12 on 525 and later. AMD and Intel go through Vulkan: as fast as ROCm or
// SYCL in llama.cpp's own boards, and nothing more to install.
export function pickBackends(hw: Hardware): Backend[] {
  const minor = Number(hw.glibc.split('.')[1]) || 0;
  const out: Backend[] = [];
  if (hw.nvidia && minor >= 38) {
    if (hw.nvidia.driver >= 580 && hw.nvidia.cap >= 7.5) out.push('cuda-13');
    if (hw.nvidia.driver >= 525) out.push('cuda-12');
  }
  if (hw.vulkan && hw.gpus.length && minor >= 34) out.push('vulkan');
  out.push('cpu');
  return out;
}

// The GPU the expressive voice is installed for, '' for none: NVIDIA's by CUDA, an AMD card by ROCm, Intel's (an
// Arc card or the processor's own) by XPU. Not an AMD APU: ROCm's PyTorch supports few of them
export function voiceDevice(hw: Hardware): VoiceDevice | '' {
  if (hw.nvidia) return 'cuda';
  if (hw.gpus.some((g) => g.vendor === 'amd' && !g.shared)) return 'rocm';
  return hw.gpus.some((g) => g.vendor === 'intel') ? 'xpu' : '';
}

// The RAM's peak bandwidth from the modules the firmware lists (udev reads them without root, systemd's 70-memory
// rules): each one's data width times its configured speed. "DDR5-6000, 2 x 64 bits" is 96 GB/s; 0 when unknown.
export function ramBandwidth(props: string): number {
  const dev = new Map<string, Record<string, string>>();
  for (const m of props.matchAll(/^MEMORY_DEVICE_(\d+)_(\w+)=(.*)$/gm)) {
    const d = dev.get(m[1]) ?? {};
    d[m[2]] = m[3];
    dev.set(m[1], d);
  }
  let gbs = 0;
  for (const d of dev.values()) {
    const width = Number(d.DATA_WIDTH) || 0;
    const mts = Number(d.CONFIGURED_SPEED_MTS) || Number(d.SPEED_MTS) || 0;
    if (d.PRESENT !== '0' && width <= 1024 && mts <= 20000) gbs += (width / 8) * mts;
  }
  return Math.round(gbs / 1000);
}

// a command's output; '' when it fails or outlasts the timeout
export function run(cmd: string, args: string[], timeout = 5000): Promise<string> {
  return new Promise((done) => execFile(cmd, args, { timeout }, (e, out) => done(e ? '' : String(out))));
}

// a small file's text, trimmed; '' when it cannot be read
export const read = (f: string) =>
  readFile(f, 'utf8').then(
    (s) => s.trim(),
    () => '',
  );

export async function detect(sys = '/sys/class/drm'): Promise<Hardware> {
  const ramMiB = Math.round(totalmem() / 2 ** 20);
  const nv = parseNvidia(
    await run('nvidia-smi', [
      '--query-gpu=name,memory.total,driver_version,compute_cap',
      '--format=csv,noheader,nounits',
    ]),
  );
  const gpus = [...nv.gpus];
  for (const card of (await readdir(sys).catch(() => [])).filter((c) => /^card\d+$/.test(c))) {
    const vendor = VENDORS[await read(join(sys, card, 'device/vendor'))] ?? 'other';
    // NVIDIA's own driver answered for it above (nouveau leaves it to Vulkan, NVK)
    if (vendor === 'nvidia' && nv.gpus.length) continue;
    const vram = Math.round(Number(await read(join(sys, card, 'device/mem_info_vram_total'))) / 2 ** 20) || 0;
    // an APU or an Intel iGPU has a small carve-out or none: it uses the RAM
    const shared = vram < 2048;
    gpus.push({
      vendor,
      name: vendor === 'amd' ? 'AMD GPU' : vendor === 'intel' ? 'Intel GPU' : 'GPU',
      vramMiB: shared ? Math.round(ramMiB / 2) : vram,
      shared,
    });
  }
  const vulkan = (
    await Promise.all(
      LIB_DIRS.map((d) =>
        access(join(d, 'libvulkan.so.1')).then(
          () => true,
          () => false,
        ),
      ),
    )
  ).some(Boolean);
  const ramGBs = ramBandwidth(await run('udevadm', ['info', '-q', 'property', '-p', '/sys/devices/virtual/dmi/id']));
  const header = (process.report?.getReport() as { header?: { glibcVersionRuntime?: string } } | undefined)?.header;
  return {
    gpus,
    ramMiB,
    ramGBs,
    cores: availableParallelism(),
    glibc: header?.glibcVersionRuntime ?? '',
    vulkan,
    nvidia: nv.nvidia,
  };
}

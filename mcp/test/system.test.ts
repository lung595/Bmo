// system_info on a fake system: /proc, /sys and /etc in a temp folder (BMO_SYS_ROOT) and fake df, nvidia-smi,
// nmcli, dnf and flatpak first on the PATH. Then the parsers on their own.

import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { dfLines, dnfUpdates, nvidiaLines, osRelease, systemInfo, uptimeText } from '../src/system/info.ts';
import { changeLines, diff, dnfPlanned, flatpakFailed, versions } from '../src/system/updates.ts';

async function put(root: string, files: Record<string, string>) {
  for (const [f, t] of Object.entries(files)) {
    await mkdir(dirname(join(root, f)), { recursive: true });
    await writeFile(join(root, f), t);
  }
}

test('system_info reads a fake PC', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bmo-sys-'));
  const bin = join(root, 'bin');
  await put(root, {
    'etc/os-release': 'NAME="Fedora Linux"\nVERSION="45 (Forty Five)"\nPRETTY_NAME="Fedora Linux 45 (Forty Five)"\n',
    'proc/sys/kernel/osrelease': '6.20.1-300.fc45.x86_64\n',
    'proc/sys/kernel/hostname': 'bmo-pc\n',
    'proc/uptime': '93784.5 100.0\n',
    'proc/loadavg': '0.50 0.40 0.30 1/900 1234\n',
    'proc/meminfo':
      'MemTotal:       16384000 kB\nMemAvailable:    8192000 kB\nSwapTotal:       8192000 kB\nSwapFree:        8192000 kB\n',
    'proc/stat': 'cpu  100 0 100 800 0 0 0 0 0 0\n',
    'proc/42/stat': '42 (my app) S 1 42 42 0 -1 4194560 100 0 0 0 50 10 0 0 20 0 1 0 100 1000000 262144 0 0\n',
    'proc/net/route':
      'Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\nwlan0\t00000000\t0101A8C0\t0003\t0\t0\t600\t00000000\n',
    'sys/class/hwmon/hwmon0/name': 'k10temp\n',
    'sys/class/hwmon/hwmon0/temp1_input': '52250\n',
    'sys/class/hwmon/hwmon0/temp1_label': 'Tctl\n',
    'sys/class/hwmon/hwmon1/name': 'nvme\n',
    'sys/class/hwmon/hwmon1/temp1_input': '41000\n',
    'sys/class/hwmon/hwmon2/name': 'bogus\n',
    'sys/class/hwmon/hwmon2/temp1_input': '-273000\n',
    'sys/class/power_supply/BAT0/type': 'Battery\n',
    'sys/class/power_supply/BAT0/capacity': '81\n',
    'sys/class/power_supply/BAT0/status': 'Charging\n',
    'sys/class/power_supply/BAT0/energy_now': '40000000\n',
    'sys/class/power_supply/BAT0/energy_full': '50000000\n',
    'sys/class/power_supply/BAT0/power_now': '20000000\n',
    'sys/class/power_supply/AC/type': 'Mains\n',
    'sys/class/power_supply/AC/online': '1\n',
    'sys/class/power_supply/hidpp_battery_0/type': 'Battery\n',
    'sys/class/power_supply/hidpp_battery_0/scope': 'Device\n',
    'sys/class/power_supply/hidpp_battery_0/model_name': 'Mouse\n',
    'sys/class/power_supply/hidpp_battery_0/capacity': '30\n',
    'sys/class/power_supply/hidpp_battery_0/status': 'Discharging\n',
    'sys/class/drm/card0/device/gpu_busy_percent': '12\n',
    'sys/class/drm/card0/device/mem_info_vram_used': String(2 * 2 ** 30),
    'sys/class/drm/card0/device/mem_info_vram_total': String(8 * 2 ** 30),
    'bin/df':
      '#!/bin/sh\necho "Filesystem Type 1-blocks Used Available Capacity Mounted on"\necho "/dev/nvme0n1p3 btrfs 1000000000000 400000000000 600000000000 40% /"\necho "/dev/nvme0n1p3 btrfs 1000000000000 400000000000 600000000000 40% /home"\necho "/dev/nvme0n1p2 ext4 2000000000 800000000 1200000000 40% /boot"\n',
    'bin/nvidia-smi': '#!/bin/sh\necho "NVIDIA GeForce RTX 5080, 68.8, 88, 11923, 16303"\n',
    'bin/nmcli': '#!/bin/sh\necho "Home:802-11-wireless:wlan0"\necho "lo:loopback:lo"\n',
    'bin/dnf':
      '#!/bin/sh\necho "$@" >> "$(dirname "$0")/dnf.log"\necho\necho "kernel.x86_64  6.21.0-200.fc45  updates"\necho "mesa-dri-drivers.x86_64  25.1-1.fc45  updates"\nexit 100\n',
    'bin/flatpak': '#!/bin/sh\necho org.gnome.Platform\n',
  });
  for (const b of ['df', 'nvidia-smi', 'nmcli', 'dnf', 'flatpak']) await chmod(join(bin, b), 0o755);
  const saved = { ...process.env };
  process.env.BMO_SYS_ROOT = root;
  process.env.PATH = bin + ':' + process.env.PATH;
  process.env.XDG_CACHE_HOME = join(root, 'cache');
  try {
    const out = await systemInfo(['os', 'load', 'memory', 'temps', 'disks', 'battery', 'gpu', 'network', 'processes']);
    const line = (p: string) => out.split('\n').find((l) => l.startsWith(p + ': ')) ?? '';
    assert.equal(line('os'), 'os: Fedora Linux 45 (Forty Five) · kernel 6.20.1-300.fc45.x86_64 · host bmo-pc');
    assert.match(line('load'), /^load: up 1 d 2 h · load 0\.50 0\.40 0\.30 \(\d+ CPUs\)$/);
    assert.equal(line('memory'), 'memory: RAM 7.8/15.6 GiB used (50%) · swap 0.0/7.8 GiB');
    assert.equal(line('temps'), 'temps: CPU 52°C (k10temp Tctl) · NVMe 41°C (nvme)');
    assert.equal(line('disks'), 'disks: / /home 372.5/931.3 GiB (40%) btrfs · /boot 0.7/1.9 GiB (40%) ext4');
    assert.equal(line('battery'), 'battery: PC 81% charging, full in 30 min · device Mouse 30% discharging · on AC');
    assert.equal(
      line('gpu'),
      'gpu: NVIDIA GeForce RTX 5080 · 69°C · 88% busy · VRAM 11.6/15.9 GiB · card0 · 12% busy · VRAM 2.0/8.0 GiB',
    );
    assert.match(line('network'), /Wi-Fi "Home" on wlan0/);
    assert.doesNotMatch(line('network'), /loopback/);
    assert.match(line('processes'), /RAM: my app 1\.0 GiB/);
    // updates: counted once, then from the cache
    assert.equal(
      await systemInfo(['updates']),
      'updates: dnf 2 (kernel, mesa-dri-drivers) · flatpak 1 (org.gnome.Platform) (checked now)',
    );
    assert.match(await systemInfo(['updates']), /\(checked 0 min ago\)$/);
    assert.equal((await readFile(join(bin, 'dnf.log'), 'utf8')).trim(), 'check-update -q --assumeno');
  } finally {
    process.env = saved;
  }
});

test('system_info parsers', () => {
  assert.equal(osRelease('NAME=Fedora\nVERSION="45"'), 'Fedora 45');
  assert.equal(uptimeText(59), '0 min');
  assert.equal(uptimeText(3 * 3600 + 120), '3 h 2 min');
  assert.equal(dfLines('header only'), '');
  assert.deepEqual(
    dnfUpdates('Last metadata check\n\nfoo.noarch 1.0-1 updates\nObsoleting packages\nbar.x86_64 2 fedora\nnot a line'),
    ['foo', 'bar'],
  );
  assert.equal(nvidiaLines('GPU, 40, 5, 1024, 2048'), 'GPU · 40°C · 5% busy · VRAM 1.0/2.0 GiB');
});

test('an update: what changed, read before and after; what failed, from the error lines', () => {
  const before = versions('kernel\t6.1-1\nkernel\t6.2-1\nbash\t5.3-1\nold\t1-1\nwarning: junk');
  const after = versions('kernel\t6.3-1\nkernel\t6.2-1\nbash\t5.3-1\nnew\t2-1');
  assert.equal(before.get('kernel'), '6.1-1, 6.2-1');
  assert.deepEqual(diff(before, after), [
    { name: 'kernel', from: '6.1-1, 6.2-1', to: '6.2-1, 6.3-1', result: 'updated' },
    { name: 'new', from: '', to: '2-1', result: 'installed' },
    { name: 'old', from: '1-1', to: '', result: 'removed' },
  ]);
  // a runtime has no version: its commit
  const apps = versions('org.mozilla.firefox\tstable\t146.0\tabc1234def\norg.gnome.Platform\t49\t\t9876543210', true);
  assert.deepEqual(
    [...apps],
    [
      ['org.mozilla.firefox', '146.0'],
      ['org.gnome.Platform 49', '9876543'],
    ],
  );
  const table = [
    'Package      Arch   Version      Repository  Size',
    'Upgrading:',
    ' kernel      x86_64 6.3-1.fc45   updates     62.0 MiB',
    '   replacing kernel x86_64 6.2-1.fc45 updates 61.9 MiB',
    'Installing dependencies:',
    ' libfoo      x86_64 2-1.fc45     updates      1.0 MiB',
    '',
    'Transaction Summary:',
    ' Upgrading:  1 package',
    'Transaction failed: Rpm transaction failed.',
  ].join('\n');
  assert.deepEqual(dnfPlanned(table, before), [
    { name: 'kernel', from: '6.1-1, 6.2-1', to: '6.3-1.fc45', result: 'failed' },
    { name: 'libfoo', from: '', to: '2-1.fc45', result: 'failed' },
  ]);
  assert.deepEqual(
    flatpakFailed(
      'Updating app/org.mozilla.firefox/x86_64/stable\nError: Failed to update app/org.mozilla.firefox/x86_64/stable: no space',
      apps,
    ),
    [{ name: 'org.mozilla.firefox', from: '146.0', to: '', result: 'failed' }],
  );
  assert.equal(changeLines([]), 'changes: none');
  assert.equal(changeLines([{ name: 'a', from: '1', to: '2', result: 'updated' }]), 'changes:\na\t1\t2\tupdated');
});

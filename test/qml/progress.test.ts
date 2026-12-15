import assert from 'node:assert/strict';
import { test } from 'node:test';
import { progressLine, progressOf } from '../../qml/chat/progress.mjs';

test("curl's meter, even wrapped by the output view: the last row", () => {
  const out = `  % Total    % Received % Xferd  Average Speed   Time    Time     Time  Current
                                 Dload  Upload   Total   Spent    Left  Speed
 21  1.68G  21 378.5M    0     0  9.00M      0
03:11   00:42   02:29  9.36M
 23  1.68G  23  397.5M    0     0  9.02M      0  0:03:11  0:00:44  0:02:27  9.27M`;
  const p = progressOf(out);
  assert.equal(p?.pct, 23);
  assert.equal(progressLine(p!), '23 % · 397.5M of 1.68G · 9.27M/s · 2:27 left');
});

test('wget, dnf, pip, flatpak and a plain percent', () => {
  assert.equal(progressOf('proxmox.iso   45%[=====>      ] 123.4M  9.12MB/s    eta 2m 27s')?.pct, 45);
  assert.equal(progressOf('proxmox.iso   45%[=====>      ] 123.4M  9.12MB/s    eta 2m 27s')?.eta, '2m 27s');
  const dnf = progressOf(
    '[ 3/120] firefox-146.0-1.fc45.x86_64     100% |  12.0 MiB/s |  70.1 MiB |  00m06s\n[ 4/120] kernel',
  );
  assert.equal(dnf?.step, '4/120');
  assert.ok(Math.abs((dnf?.pct ?? 0) - (100 * 4) / 120) < 0.01, 'a step alone gives its share');
  const pip = progressOf('   ━━━━━━━━━━━━━━━━━━━━ 45.2/100.0 MB 9.1 MB/s eta 0:00:07');
  assert.ok(Math.abs((pip?.pct ?? 0) - 45.2) < 0.01);
  assert.equal(pip?.done, '45.2 MB');
  assert.equal(progressOf('Updating 3/7… ████▌ 64%  2.1 MB/s  00:12')?.pct, 64);
  assert.equal(progressOf('Done.\nAll good'), null);
  assert.equal(progressOf(''), null);
});

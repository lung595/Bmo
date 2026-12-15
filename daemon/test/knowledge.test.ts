// What BMO knows without asking: the PC profile made from read-only commands (fakes here), its files written only
// when they change, and both parts cut to their size in the prompt.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildProfile, type Run, readKnowledge, refreshProfile } from '../src/knowledge.ts';
import { systemPrompt } from '../src/prompt.ts';

const OUT: Record<string, string> = {
  lspci:
    '01:00.0 VGA compatible controller: NVIDIA Corporation GB203 [GeForce RTX 5080] (rev a1)\n00:14.0 USB controller: x',
  'niri msg version': 'Compositor version: 26.04\nCLI version: 26.04',
  'niri msg --json outputs': JSON.stringify({
    'DP-2': {
      name: 'DP-2',
      make: 'LG',
      model: 'ULTRAGEAR',
      serial: 'SECRET123',
      current_mode: 1,
      modes: [
        { width: 1, height: 1, refresh_rate: 1 },
        { width: 3840, height: 2160, refresh_rate: 240084 },
      ],
    },
  }),
  'pactl -f json list sinks': JSON.stringify([{ name: 'alsa_output.usb-x', description: 'Scarlett 2i2' }]),
  'bluetoothctl devices Paired':
    'Device 58:18:62:3D:72:95 WH-1000XM6\nDevice 44:16:22:E0:4C:33 Xbox Wireless Controller',
  'nmcli -t -f NAME,TYPE connection show': 'Maison:802-11-wireless\nlo:loopback\nWired connection 1:802-3-ethernet',
  'lpstat -e': 'HP_LaserJet',
  'flatpak list --app --columns=application': 'com.spotify.Client\norg.gimp.GIMP',
  'dms ipc show':
    'target theme\n  function toggle(): string\n  function dark(): string\ntarget brightness\n  function set(percentage: string, device: string): string\ntarget wallpaper\n  function next(): string',
};
const fake: Run = async (cmd, args) => OUT[[cmd, ...args].join(' ')] ?? '';

test('the profile: the facts BMO needs without a tool, short, home as ~, no serial number', async () => {
  const { short, detail } = await buildProfile(fake);
  for (const s of [
    'GPU NVIDIA Corporation GB203 [GeForce RTX 5080]',
    'niri 26.04',
    'DP-2 LG ULTRAGEAR 3840x2160 240 Hz',
    'alsa_output.usb-x (Scarlett 2i2)',
    'WH-1000XM6 (58:18:62:3D:72:95)',
    'Maison (wifi); Wired connection 1 (ethernet)',
    'Printers: HP_LaserJet',
    'flatpak (2 apps)',
  ])
    assert.ok(short.includes(s), s);
  assert.doesNotMatch(short + detail, /SECRET123|loopback|\/home\//);
  assert.ok(short.length < 2400);
  // DMS's targets are the guides' business now (guides.test.ts), not the profile's
  assert.doesNotMatch(short + detail, /dms ipc|brightness/);
  assert.match(detail, /## Screens\n- DP-2 LG ULTRAGEAR/);
});

test('the files are written when what they say changes, and read back cut to size', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-know-'));
  // a temp file left over from a crash, readable by all: the profile is private all the same
  await writeFile(join(dir, 'pc.md.tmp'), 'old', { mode: 0o644 });
  const short = await refreshProfile(fake, dir);
  for (const f of ['pc.md', 'pc-detail.md']) assert.equal((await stat(join(dir, f))).mode & 0o777, 0o600, f);
  const first = (await stat(join(dir, 'pc.md'))).mtimeMs;
  await new Promise((r) => setTimeout(r, 20));
  await refreshProfile(fake, dir);
  assert.equal((await stat(join(dir, 'pc.md'))).mtimeMs, first);
  assert.equal(await readFile(join(dir, 'pc.md'), 'utf8'), short);
  await writeFile(join(dir, 'prefs.md'), `${'- old\n'.repeat(500)}- likes the volume at 30`);
  const k = readKnowledge(dir);
  assert.equal(k.profile, short);
  assert.ok(k.prefs.length <= 1600 && k.prefs.endsWith('- likes the volume at 30'));
  assert.deepEqual(readKnowledge(join(dir, 'none')), { profile: '', prefs: '', guides: '' });
});

test('the prompt ends with the profile and the memories, and says nothing of them when there are none', () => {
  const p = systemPrompt('fr', { profile: '- System: Fedora Linux 45', prefs: '- Calls the user Nico' });
  assert.match(
    p,
    /\n\nThis PC \(read from the system when BMO woke up\):\n- System: Fedora Linux 45\n\nWhat the user asked you to remember[^\n]*\n- Calls the user Nico$/,
  );
  assert.doesNotMatch(systemPrompt('fr'), /This PC \(|asked you to remember/);
  assert.match(systemPrompt('fr'), /Where to look first: the PC's state, system_info/);
});

test('voice off: the prompt asks for no <say> block, and keeps the rest', () => {
  const on = systemPrompt('fr');
  const off = systemPrompt('fr', { voice: false });
  assert.match(on, /<say/);
  assert.doesNotMatch(off, /<say|How you speak aloud/);
  assert.match(off, /Put every command, path or file name between backticks[\s\S]*\n\nThe time:/);
  assert.ok(on.length - off.length > 1000);
});

test("a local model's prompt is shorter: the same profile and where to look first, its skills by name", () => {
  const skills = [{ name: 'niri', description: 'Workspaces, windows and screens: niri msg actions', body: '' }];
  const o = { profile: '- System: Fedora Linux 45', prefs: '- Calls the user Nico', skills };
  const full = systemPrompt('fr', o);
  const short = systemPrompt('fr', { ...o, short: true });
  assert.ok(short.length < full.length - 800, `${short.length} vs ${full.length}`);
  for (const p of [/Where to look first: the PC's state/, /needs no tool/, /Fedora Linux 45/, /Nico/, /<say>/])
    assert.match(short, p);
  assert.match(short, /Your skills, by name \(call load_skill[^\n]*: niri\.$/m);
  assert.doesNotMatch(short, /skateboard|Workspaces, windows/);
  assert.match(full, /skateboard/);
});

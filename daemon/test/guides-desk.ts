// A fake DMS install and plugins folder for the guides' tests: Sands as it is written (README lines and QML
// comments), a plugin with comments only, one with nothing, one whose README is prose, a huge README, a leaky one,
// a plugin that is off, and DMS's own night target.
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SANDS_QML = `import QtQuick
import Quickshell.Io

Item {
    IpcHandler {
        target: "smartTimer"

        // dms ipc call smartTimer start "12 min pâtes"
        function start(text: string): string {
            if (!text)
                return "Not started";
            return "Started";
        }

        // Stops whatever is ringing, otherwise cancels the nearest timer.
        function stop(): string {
            if (!engine.primary)
                return "No timer";
            return "Timer cancelled";
        }

        // dms ipc call smartTimer add 5  → +5 min on the nearest timer
        function add(minutes: int): string {
            if (!engine.primary)
                return "No timer";
            return "OK";
        }

        function status(): string {
            return JSON.stringify({ "timers": [] });
        }
    }
}
`;
const SANDS_README =
  `# Sands

An hourglass in the bar.

## Command line

` +
  '```sh' +
  `
dms ipc call smartTimer start "12 min pasta"   # same syntax as the launcher
dms ipc call smartTimer stop                   # stops the ringing alarm, else cancels the nearest timer
dms ipc call smartTimer status                 # JSON: every timer, its phase and what is left
` +
  '```' +
  `
`;
const handler = (target: string, body: string) => `import Quickshell.Io

IpcHandler {
    target: "${target}"
${body}
}
`;

export const SHOW = `target smartTimer
  function start(text: string): string
  function stop(): string
  function add(minutes: int): string
  function status(): string
target quietPlugin
  function toggle(): string
  function setLevel(level: int): string
target barePlugin
  function poke(): string
  function openPanel(): string
target unclear
  function go(): string
  function reset(): string
target night
  function toggle(): string
  function status(): string
  function forMinutes(minutes: int): string
target heybmo
  function toggle(): string
target hugePlugin
  function zap(): string
target leaky
  function login(token: string): string
`;

export async function makeDesk() {
  const root = await mkdtemp(join(tmpdir(), 'bmo-guides-'));
  const plugins = join(root, 'plugins');
  const shell = join(root, 'dms');
  const put = async (path: string, text: string) => {
    await mkdir(join(path, '..'), { recursive: true });
    await writeFile(path, text);
  };
  const plugin = (dir: string, json: object, files: Record<string, string>) =>
    Promise.all([
      put(join(plugins, dir, 'plugin.json'), JSON.stringify(json)),
      ...Object.entries(files).map(([f, t]) => put(join(plugins, dir, f), t)),
    ]);
  await plugin(
    'smartTimer',
    {
      id: 'smartTimer',
      name: 'Sands',
      version: '3.2.0',
      description: 'An hourglass timer for the bar. It counts down.',
    },
    { 'README.md': SANDS_README, 'components/daemon/TimerIpc.qml': SANDS_QML },
  );
  await plugin(
    'quiet',
    { id: 'quietPlugin', name: 'Quiet', version: '1.0' },
    {
      'Main.qml': handler(
        'quietPlugin',
        `
    // Shows or hides the quiet panel
    function toggle(): string { return "OK"; }

    // The level, 0 to 10
    function setLevel(level: int): string { if (level > 10) return "Invalid level"; return "OK"; }`,
      ),
    },
  );
  await plugin(
    'bare',
    { id: 'barePlugin', version: '0.1' },
    {
      'Main.qml': handler(
        'barePlugin',
        '    function poke(): string { return "OK"; }\n    function openPanel(): string { return "OK"; }',
      ),
    },
  );
  await plugin(
    'unclear',
    { id: 'unclear', name: 'Unclear', version: '2.0' },
    {
      'README.md': '# Unclear\n\nBind go to a key: it starts the thing. reset puts everything back as it was.\n',
      'Main.qml': handler(
        'unclear',
        '    function go(): string { return "OK"; }\n    function reset(): string { return "OK"; }',
      ),
    },
  );
  await plugin(
    'huge',
    { id: 'hugePlugin', version: '1.0' },
    {
      'README.md': `# Huge\n\n${Array.from({ length: 4000 }, (_, i) => `dms ipc call hugePlugin zap   # zap number ${i}, ${'very '.repeat(60)}long`).join('\n')}\n`,
      'Main.qml': handler('hugePlugin', '    function zap(): string { return "OK"; }'),
    },
  );
  await plugin(
    'leaky',
    { id: 'leaky', version: '1.0' },
    {
      'README.md':
        'dms ipc call leaky login "token ghp_abcdefghijklmnopqrstuvwxyz0123456789"   # logs in with the key in /home/alice/.config/leaky/key\n',
      'Main.qml': handler('leaky', '    function login(token: string): string { return "OK"; }'),
    },
  );
  // installed but off: DMS does not show its target
  await plugin(
    'sleepy',
    { id: 'sleepy', name: 'Sleepy', version: '1.0' },
    { 'Main.qml': handler('sleepy', '    // Wakes it\n    function wake(): string { return "OK"; }') },
  );
  // not a plugin: no plugin.json; and heyBMO itself is never a guide
  await put(join(plugins, 'junk', 'Main.qml'), handler('junk', '    function x(): string { return "OK"; }'));
  await plugin(
    'heyBMO',
    { id: 'heyBMO', version: '0.1' },
    { 'Main.qml': handler('heybmo', '    function toggle(): string { return "OK"; }') },
  );
  await put(join(shell, 'shell.qml'), 'import QtQuick\nItem {}\n');
  await put(
    join(shell, 'Services', 'NightModeService.qml'),
    handler(
      'night',
      `
    // Night mode on or off
    function toggle(): string { return "OK"; }
    function status(): string { if (!on) return "\\n"; return "Night mode " + mode + " at " + temp + "K"; }
    function forMinutes(minutes: int): string { return "DND_SET_FOR_" + minutes + "_SUCCESS"; }`,
    ),
  );
  return { root, plugins, shell };
}

// A fake run: dms and the commands' --help as a test wants them
export const fakeRun =
  (o: { show?: string; version?: string; niri?: string } = {}) =>
  async (cmd: string, args: string[]): Promise<string> => {
    const line = [cmd, ...args].join(' ');
    if (line === 'dms ipc show') return o.show ?? SHOW;
    if (line === 'dms version') return o.version ?? 'dms v2.1.2';
    if (line.startsWith('sh -c niri msg --help'))
      return (
        o.niri ??
        'Usage: niri msg [OPTIONS] <COMMAND>\n\nCommands:\n  windows  List open windows\n  action   Do an action\n\nOptions:\n  -j, --json  Format output as JSON\n'
      );
    if (line.startsWith('sh -c niri msg action --help')) return 'Commands:\n  focus-workspace  Focus a workspace\n';
    return 'sh: 1: x: not found\ncommand not found';
  };

// BMO's processes under his own names, so a process list (DMS's) shows "BMO Voice" and its icon rather than python3.12:
// the daemon and the MCP server set process.title, the Python workers prctl(PR_SET_NAME), and the native programs
// (claude, whisper-cli, llama-server) run through a symlink named after their role. A hidden desktop entry per name
// (NoDisplay: no launcher lists it) gives each its label and its icon (assets/icons); deleting heyBMO's folder removes
// them (qml/install/sweep.mjs).
import {
  accessSync,
  constants,
  existsSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { delimiter, join } from 'node:path';
import { BIN_DIR, DATA_HOME } from './config.ts';

// A process's name (the kernel keeps 15 characters) and what the list shows; its icon is the theme's hey<name>
export const NAMES = {
  bmo: 'BMO',
  'bmo-pc': 'BMO PC',
  'bmo-voice': 'BMO Voice',
  'bmo-voice-lite': 'BMO Voice Lite',
  'bmo-brain': 'BMO Brain',
  'bmo-ears': 'BMO Ears',
  'bmo-local-ai': 'BMO Local AI',
} as const;
export type ProcessName = keyof typeof NAMES;

const ICONS = join(import.meta.dirname, '../../assets/icons');
const where = (data: string) => ({
  apps: join(data, 'applications'),
  icons: join(data, 'icons/hicolor/scalable/apps'),
});

export const desktopEntry = (name: ProcessName): string =>
  `[Desktop Entry]\nType=Application\nName=${NAMES[name]}\nIcon=hey${name}\nExec=true\nNoDisplay=true\n`;

// written only when missing or different
function keep(file: string, text: string): void {
  if (existsSync(file) && readFileSync(file, 'utf8') === text) return;
  writeFileSync(file, text);
}

// The icons first, then the entries: DMS indexes the icons again when the entries change
export function showNames(data = DATA_HOME): void {
  const to = where(data);
  mkdirSync(to.icons, { recursive: true });
  mkdirSync(to.apps, { recursive: true });
  for (const name of Object.keys(NAMES))
    keep(join(to.icons, `hey${name}.svg`), readFileSync(join(ICONS, `hey${name}.svg`), 'utf8'));
  for (const name of Object.keys(NAMES) as ProcessName[]) keep(join(to.apps, `${name}.desktop`), desktopEntry(name));
}

// The path that runs `target` as `name` (a symlink; /proc/PID/exe stays the target); the target itself when it is
// missing, so the error names it
export function named(name: ProcessName, target: string, bin = BIN_DIR): string {
  if (!existsSync(target)) return target;
  const link = join(bin, name);
  try {
    if (readlinkSync(link) === target) return link;
  } catch {}
  mkdirSync(bin, { recursive: true });
  rmSync(link, { force: true });
  symlinkSync(target, link);
  return link;
}

// Where spawn would find `cmd` on PATH, null when nowhere
export function onPath(cmd: string, path = process.env.PATH ?? ''): string | null {
  for (const dir of path.split(delimiter)) {
    if (!dir) continue;
    const f = join(dir, cmd);
    try {
      accessSync(f, constants.X_OK);
      if (statSync(f).isFile()) return f;
    } catch {}
  }
  return null;
}

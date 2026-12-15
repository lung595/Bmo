// Apps: what is installed and can be launched, and files and folders opened in their default app (the windows are
// in windows.ts).
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { confirm, tell } from '../island.ts';
import { ok, type Run, refusal, text } from '../run.ts';
import { sensitivePath } from '../safety/sensitive.ts';

// Desktop entries, for open_app: only ids found here can be launched.
async function desktopEntries(): Promise<{ id: string; name: string }[]> {
  const home = homedir();
  const dirs = [
    join(home, '.local/share'),
    ...(process.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':'),
    join(home, '.local/share/flatpak/exports/share'),
    '/var/lib/flatpak/exports/share',
  ].map((d) => join(d, 'applications'));
  const seen = new Map<string, { id: string; name: string }>();
  // the first file of a name wins, a hidden one too (XDG): a user's Hidden=true hides the system's copy
  const done = new Set<string>();
  for (const dir of dirs) {
    const files = await readdir(dir).catch(() => [] as string[]);
    for (const f of files) {
      if (!f.endsWith('.desktop') || done.has(f)) continue;
      done.add(f);
      const body = await readFile(join(dir, f), 'utf8').catch(() => '');
      const main = body.split(/^\[(?!Desktop Entry\])/m)[0];
      if (/^NoDisplay=true/m.test(main) || /^Hidden=true/m.test(main)) continue;
      const name = main.match(/^Name=(.*)$/m)?.[1];
      if (name) seen.set(f, { id: f.slice(0, -8), name });
    }
  }
  return [...seen.values()];
}

// gtk-launch and xdg-open hand their output to the app: only their own exit is awaited, never the app's end
export function launch(cmd: string, arg: string): Promise<Run> {
  return new Promise((done) => {
    const p = spawn(cmd, [arg], { stdio: 'ignore' });
    p.on('error', (e: NodeJS.ErrnoException) => {
      if (e.code === 'ENOENT') tell({ type: 'missing', program: cmd }).catch(() => {});
      done({ code: 1, out: e.message });
    });
    p.on('exit', (code) => done({ code: code ?? 1, out: '' }));
  });
}

// The user's folders by name, in English or French, as user-dirs.dirs keys (a French desktop has Téléchargements)
const FOLDERS: Record<string, [string, string]> = {
  downloads: ['DOWNLOAD', 'Downloads'],
  telechargements: ['DOWNLOAD', 'Downloads'],
  documents: ['DOCUMENTS', 'Documents'],
  pictures: ['PICTURES', 'Pictures'],
  images: ['PICTURES', 'Pictures'],
  music: ['MUSIC', 'Music'],
  musique: ['MUSIC', 'Music'],
  videos: ['VIDEOS', 'Videos'],
  desktop: ['DESKTOP', 'Desktop'],
  bureau: ['DESKTOP', 'Desktop'],
};
const bare = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

// A folder's name to its path (user-dirs.dirs, else the English default), else the path itself (~ and relative to home)
function where(path: string): string {
  const home = homedir();
  const name = bare(path.trim());
  if (name === 'home' || name === 'maison') return home;
  const f = FOLDERS[name];
  if (f) {
    const conf = process.env.XDG_CONFIG_HOME || join(home, '.config');
    try {
      const m = readFileSync(join(conf, 'user-dirs.dirs'), 'utf8').match(new RegExp(`^XDG_${f[0]}_DIR="(.*)"$`, 'm'));
      if (m) return m[1].replace(/^\$HOME/, home);
    } catch {}
    return join(home, f[1]);
  }
  return resolve(home, path.replace(/^~(?=\/|$)/, home));
}

export function registerApps(s: McpServer): void {
  s.registerTool(
    'list_apps',
    {
      description:
        'List installed desktop apps (id and name), filtered by an optional search word. Use the id with open_app.',
      inputSchema: { query: z.string().optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ query }) => {
      const q = query?.toLowerCase();
      const apps = (await desktopEntries()).filter(
        (a) => !q || a.name.toLowerCase().includes(q) || a.id.toLowerCase().includes(q),
      );
      return text(apps.map((a) => a.id + '\t' + a.name).join('\n') || 'no app found');
    },
  );

  s.registerTool(
    'open_app',
    {
      description: 'Launch an installed app by its desktop id (from list_apps).',
      inputSchema: { id: z.string() },
    },
    async ({ id }) => {
      if (!(await desktopEntries()).some((a) => a.id === id))
        return text('unknown app id: ' + id + ' (use list_apps)', true);
      return ok(await launch('gtk-launch', id));
    },
  );

  s.registerTool(
    'open_path',
    {
      description:
        "Open a folder in the file manager, or a file in its default app. path: a path (~ allowed) or a folder's name: downloads, documents, pictures, music, videos, desktop, home.",
      inputSchema: { path: z.string() },
    },
    async ({ path }) => {
      const p = where(path);
      const st = await stat(p).catch(() => null);
      if (!st)
        return text(
          `no such file or folder: ${p} (folders by name: downloads, documents, pictures, music, videos, desktop, home)`,
          true,
        );
      // a private place, or a file that could run (a program, a launcher), waits for the user
      const why = sensitivePath(p, homedir())
        ? 'it is private'
        : st.isFile() && (st.mode & 0o111 || /\.desktop$/i.test(p))
          ? 'it could run as a program'
          : '';
      if (why) {
        const yes = await confirm(`Bmo wants to open a ${st.isDirectory() ? 'folder' : 'file'}`, `${p}\n(${why})`);
        if (!yes) return refusal(yes);
      }
      return ok(await launch('xdg-open', p));
    },
  );
}

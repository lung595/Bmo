// Apps: what is installed and can be launched (the windows are in windows.ts).
import { spawn } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { tell } from '../island.ts';
import { ok, type Run, text } from '../run.ts';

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

// gtk-launch hands its output to the app: only its own exit is awaited, never the app's end
export function launch(id: string): Promise<Run> {
  return new Promise((done) => {
    const p = spawn('gtk-launch', [id], { stdio: 'ignore' });
    p.on('error', (e: NodeJS.ErrnoException) => {
      if (e.code === 'ENOENT') tell({ type: 'missing', program: 'gtk-launch' }).catch(() => {});
      done({ code: 1, out: e.message });
    });
    p.on('exit', (code) => done({ code: code ?? 1, out: '' }));
  });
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
      return ok(await launch(id));
    },
  );
}

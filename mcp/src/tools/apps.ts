// Apps and windows: what is installed and can be launched, what is open in niri.
import { readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { ok, run, text } from '../run.ts';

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
  for (const dir of dirs) {
    const files = await readdir(dir).catch(() => [] as string[]);
    for (const f of files) {
      if (!f.endsWith('.desktop') || seen.has(f)) continue;
      const body = await readFile(join(dir, f), 'utf8').catch(() => '');
      const main = body.split(/^\[(?!Desktop Entry\])/m)[0];
      if (/^NoDisplay=true/m.test(main) || /^Hidden=true/m.test(main)) continue;
      const name = main.match(/^Name=(.*)$/m)?.[1];
      if (name) seen.set(f, { id: f.slice(0, -8), name });
    }
  }
  return [...seen.values()];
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
      return ok(await run('gtk-launch', [id]));
    },
  );

  s.registerTool(
    'list_windows',
    {
      description: 'List open windows in niri: id, app id, title, workspace, focused.',
      annotations: { readOnlyHint: true },
    },
    async () => {
      const r = await run('niri', ['msg', '--json', 'windows']);
      if (r.code !== 0) return ok(r);
      const wins = JSON.parse(r.out) as {
        id: number;
        app_id: string;
        title: string;
        workspace_id: number;
        is_focused: boolean;
      }[];
      return text(
        wins
          .map((w) => [w.id, w.app_id, w.title, 'ws ' + w.workspace_id, w.is_focused ? 'focused' : ''].join('\t'))
          .join('\n') || 'no window',
      );
    },
  );

  s.registerTool(
    'focus_window',
    {
      description: 'Focus a niri window by its id (from list_windows).',
      inputSchema: { id: z.number().int() },
    },
    async ({ id }) => ok(await run('niri', ['msg', 'action', 'focus-window', '--id', String(id)])),
  );
}

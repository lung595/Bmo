// Windows and screenshots: the niri windows and workspaces, focusing or moving a window, a screenshot of a screen
// or a window handed to the model as a picture, or saved for the user. All of it belongs to the "Windows and screenshots" access category
// of Settings › Approvals (off, ask by default, allowed).
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { withAccess } from '../island.ts';
import { type Run, run, text } from '../run.ts';
import { copy } from './clipboard.ts';

type Win = { id: number; app_id: string; title: string; workspace_id: number; is_focused: boolean };
type Space = {
  id: number;
  idx: number;
  name: string | null;
  output: string | null;
  is_active: boolean;
  is_focused: boolean;
};

// The biggest picture a model takes (5 MB once in base64)
const PICTURE_MAX = 3.75 * 2 ** 20;

// A command's output as bytes (a picture)
const bytes = (cmd: string, args: string[]) =>
  new Promise<{ code: number; data: Buffer; err: string }>((done) =>
    execFile(cmd, args, { encoding: 'buffer', maxBuffer: 64 << 20, timeout: 20000 }, (e, stdout, stderr) =>
      done({
        code: e ? (typeof e.code === 'number' ? e.code : 1) : 0,
        data: stdout,
        err: (String(stderr) || e?.message || '').trim(),
      }),
    ),
  );

// A window in words for the card: its id, app and title
async function windowName(id: number): Promise<string> {
  const r = await run('niri', ['msg', '--json', 'windows']);
  try {
    const w = (JSON.parse(r.out) as Win[]).find((x) => x.id === id);
    if (w) return `${id} (${w.app_id}: ${w.title.slice(0, 80)})`;
  } catch {}
  return String(id);
}

// A screen (by name, else the focused one): DMS gives it as JPEG on stdout, nothing to the clipboard or the disk
async function screenShot(output?: string): Promise<{ data: Buffer; type: string } | Run> {
  const mode = output ? ['output', '-o', output] : ['full'];
  const r = await bytes('dms', [
    'screenshot',
    ...mode,
    '--no-clipboard',
    '--no-notify',
    '--no-file',
    '--stdout',
    '-f',
    'jpg',
    '-q',
    '80',
  ]);
  return r.code === 0 && r.data.length
    ? { data: r.data, type: 'image/jpeg' }
    : { code: r.code || 1, out: r.err || 'no picture' };
}

// A screenshot kept for the user, as the Print key does: DMS saves it to its folder and the clipboard, and notifies
function savedShot(target: 'screen' | 'window', output?: string) {
  const mode = target === 'window' ? ['window'] : output ? ['output', '-o', output] : ['full'];
  return withAccess(
    'windows',
    { ask: 'Bmo wants to save a screenshot', ran: 'Bmo saved a screenshot', detail: `screenshot: ${mode.join(' ')}` },
    async () => {
      const r = await run('dms', ['screenshot', ...mode, '--json']);
      const path = r.out.match(/"path"\s*:\s*"([^"]+)"/)?.[1];
      if (r.code !== 0) return r;
      return { code: 0, out: path ? `Saved: ${path} (and copied to the clipboard)` : r.out || 'saved' };
    },
  );
}

// A window (by id, else the focused one): only niri captures a single window, and it always copies the picture to
// the clipboard too, so what the clipboard held is put back after.
// shortcut: only the clipboard's first type comes back, and DMS's clipboard history keeps the screenshot; upgrade
// when niri can capture without the clipboard.
async function windowShot(id?: number): Promise<{ data: Buffer; type: string } | Run> {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-shot-'));
  const file = join(dir, 'window.png');
  try {
    const types = await run('wl-paste', ['--list-types']);
    const type = types.code === 0 ? types.out.split('\n')[0] : '';
    const held = type ? await bytes('wl-paste', ['--no-newline', '--type', type]) : null;
    const r = await run('niri', [
      'msg',
      'action',
      'screenshot-window',
      ...(id === undefined ? [] : ['--id', String(id)]),
      '--write-to-disk',
      'true',
      '--path',
      file,
    ]);
    if (r.code !== 0) return r;
    // niri writes the file after it answers: wait until its size holds
    let size = -1;
    for (let i = 0; i < 100; i++) {
      await new Promise((w) => setTimeout(w, 50));
      const now = (await stat(file).catch(() => null))?.size ?? -1;
      if (now > 0 && now === size) break;
      size = now;
    }
    await new Promise((w) => setTimeout(w, 150));
    if (held?.code === 0) await copy(held.data, type);
    else await run('wl-copy', ['--clear']);
    const data = await readFile(file).catch(() => null);
    if (!data?.length) return { code: 1, out: 'niri gave no picture' };
    if (data.length <= PICTURE_MAX) return { data, type: 'image/png' };
    // too big as PNG: a JPEG, when ffmpeg is there
    const jpg = await bytes('ffmpeg', ['-v', 'error', '-i', file, '-q:v', '4', '-f', 'mjpeg', 'pipe:1']);
    return jpg.code === 0 ? { data: jpg.data, type: 'image/jpeg' } : { code: 1, out: 'the picture is too big' };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export function registerWindows(s: McpServer): void {
  s.registerTool(
    'list_windows',
    {
      description:
        'List the open windows in niri (id, app id, title, workspace id, focused) and the workspaces (id, index on its screen, screen, name, active). ' +
        'The user may have turned windows off, or asked for a card each time (Settings › Permissions).',
      annotations: { readOnlyHint: true },
    },
    async () =>
      withAccess(
        'windows',
        {
          ask: 'Bmo wants to see your windows',
          ran: 'Bmo looked at your windows',
          detail: 'list windows and workspaces',
        },
        async () => {
          const [wins, spaces] = await Promise.all([
            run('niri', ['msg', '--json', 'windows']),
            run('niri', ['msg', '--json', 'workspaces']),
          ]);
          if (wins.code !== 0) return wins;
          const w = (JSON.parse(wins.out) as Win[]).map((x) =>
            [x.id, x.app_id, x.title, `ws ${x.workspace_id}`, x.is_focused ? 'focused' : ''].join('\t'),
          );
          const ws = spaces.code === 0 ? (JSON.parse(spaces.out) as Space[]) : [];
          const lines = ws
            .sort((a, b) => (a.output ?? '').localeCompare(b.output ?? '') || a.idx - b.idx)
            .map((x) =>
              [
                x.id,
                x.idx,
                x.output ?? '',
                x.name ?? '',
                [x.is_active && 'active', x.is_focused && 'focused'].filter(Boolean).join(' '),
              ].join('\t'),
            );
          return {
            code: 0,
            out: [w.join('\n') || 'no window', ...(lines.length ? ['workspaces:', ...lines] : [])].join('\n'),
          };
        },
      ),
  );

  s.registerTool(
    'focus_window',
    {
      description: 'Focus a niri window by its id (from list_windows): niri brings it into view.',
      inputSchema: { id: z.number().int() },
    },
    async ({ id }) =>
      withAccess(
        'windows',
        {
          ask: 'Bmo wants to focus a window',
          ran: 'Bmo focused a window',
          detail: `focus window ${await windowName(id)}`,
        },
        () => run('niri', ['msg', 'action', 'focus-window', '--id', String(id)]),
      ),
  );

  s.registerTool(
    'close_window',
    {
      description:
        'Close windows as their X button does (the app may ask to save): one by its id (from list_windows), or every ' +
        'window of an app by name ("firefox", "feishin": matched in its app id). The only way to close or quit an app.',
      inputSchema: { id: z.number().int().optional(), app: z.string().min(2).optional() },
    },
    async ({ id, app }) => {
      if (id === undefined && !app) return text('give an id or an app', true);
      const r = await run('niri', ['msg', '--json', 'windows']);
      if (r.code !== 0) return text(r.out || 'niri did not answer', true);
      const q = app?.toLowerCase().replace(/\s+/g, '');
      const wins = (JSON.parse(r.out) as Win[]).filter(
        (w) => w.id === id || (!!q && w.app_id.toLowerCase().includes(q)),
      );
      if (!wins.length) return text(`no open window ${app ? `of ${app}` : id} (list_windows shows them)`, true);
      return withAccess(
        'windows',
        {
          ask: 'Bmo wants to close a window',
          ran: 'Bmo closed a window',
          detail: `close ${wins.map((w) => `${w.id} (${w.app_id}: ${w.title.slice(0, 60)})`).join(', ')}`,
        },
        async () => {
          for (const w of wins) {
            const c = await run('niri', ['msg', 'action', 'close-window', '--id', String(w.id)]);
            if (c.code !== 0) return c;
          }
          return { code: 0, out: `closed ${wins.length} window${wins.length > 1 ? 's' : ''} (${wins[0].app_id})` };
        },
      );
    },
  );

  s.registerTool(
    'move_window',
    {
      description:
        'Move a niri window (id from list_windows) to another screen (output name) and/or workspace (its index on that screen, or its name). The focus stays where it is.',
      inputSchema: {
        id: z.number().int(),
        workspace: z.union([z.number().int().min(1), z.string()]).optional(),
        output: z.string().optional().describe('The screen, by its name (DP-2, HDMI-A-1…)'),
      },
    },
    async ({ id, workspace, output }) => {
      if (workspace === undefined && !output) return text('give a workspace, a screen, or both', true);
      const where = [output && `screen ${output}`, workspace !== undefined && `workspace ${workspace}`]
        .filter(Boolean)
        .join(', ');
      return withAccess(
        'windows',
        {
          ask: 'Bmo wants to move a window',
          ran: 'Bmo moved a window',
          detail: `move window ${await windowName(id)} to ${where}`,
        },
        async () => {
          if (output) {
            const r = await run('niri', ['msg', 'action', 'move-window-to-monitor', '--id', String(id), output]);
            if (r.code !== 0 || workspace === undefined) return r;
          }
          return run('niri', [
            'msg',
            'action',
            'move-window-to-workspace',
            '--window-id',
            String(id),
            '--focus',
            'false',
            String(workspace),
          ]);
        },
      );
    },
  );

  s.registerTool(
    'screenshot',
    {
      description:
        'Take a screenshot of a screen (by output name, else the focused one) or a window (by id from list_windows, else the focused one). ' +
        'save true when the user wants a screenshot ("fais une capture d\'écran"): saved to their screenshots folder and clipboard, you do not see it. ' +
        'Without save, you look at it: only when the user asks you to look at their screen; say nothing about private things you see on it unless asked.',
      inputSchema: {
        target: z.enum(['screen', 'window']),
        output: z.string().optional().describe('screen: its name (DP-2, HDMI-A-1…)'),
        id: z.number().int().optional().describe('window: its id (to look at; a saved one is the focused window)'),
        save: z.boolean().optional().describe('true: keep it for the user as a file'),
      },
    },
    async ({ target, output, id, save }) => {
      if (save) return savedShot(target, output);
      const what =
        target === 'window'
          ? `window ${id === undefined ? '(the focused one)' : await windowName(id)}`
          : `screen ${output ?? '(the focused one)'}`;
      return withAccess(
        'windows',
        { ask: 'Bmo wants to take a screenshot', ran: 'Bmo took a screenshot', detail: `screenshot of the ${what}` },
        async () => {
          const shot = target === 'window' ? await windowShot(id) : await screenShot(output);
          if (!('data' in shot)) return shot;
          if (shot.data.length > PICTURE_MAX) return { code: 1, out: 'the picture is too big' };
          return {
            code: 0,
            out: `${Math.round(shot.data.length / 1024)} KB ${shot.type}`,
            answer: {
              content: [
                { type: 'image', data: shot.data.toString('base64'), mimeType: shot.type },
                { type: 'text', text: `Screenshot of the ${what}.` },
              ],
            },
          };
        },
      );
    },
  );
}

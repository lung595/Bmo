// BMO's own settings (bmo_settings): the ones the settings page's General, Appearance and Voice show, read and
// changed through the plugin's IPC (getSettings, setSetting), which says what they are and checks every value.
// A card asks the user before each change. The brain, the permissions and the history are not among them.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { confirm } from '../island.ts';
import { run, text } from '../run.ts';

type Setting = { key: string; label: string; section: string; value: string; choices: Record<string, string> };

async function read(): Promise<Setting[] | null> {
  const r = await run('dms', ['ipc', 'call', 'heybmo', 'getSettings']);
  try {
    const list = JSON.parse(r.out);
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
}
const choicesOf = (s: Setting) =>
  Object.entries(s.choices)
    .map(([v, label]) => `${v} (${label})`)
    .join(', ');

export function registerSettings(s: McpServer): void {
  s.registerTool(
    'bmo_settings',
    {
      description:
        "Your own settings, as the user's settings page shows them: the reply language, the dictation language, when you speak aloud, your voice engine and expressive voice, your look, your dances, what the shortcut opens. Without key: lists them with their values and choices. With key and value: changes one, after the user says yes on a card. Use it when the user asks to change one of these, or asks where a setting is. Never for the brain, the permissions or the history: point to the settings page for those.",
      inputSchema: {
        key: z.string().optional().describe('The setting, as the list names it (chatLang, voice…)'),
        value: z.string().optional().describe('One of its choices, as the list names it'),
      },
    },
    async ({ key, value }) => {
      const list = await read();
      if (!list) return text("BMO's settings cannot be read (is DMS running with heyBMO?).", true);
      if (!key)
        return text(
          list.map((x) => `${x.key}: ${x.label} (${x.section}) = ${x.value}; choices: ${choicesOf(x)}`).join('\n'),
        );
      const one = list.find((x) => x.key === key);
      if (!one) return text(`No setting "${key}". These are: ${list.map((x) => x.key).join(', ')}.`, true);
      if (value === undefined || !Object.hasOwn(one.choices, value))
        return text(`${one.label} takes one of: ${choicesOf(one)}.`, true);
      if (one.value === value) return text(`${one.label} is already ${one.choices[value]}.`);
      const was = one.choices[one.value] ?? one.value;
      if (!(await confirm('Bmo wants to change a setting', `${one.label}: ${was} → ${one.choices[value]}`)))
        return text('Denied by the user.', true);
      const r = await run('dms', ['ipc', 'call', 'heybmo', 'setSetting', key, value]);
      return r.out.trim() === 'ok'
        ? text(`ok: ${one.label} is now ${one.choices[value]}`)
        : text(r.out.trim() || 'the setting did not change', true);
    },
  );
}

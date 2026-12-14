// What the user asked BMO to remember: he proposes one short line, the user keeps it or not on a card, and the kept
// lines (prefs.md in his knowledge folder) are in his prompt from the next conversation on. Forget takes one out,
// after a card too. Never a secret: a line that looks like one is not kept.
import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { knowledgeDir } from '../../../shared/skills.ts';
import { confirm } from '../island.ts';
import { refusal, text } from '../run.ts';
import { maskSecrets } from '../safety/mask.ts';

const prefsFile = () => join(knowledgeDir(), 'prefs.md');
const lines = async () => (await readFile(prefsFile(), 'utf8').catch(() => '')).split('\n').filter((l) => l.trim());

export function registerMemory(s: McpServer): void {
  s.registerTool(
    'memory',
    {
      description:
        'Rarely, offer to remember something clearly lasting the user told you about themselves (a preference, a habit, a name they use for a device), as one short English line; or forget one of the lines under "What the user asked you to remember". The user says yes or no on a card. Never for a one-off request, never a secret.',
      inputSchema: {
        action: z.enum(['remember', 'forget']),
        fact: z.string().min(3).max(200).describe('remember: the line; forget: the line as it is listed'),
      },
    },
    async ({ action, fact }) => {
      const line = fact.replace(/\s+/g, ' ').replace(/^- /, '').trim();
      if (action === 'remember') {
        if (maskSecrets(line) !== line) return text('Not kept: it looks like a secret.', true);
        if ((await lines()).some((l) => l.replace(/^- /, '') === line)) return text('Already remembered.');
        const yes = await confirm('Bmo wants to remember this', line, 'memory');
        if (!yes) return refusal(yes);
        await mkdir(knowledgeDir(), { recursive: true });
        await appendFile(prefsFile(), `- ${line}\n`, { mode: 0o600 });
        return text('Kept: it is in your prompt from the next conversation.');
      }
      const all = await lines();
      const rest = all.filter((l) => l.replace(/^- /, '') !== line);
      if (rest.length === all.length) return text(`No such line. The lines are:\n${all.join('\n') || '(none)'}`, true);
      const yes = await confirm('Bmo wants to forget this', line, 'memory');
      if (!yes) return refusal(yes);
      await writeFile(`${prefsFile()}.tmp`, rest.map((l) => `${l}\n`).join(''), { mode: 0o600 });
      await rename(`${prefsFile()}.tmp`, prefsFile());
      return text('Forgotten.');
    },
  );
}

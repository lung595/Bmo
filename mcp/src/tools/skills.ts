// BMO's skills: the prompt lists them, load_skill gives one's full instructions when the model needs them.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { loadSkills } from '../../../shared/skills.ts';
import { text } from '../run.ts';

export function registerSkills(s: McpServer): void {
  s.registerTool(
    'load_skill',
    {
      description:
        "Read one of Bmo's skills (listed in your instructions by name and description) before doing what it covers. Harmless.",
      inputSchema: { name: z.string().describe('The skill name, as listed') },
      annotations: { readOnlyHint: true },
    },
    async ({ name }) => {
      const skills = await loadSkills();
      const skill = skills.find((x) => x.name === name);
      if (skill) return text(skill.body);
      return text(
        skills.length
          ? `No skill "${name}". There are: ${skills.map((x) => x.name).join(', ')}.`
          : 'There is no skill yet.',
        true,
      );
    },
  );
}

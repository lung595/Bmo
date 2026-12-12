// system_info: the PC's state without a shell (system/info.ts). It belongs to the "System (read)" access category
// of Settings › Approvals: off, ask (a card) or allowed (the default: no card, it only reads).
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { loadTrust } from '../../../shared/trust.ts';
import { confirm } from '../island.ts';
import { refused, text } from '../run.ts';
import { DEFAULT_PARTS, PARTS, systemInfo } from '../system/info.ts';

export function registerSystem(s: McpServer): void {
  s.registerTool(
    'system_info',
    {
      description:
        "Read the PC's state, read-only, without a command: os (Fedora version, kernel), load (uptime, load), memory (RAM, swap), temps (CPU, NVMe, GPU…), disks (usage), battery (PC and devices, AC), gpu (use, temperature, VRAM), network (addresses, active connections), processes (heaviest by CPU and RAM), updates (dnf/rpm-ostree and flatpak pending counts; slow the first time, then kept 10 min). " +
        'Always prefer it to run_shell for these. Without parts: everything but updates.',
      inputSchema: {
        parts: z.array(z.enum(PARTS)).optional().describe('What to read; omit for everything but updates.'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ parts }) => {
      const access = loadTrust().systemRead;
      if (access === 'off')
        return text(
          'The user turned system info off (Settings › Approvals › System info). Say so; do not try run_shell for it.',
          true,
        );
      const want = parts?.length ? parts : DEFAULT_PARTS;
      if (access === 'ask' && !(await confirm('Bmo wants to read the system info', want.join(', '), 'system')))
        return refused;
      return text(await systemInfo(want));
    },
  );
}

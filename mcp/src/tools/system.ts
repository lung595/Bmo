// system_info: the PC's state without a shell (system/info.ts). It belongs to the "System (read)" access category
// of Settings › Approvals: off, ask (a card) or allowed (the default: no card, it only reads; the chat shows its row).
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { withAccess } from '../island.ts';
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
      const want = parts?.length ? parts : DEFAULT_PARTS;
      return withAccess(
        'systemRead',
        {
          ask: 'Bmo wants to read the system info',
          ran: 'Bmo read the system info',
          detail: `system info: ${want.join(', ')}`,
        },
        async () => ({ code: 0, out: await systemInfo(want) }),
      );
    },
  );
}

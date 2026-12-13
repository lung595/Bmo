// The clipboard: read the text the user copied (masked before the model sees it) or copy text into it. Both belong
// to the Clipboard access category of Settings › Approvals (off, ask by default, allowed).
import { spawn } from 'node:child_process';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { withAccess } from '../island.ts';
import { type Run, run, text } from '../run.ts';

// wl-copy stays in the background to serve the clipboard: only its own exit is awaited, never its output's end.
// The text goes on stdin, never as an argument other users' ps could read. type: what it is (else wl-copy guesses)
export function copy(t: string | Buffer, type?: string): Promise<Run> {
  return new Promise((done) => {
    const p = spawn('wl-copy', type ? ['--type', type] : [], { stdio: ['pipe', 'ignore', 'ignore'] });
    p.on('error', (e) => done({ code: 1, out: e.message }));
    p.on('exit', (code) => done({ code: code ?? 1, out: '' }));
    p.stdin.on('error', () => {});
    p.stdin.end(t);
  });
}

export function registerClipboard(s: McpServer): void {
  s.registerTool(
    'clipboard',
    {
      description:
        "The user's clipboard: read the text they copied (secrets in it come back masked), or write text into it so they can paste it. " +
        'The user may have turned it off, or asked for a card each time (Settings › Approvals).',
      inputSchema: {
        action: z.enum(['read', 'write']),
        text: z.string().optional().describe('write: the text to copy'),
      },
    },
    async ({ action, text: t }) => {
      if (action === 'read')
        return withAccess(
          'clipboard',
          { ask: 'Bmo wants to read your clipboard', ran: 'Bmo read your clipboard', detail: 'read the clipboard' },
          () => run('wl-paste', ['--no-newline', '--type', 'text']),
        );
      if (!t) return text('write needs the text to copy', true);
      return withAccess(
        'clipboard',
        { ask: 'Bmo wants to copy to your clipboard', ran: 'Bmo copied to your clipboard', detail: `copy: ${t}` },
        () => copy(t),
      );
    },
  );
}

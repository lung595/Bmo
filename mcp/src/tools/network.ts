// Wi-Fi and Bluetooth. What can cut BMO off (Wi-Fi off, disconnect) asks the user first.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { change, confirm, tell } from '../island.ts';
import { ok, refused, run, text } from '../run.ts';

export function registerNetwork(s: McpServer): void {
  s.registerTool(
    'wifi',
    {
      description:
        'Wi-Fi (NetworkManager): status, on, off, list the networks around, connect to one by its name (with a password only if the user gave it to you; ' +
        'without one, a new secured network asks the user in the Wi-Fi card), or disconnect. Off and disconnect ask the user first: they can cut you off.',
      inputSchema: {
        action: z.enum(['status', 'on', 'off', 'list', 'connect', 'disconnect']),
        ssid: z.string().optional(),
        password: z.string().optional(),
      },
    },
    async ({ action, ssid, password }) => {
      if (action === 'status' || action === 'list') {
        const radio = (await run('nmcli', ['radio', 'wifi'])).out;
        const r = await run('nmcli', ['-t', '-f', 'IN-USE,SSID,SIGNAL,SECURITY', 'device', 'wifi', 'list']);
        if (r.code !== 0) return ok(r);
        const lines = r.out.split('\n').filter((l) => action === 'list' || l.startsWith('*'));
        // the Wi-Fi cards and the wired link, so an unmanaged card or a cable is not read as "not connected"
        const devs = (await run('nmcli', ['-t', '-f', 'DEVICE,TYPE,STATE,CONNECTION', 'device'])).out
          .split('\n')
          .filter((l) => /^[^:]+:wifi:|^[^:]+:ethernet:connected/.test(l));
        return text(
          'Wi-Fi ' + radio + '\n' + (devs.join('\n') || 'no Wi-Fi card') + '\n' + (lines.join('\n') || 'not connected'),
        );
      }
      if (action === 'on') return change('wifi', () => run('nmcli', ['radio', 'wifi', 'on']));
      if (action === 'connect') {
        if (!ssid) return text('connect needs ssid', true);
        const r = await run('nmcli', ['device', 'wifi', 'connect', ssid, ...(password ? ['password', password] : [])], {
          timeout: 45000,
        });
        if (r.code !== 0 && !password && /secret|password/i.test(r.out)) {
          await tell({ type: 'widget', name: 'network' });
          return text(ssid + ' needs a password: the user can type it in the Wi-Fi card under your screen.', true);
        }
        return ok(r);
      }
      if (
        !(await confirm(
          action === 'off' ? 'Bmo wants to turn Wi-Fi off' : 'Bmo wants to disconnect Wi-Fi',
          'This can cut Bmo off until it is back.',
        ))
      )
        return refused;
      if (action === 'off') return change('wifi', () => run('nmcli', ['radio', 'wifi', 'off']));
      const dev = (await run('nmcli', ['-t', '-f', 'DEVICE,TYPE,STATE', 'device'])).out
        .split('\n')
        .map((l) => l.split(':'))
        .find((d) => d[1] === 'wifi' && d[2] === 'connected');
      return dev ? ok(await run('nmcli', ['device', 'disconnect', dev[0]])) : text('Wi-Fi is not connected');
    },
  );

  s.registerTool(
    'bluetooth',
    {
      description:
        'Bluetooth: status (on or off, and the paired devices with their address, connected or not, battery), on, off, or connect or disconnect a paired device by its address.',
      inputSchema: {
        action: z.enum(['status', 'on', 'off', 'connect', 'disconnect']),
        address: z
          .string()
          .regex(/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/i)
          .optional(),
      },
    },
    async ({ action, address }) => {
      if (action === 'on' || action === 'off') return change('bluetooth', () => run('bluetoothctl', ['power', action]));
      if (action !== 'status')
        return address
          ? ok(await run('bluetoothctl', [action, address], { timeout: 30000 }))
          : text(action + ' needs address', true);
      const show = (await run('bluetoothctl', ['show'])).out.match(/Powered: (\w+)/)?.[1] ?? 'no adapter';
      const out = ['Bluetooth powered: ' + show];
      for (const l of (await run('bluetoothctl', ['devices', 'Paired'])).out.split('\n')) {
        const m = l.match(/^Device (\S+) (.*)$/);
        if (!m) continue;
        const info = (await run('bluetoothctl', ['info', m[1]])).out;
        out.push(
          [
            m[1],
            m[2],
            /Connected: yes/.test(info) ? 'connected' : 'not connected',
            info.match(/Battery Percentage: \S+ \((\d+)\)/)?.[1]?.concat('%') ?? '',
          ]
            .join('\t')
            .trim(),
        );
      }
      return text(out.join('\n'));
    },
  );
}

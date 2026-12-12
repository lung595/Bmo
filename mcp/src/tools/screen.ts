// The screens (brightness, night mode) and the power (battery, power profile), through DMS.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { change } from '../island.ts';
import { run, text } from '../run.ts';

export function registerScreen(s: McpServer): void {
  s.registerTool(
    'screen',
    {
      description:
        'The screens: status (brightness of each screen, night mode), set the brightness (0-100) of one screen by its device name from status, or of the main one; ' +
        'night mode on or off; or the night colour temperature (1000-6000 K, lower is warmer).',
      inputSchema: {
        action: z.enum(['status', 'brightness', 'night_on', 'night_off', 'temperature']),
        value: z.number().int().min(0).max(6000).optional(),
        device: z.string().optional(),
      },
    },
    async ({ action, value, device }) => {
      const dms =
        (...a: string[]) =>
        () =>
          run('dms', ['ipc', 'call', ...a]);
      if (action === 'status')
        return text(
          (await dms('brightness', 'list')()).out +
            '\n' +
            (await dms('brightness', 'status')()).out +
            '\n' +
            (await dms('night', 'status')()).out,
        );
      if (action === 'brightness')
        return value === undefined || value > 100
          ? text('brightness needs value 0-100', true)
          : change('brightness' + (device ? ':' + device : ''), dms('brightness', 'set', String(value), device ?? ''));
      if (action === 'temperature')
        return value === undefined || value < 1000
          ? text('temperature needs value 1000-6000', true)
          : change('temperature', dms('night', 'setTargetTemp', String(value)));
      return change('night', dms('night', action === 'night_on' ? 'enable' : 'disable'));
    },
  );

  s.registerTool(
    'power_profile',
    {
      description:
        'Battery and power: status (battery level and state if there is a battery, and the power profile), or set the power profile.',
      inputSchema: {
        action: z.enum(['status', 'set']),
        profile: z.enum(['power-saver', 'balanced', 'performance']).optional(),
      },
    },
    async ({ action, profile }) => {
      if (action === 'set')
        return profile
          ? change('profile', () => run('dms', ['ipc', 'call', 'powerprofile', 'set', profile]))
          : text('set needs profile', true);
      const bat = (
        await run('sh', [
          '-c',
          'for b in /sys/class/power_supply/BAT*; do [ -e "$b" ] || continue; echo "battery $(cat $b/capacity)% $(cat $b/status)"; done 2>/dev/null',
        ])
      ).out;
      return text(
        (bat.includes('%') ? bat : 'no battery') +
          '\nprofile: ' +
          (await run('dms', ['ipc', 'call', 'powerprofile', 'status'])).out,
      );
    },
  );
}

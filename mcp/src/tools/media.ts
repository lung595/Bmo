// Sound: the media player, the volume, where the sound goes.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { change } from '../island.ts';
import { KINDS } from '../music/find.ts';
import { playMusic, SOURCES } from '../music/play.ts';
import { ok, run, text } from '../run.ts';

export function registerMedia(s: McpServer): void {
  s.registerTool(
    'media_control',
    {
      description:
        'Control the media player (MPRIS, through DMS): play, pause, toggle, next, previous, stop, or list players.',
      inputSchema: { action: z.enum(['play', 'pause', 'playPause', 'next', 'previous', 'stop', 'list']) },
    },
    async ({ action }) => ok(await run('dms', ['ipc', 'call', 'mpris', action])),
  );

  s.registerTool(
    'play_music',
    {
      description:
        "Play (or only search) a precise album, playlist, artist or song by name: Feishin, the user's main player " +
        "(its server's library, Feishin opened first if it is not running: no open_app needed), then the music " +
        'folder; YouTube Music or a Spotify link only when asked. Give the ' +
        'title in name and the artist apart ("Discovery", "Daft Punk"); for an artist, the artist in name. Leave ' +
        'source out unless the user names a player. action random plays one album at random from the library (Feishin, ' +
        'else the music folder), of the artist when given: no name needed. Playing shows the user a card first.',
      inputSchema: {
        action: z.enum(['play', 'search', 'random']).default('play'),
        kind: z.enum([...KINDS, 'any']).default('any'),
        name: z
          .string()
          .max(300)
          .default('')
          .describe('the title, the artist for kind artist, or a Spotify link; empty for random'),
        artist: z.string().max(200).optional(),
        source: z.enum(SOURCES).optional(),
      },
    },
    (a) => playMusic(a),
  );

  s.registerTool(
    'volume',
    {
      description: 'System output volume: status, set (0-100), up or down by a step, or toggle mute.',
      inputSchema: {
        action: z.enum(['status', 'set', 'up', 'down', 'mute']),
        value: z.number().int().min(0).max(100).optional(),
      },
    },
    async ({ action, value }) => {
      const fn = { status: 'status', set: 'setvolume', up: 'increment', down: 'decrement', mute: 'mute' }[action];
      const args =
        action === 'set' ? [String(value ?? 50)] : action === 'up' || action === 'down' ? [String(value ?? 5)] : [];
      const go = () => run('dms', ['ipc', 'call', 'audio', fn, ...args]);
      return action === 'status' ? ok(await go()) : change(action === 'mute' ? 'mute' : 'volume', go);
    },
  );

  s.registerTool(
    'audio_output',
    {
      description:
        'Sound output devices: list them (the default one is marked), or set the default by its name from the list.',
      inputSchema: { action: z.enum(['list', 'set']), name: z.string().optional() },
    },
    async ({ action, name }) => {
      const r = await run('pactl', ['-f', 'json', 'list', 'sinks']),
        def = (await run('pactl', ['get-default-sink'])).out;
      if (r.code !== 0) return ok(r);
      const sinks = JSON.parse(r.out) as { name: string; description: string }[];
      if (action === 'list')
        return text(
          sinks.map((x) => (x.name === def ? '* ' : '  ') + x.name + '\t' + x.description).join('\n') || 'no output',
        );
      const sink = sinks.find((x) => x.name === name);
      if (!sink) return text('unknown output: ' + name + ' (use list)', true);
      return change('output', () => run('pactl', ['set-default-sink', sink.name]));
    },
  );
}

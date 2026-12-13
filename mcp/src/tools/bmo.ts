// BMO himself: his body in the Island (bmo_act), his songs (bmo_sing) and the live cards under his screen
// (show_widget). Harmless.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { LOOKS, MAX_TIMES, MAX_TRICKS, MOODS, MOVES, TRICKS, WIDGETS } from '../../../shared/protocol.ts';
import { tell } from '../island.ts';
import { text } from '../run.ts';

const num = (d: string) => z.number().optional().describe(d);

export function registerBmo(s: McpServer): void {
  s.registerTool(
    'bmo_act',
    {
      description:
        "Move Bmo's own body in the Island, with a face (mood): a named move (times: in a row), or a move you invent as keyframes (keys; read the moves skill first). Harmless, no approval needed.",
      inputSchema: {
        move: z
          .enum(MOVES)
          .optional()
          .describe(
            'recharge: his battery swap (asked to recharge); fart (when asked); rizz: his smug face and cheeky line for 2 s (it also comes by itself: ask for it rarely, when the user flirts or pays you a compliment); skate: his board rolls in, he does trick or tricks (pick one when none is named) and may bail',
          ),
        trick: z.enum(TRICKS).optional().describe('With move skate: the trick'),
        tricks: z.array(z.enum(TRICKS)).max(MAX_TRICKS).optional().describe('With move skate: a combo, after trick'),
        times: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe(`With a named move (not recharge, fart, rizz or skate): how many in a row, at most ${MAX_TIMES}`),
        mood: z.enum(MOODS).optional(),
        look: z.enum(LOOKS).optional().describe("His drawing style, kept as the user's setting"),
        keys: z
          .array(
            z.object({
              t: z.number().describe('Seconds from the start, increasing, at most 8'),
              turn: num('Radians about his upright axis'),
              flip: num('Radians, somersault, + forward'),
              roll: num('Radians, cartwheel'),
              lift: num('Body heights above the floor, 0..1.5'),
              lean: num('Radians from the hips, -1.2..1.2'),
              armL: num('Radians: 0.45 rest, 1.5 out, 2.8 up'),
              armR: num('Radians, like armL'),
              mood: z.enum(MOODS).optional(),
            }),
          )
          .max(24)
          .optional()
          .describe('A move of your own, replacing move: read the moves skill before writing keys'),
      },
    },
    async ({ move, mood, keys, look, trick, tricks, times }) => {
      if (!(await tell({ type: 'act', move, mood, keys, look, trick, tricks, times })))
        return text("Bmo's Island is not running.", true);
      // the truth about a repeat: what he really did, so the reply never claims more
      return times && times > MAX_TIMES && move && !['recharge', 'fart', 'rizz', 'skate'].includes(move) && !keys
        ? text(`ok: did ${move} ${MAX_TIMES} times (his record), not ${times}`)
        : text('ok');
    },
  );

  s.registerTool(
    'bmo_sing',
    {
      description:
        'Bmo sings a Christmas song aloud in his own voice, with his face (about 20 s for We Wish You a Merry Christmas, 55 s for Jingle Bells), after your spoken words: when the user asks him to sing. Keep your reply to a few words. A click on him or Escape stops it. Harmless, no approval needed.',
      inputSchema: {
        song: z
          .enum(['jingle-bells', 'we-wish-you', 'random'])
          .optional()
          .describe('random (the default): one of the two, for any Christmas song'),
      },
    },
    async ({ song }) =>
      (await tell({ type: 'sing', song: song ?? 'random' }))
        ? text('ok: he sings it')
        : text("Bmo's Island is not running.", true),
  );

  s.registerTool(
    'show_widget',
    {
      description:
        "Show a live card under Bmo's screen in the Island, that the user can touch: network (Wi-Fi, Bluetooth), audio (volume, output, music), screen (brightness, night mode) or power (battery, power profile). Harmless, no approval needed.",
      inputSchema: { name: z.enum(WIDGETS) },
    },
    async ({ name }) =>
      (await tell({ type: 'widget', name })) ? text('ok') : text("Bmo's Island is not running.", true),
  );
}

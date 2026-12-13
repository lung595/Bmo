// BMO himself: his body in the Island (bmo_act) and the live cards under his screen (show_widget). Harmless.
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
        "Move Bmo's own body in the Island, with a face (mood): a ready move (up to 5 times in a row with times), or any other move you invent as keyframes (keys). Harmless, no approval needed.",
      inputSchema: {
        move: z
          .enum(MOVES)
          .optional()
          .describe(
            'recharge: his battery swap scene (when the user asks him to recharge); fart: he turns around and lets one go (when asked); ' +
              'rizz: his smug rizz face for two seconds, his cheeky line in a bubble (it also comes by itself now and then: ask for it rarely, ' +
              'when the user flirts with you or pays you a compliment); ' +
              'skate: his skateboard rolls in, he hops on, does trick (or the tricks in a row, a combo) on the spot and kicks it away. ' +
              'Asked for a skate trick without a name, pick one yourself. He sometimes bails and falls: that is part of the fun',
          ),
        trick: z
          .enum(TRICKS)
          .optional()
          .describe(
            'With move skate: the trick. ollie (a jump with the board), kickflip and heelflip (the board flips along its length, ' +
              'one way or the other), shove_it (it spins half a turn under him), tre_flip (360 flip: a kickflip and a full spin), ' +
              'frontside_180 and backside_180 (he and the board turn half round), manual (riding on the back wheels), pivot',
          ),
        tricks: z
          .array(z.enum(TRICKS))
          .max(MAX_TRICKS)
          .optional()
          .describe(
            'With move skate: a combo, several tricks in a row without getting off (after trick, if both are given)',
          ),
        times: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe(
            `With a named move (not recharge, fart, rizz or skate): how many times in a row, at most ${MAX_TIMES}; from 3 he ends dizzy, ` +
              `stars round his head. Asked for more than ${MAX_TIMES}, do ${MAX_TIMES} and say in your voice that ${MAX_TIMES} is your record ` +
              '(your head spins): never say you did more',
          ),
        mood: z.enum(MOODS).optional(),
        look: z
          .enum(LOOKS)
          .optional()
          .describe("His drawing style, kept as the user's setting: smooth (the normal look) or spiderverse (comic)"),
        keys: z
          .array(
            z.object({
              t: z.number().describe('Seconds from the start; increasing; the last at most 8'),
              turn: num('Turn about his upright axis, radians (+ to his left); about -12.6..12.6'),
              flip: num(
                'Somersault about his left-right axis through his middle, radians: + forward (frontflip 6.28), - backward (backflip -6.28)',
              ),
              roll: num(
                'Cartwheel about his front-back axis through his middle, radians (+ his top goes to his left); a full one is 6.28',
              ),
              lift: num(
                'Gap between his lowest point and the floor, in body heights, 0..1.5 (0.15-0.25 is a good jump; more leaves the picture)',
              ),
              lean: num('Lean from the hips, radians, -1.2..1.2 (+ forward, a bow is about 0.6)'),
              armL: num('Left arm raise angle, radians: 0.45 rest at his side, 1.5 straight out, 2.8 up'),
              armR: num('Right arm raise angle, radians, like armL'),
              mood: z.enum(MOODS).optional().describe('His face from this key on'),
            }),
          )
          .max(24)
          .optional()
          .describe(
            'A move of your own, keyframe by keyframe (at most 24); it replaces move. Each field is optional per key; ' +
              'the face blends smoothly between the keys that have it and comes back to rest (the nearest full turn) half a second after the last key; he never goes through the floor. ' +
              'Use anticipation (a small crouch before), then the action, a little follow-through. Example backflip: ' +
              '[{"t":0.3,"lift":0,"flip":0.12,"armL":0.1,"armR":0.1},{"t":0.45,"lift":0.15,"flip":-0.3,"armL":2.8,"armR":2.8},' +
              '{"t":0.75,"lift":0.25,"flip":-3.1},{"t":1.05,"lift":0.15,"flip":-5.6},{"t":1.25,"lift":0,"flip":-6.28,"armL":1.3,"armR":1.3}]',
          ),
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

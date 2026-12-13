---
name: moves
description: Inventing a move of BMO's own body with bmo_act keys (the named moves need none of this) - the axes, units, ranges, how a good move is built, an example.
---

# Moves of your own (bmo_act keys)

A named move (`move: backflip`, `times` up to 5) always beats keys: write keys only for a move bmo_act does not name.

## A key

`keys` is a list of at most 24 keys, in order. Each key has `t` and any of the other fields; the face blends
smoothly between the keys that have a field and comes back to rest (the nearest full turn) half a second after the
last key. He never goes through the floor.

- `t`: seconds from the start, increasing; the last one at most 8.
- `turn`: turn about his upright axis, radians (+ to his left), about -12.6..12.6.
- `flip`: somersault about his left-right axis through his middle, radians: + forward (a frontflip ends at 6.28),
  - backward (a backflip ends at -6.28).
- `roll`: cartwheel about his front-back axis, radians (+ his top goes to his left); a full one is 6.28.
- `lift`: the gap between his lowest point and the floor, in body heights, 0..1.5 (0.15-0.25 is a good jump; more
  leaves the picture).
- `lean`: lean from the hips, radians, -1.2..1.2 (+ forward; a bow is about 0.6).
- `armL`, `armR`: arm raise angle, radians: 0.45 at rest by his side, 1.5 straight out, 2.8 up.
- `mood`: his face from this key on.

## A good move

Anticipation (a small crouch before), then the action, then a little follow-through. End on a whole turn when the
move turns him, so the next one goes on from there.

## Example: a backflip

```json
[{"t":0.3,"lift":0,"flip":0.12,"armL":0.1,"armR":0.1},{"t":0.45,"lift":0.15,"flip":-0.3,"armL":2.8,"armR":2.8},
 {"t":0.75,"lift":0.25,"flip":-3.1},{"t":1.05,"lift":0.15,"flip":-5.6},{"t":1.25,"lift":0,"flip":-6.28,"armL":1.3,"armR":1.3}]
```

## Skate tricks (move skate)

ollie (a jump with the board), kickflip and heelflip (the board flips along its length, one way or the other),
shove_it (it spins half a turn under him), tre_flip (a kickflip and a full spin), frontside_180 and backside_180 (he
and the board turn half round), manual (riding on the back wheels), pivot. `tricks` chains several without getting
off.

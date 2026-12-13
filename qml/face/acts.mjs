// What BMO does on his own or when asked, on top of his pose: the moves drawn by a formula, the gags (the hey
// face, the rizz face, the fart, the dizzy stars) and the falls a hard pull knocks him into.
import { H, LEG } from "./dimensions.mjs";
import { dizzyStars, fartCloud } from "./effects.mjs";
import { REAR } from "./poses.mjs";
import { HOME } from "./swap.mjs";
import { putOn, takeOff } from "./sweater.mjs";

// A named move drawn by a formula, u (0 to 1) of the way through it
export function formulaMove(o, act, u) {
    const k = 2 * Math.PI * u;
    if (act === "dance") {
        o.turn += 0.3 * Math.sin(3 * k);
        o.bob += 0.025 * Math.abs(Math.sin(3 * k));
        o.armL = { a: 1.5 + 0.5 * Math.sin(3 * k), bend: 0.35 * Math.sin(3 * k - 0.8) };
        o.armR = { a: 1.5 - 0.5 * Math.sin(3 * k), bend: -0.35 * Math.sin(3 * k - 0.8) };
    } else if (act === "wave") o.armR = { a: 2.7 + 0.35 * Math.sin(4 * k), bend: 0.5 };
    else if (act === "nod") o.camTilt = (o.camTilt || 0) + 0.12 * Math.sin(2 * k);
    else if (act === "shake") o.turn += 0.3 * Math.sin(3 * k) * (1 - u);
}

// The gags, ax seconds in: the hey face on his screen, the rizz face (his brow goes up first), the fart's
// cloud, the winter sweater put on or taken off, the stars or the kicking legs of a fall
export function gag(o, act, fallKind, ax) {
    if (act === "hey") o.screen = { hey: ax < 0.55 ? 0 : ax < 1.3 ? 1 : 2 };
    else if (act === "rizz") o.screen = { hey: ax < 0.25 ? 0 : ax < 0.55 ? 3 : 4 };
    else if (act === "fart") o.fx = fartCloud(ax, REAR);
    else if (act === "sweater") putOn(o, ax);
    else if (act === "sweaterOff") takeOff(o, ax);
    else if (act === "fall" && fallKind === "dizzy") o.fx = dizzyStars(ax, HOME);
    else if (act === "fall" && fallKind === "head" && ax > 0.5 && ax < 1.45) {
        // upside down, the legs kick in turn, fading in and out so nothing pops
        const k = (ax - 0.5) * 2 * Math.PI * 2.6,
            env = Math.sin((Math.PI * (ax - 0.5)) / 0.95);
        o.legsL = 0.6 * env * (0.5 + 0.5 * Math.sin(k));
        o.legsR = 0.6 * env * (0.5 + 0.5 * Math.sin(k + Math.PI));
    }
}

// Dizzy after a move done many times in a row: he sways on his feet, eyes shut, stars round his head (the
// dizzy fall's), then shakes it off happy. Keys from the end of the last one; the stars x seconds in
// biome-ignore format: tables of keys and data read best as rows
export const DIZZY_KEYS = [{ "t": 0.15, "sq": 0.94, "armL": 1.1, "armR": 1.1, "mood": "dizzy" },
                           { "t": 0.35, "roll": 0.13, "lean": 0.05, "sq": 1, "armL": 1.3, "armR": 0.8 },
                           { "t": 0.7, "roll": -0.11, "lean": -0.03, "armL": 0.8, "armR": 1.3 },
                           { "t": 1.05, "roll": 0.08, "lean": 0.03, "armL": 1.2, "armR": 0.9 },
                           { "t": 1.4, "roll": -0.05, "lean": 0 },
                           { "t": 1.7, "roll": 0, "sq": 1, "armL": 0.6, "armR": 0.6, "mood": "happy" }];
export function dizzyEnd(o, x) {
    o.fx = dizzyStars(Math.min((x * 1.45) / 1.7, 1.45) + 0.75, HOME, LEG + H + 0.1);
}

export const FALL_KINDS = ["back", "belly", "side", "roll", "head", "dizzy", "sit"];
// the pull's way picks among the falls that go that way: sideways rolls, a pull down pitches forward
export function fallsFor(dx, dy) {
    return Math.abs(dx) > Math.abs(dy)
        ? ["side", "roll", "back", "dizzy", "sit"]
        : dy > 0
          ? ["belly", "head", "sit"]
          : ["back", "dizzy", "sit"];
}
// how he gets up: his face on the last key, for how he takes it
export const FALL_MOODS = { vexed: "embarrassed", dazed: "tired", laugh: "happy" };
// Spider-Verse: the fall's freeze frame at the hit
export function fallMoment(kind, dx) {
    return {
        at: 0.4,
        len: 0.7,
        bg: ["#ff7a2a", "#f0522c", "#c9302a", "#fff2d6"],
        word: [{ roll: "CRASH !", head: "OUCH !" }[kind] ?? "BONK !", 160, 318, 46, dx >= 0 ? -0.07 : 0.07, "#ffe23d"],
    };
}

// s: the side of the pull (1 his left, to the screen's right). Each fall, with weight (keys as bmo_act's and
// realism.mjs's): he tips slowly, arms windmilling, then faster and faster; the hit (at 0.4 s; the roll's at
// 0.55) squashes him for a few frames, he bounces once, his legs and arms keep going and flop; he lies there;
// to get up he winds up the other way, rocks onto his feet past upright, knees bent, and settles. The end goes
// back to rest by itself. over: he is turned over already (mid-flip, mid-cartwheel): no wind-up, he goes down
// at once
export function fallKeys(kind, s, over) {
    const keys = uprightFallKeys(kind, s),
        put = (t, more) => {
            const k = keys.find((k) => k.t === t);
            if (k) Object.assign(k, more);
            else keys.push(Object.assign({ t: t }, more));
        };
    // however he was leaning when it took him, he is flat on the ground at the hit; and turned over the other
    // way (out of a cartwheel onto his back), he comes round on the ground before he gets up
    put(0.3, { lean: 0 });
    put({ head: 1.35, dizzy: 2.0 }[kind] ?? 1.5, { [kind === "side" || kind === "roll" ? "flip" : "roll"]: 0 });
    return keys.filter((k) => !over || k.t >= 0.3).sort((a, b) => a.t - b.t);
}
// into the hit he goes faster and faster; his arms, thrown up, are there before him
const FALLS_IN = { flip: "in", roll: "in", lift: "in", sq: "in", legs: "in", fwd: "in", sway: "in" };
// biome-ignore format: tables of keys and data read best as rows
function uprightFallKeys(kind, s) {
    const P = Math.PI / 2, TAU = 4 * P;
    // the bounce after a hit at t on the channel c (its value lying: v), then lying still until t1
    const thud = (t, c, v, back) => [{ "t": t + 0.04, "sq": 0.8 },
                                     { "t": t + 0.14, "sq": 1.07, "lift": 0.05, [c]: v - back, "ease": { "lift": "out" } },
                                     { "t": t + 0.26, "sq": 0.93, "lift": 0, [c]: v, "ease": { "lift": "in" } },
                                     { "t": t + 0.38, "sq": 1.02, "armL": 2.5, "armR": 2.5 },
                                     { "t": t + 0.5, "sq": 1, "mood": "tired" }];
    // up from lying on c at v, between t and t + 0.8: the wind-up (he gathers himself, flat on the ground: w,
    // further over, stays 0, a box that rocks back across its flat side slaps down on it), the swing onto
    // his feet past upright (to end + over), back, and still
    const up = (t, c, v, w, end, over) => [{ "t": t + 0.18, [c]: v + w, "sq": 0.97, "armL": 2.95, "armR": 2.95 },
                                           { "t": t + 0.48, [c]: end + over, "lift": 0, "legs": 0, "dip": 0.06, "sq": 0.93, "armL": 1.3, "armR": 1.3, "sway": 0, "fwd": 0 },
                                           { "t": t + 0.64, [c]: end - over * 0.35, "dip": 0, "sq": 1.04, "armL": 0.8, "armR": 0.8 },
                                           { "t": t + 0.8, [c]: end, "sq": 1, "armL": 0.45, "armR": 0.45 }];
    switch (kind) {
    case "back": return [{ "t": 0.15, "flip": -0.16, "sq": 1.03, "armL": 2.2, "armR": 1.6, "mood": "surprised" },
                         { "t": 0.4, "flip": -P, "lift": 0, "sq": 0.84, "legs": 0.3, "fwd": -0.14, "armL": 2.9, "armR": 2.9, "ease": FALLS_IN }]
                 .concat(thud(0.4, "flip", -P, -0.1), [{ "t": 0.56, "legs": 0.75 }, { "t": 1.0, "legs": 0.1 },
                         { "t": 1.5, "flip": -P, "lift": 0, "sq": 1, "legs": 0.1, "fwd": -0.14, "armL": 2.4, "armR": 2.4, "mood": "tired" },
                         { "t": 1.6, "legs": 0.5 }], up(1.5, "flip", -P, 0, 0, 0.16)).sort((a, b) => a.t - b.t);
    case "belly": return [{ "t": 0.15, "flip": 0.16, "sq": 1.03, "armL": 1.6, "armR": 2.2, "mood": "surprised" },
                          { "t": 0.4, "flip": P, "lift": 0, "sq": 0.84, "fwd": 0.14, "armL": 2.7, "armR": 2.7, "ease": FALLS_IN }]
                  .concat(thud(0.4, "flip", P, 0.09),
                          [{ "t": 1.5, "flip": P, "lift": 0, "sq": 1, "fwd": 0.14, "armL": 2.4, "armR": 2.4, "mood": "tired" }],
                          up(1.5, "flip", P, 0, 0, -0.14));
    case "side": return [{ "t": 0.15, "roll": s * 0.18, "sq": 1.03, "armL": s > 0 ? 1.0 : 2.3, "armR": s > 0 ? 2.3 : 1.0, "mood": "surprised" },
                         { "t": 0.4, "roll": s * P, "lift": 0, "sq": 0.84, "sway": -s * 0.14, "armL": 2.9, "armR": 2.9, "ease": "in" }]
                 .concat(thud(0.4, "roll", s * P, s * 0.1),
                         [{ "t": 1.5, "roll": s * P, "lift": 0, "sq": 1, "sway": -s * 0.14, "armL": 2.4, "armR": 2.4, "mood": "tired" }],
                         up(1.5, "roll", s * P, 0, 0, -s * 0.15));
    // he is thrown up, rolls over once about his middle as it flies its parabola, legs tucked (he goes
    // through upright lower than he stands), and lands on his side
    case "roll": return [{ "t": 0.07, "roll": s * 0.12, "hop": 0, "legs": 0, "sq": 1.04, "armL": 2.0, "armR": 2.0, "mood": "surprised" },
                         { "t": 0.25, "roll": s * 2.4, "hop": 0.14, "legs": 0.9, "sq": 1, "sway": -s * 0.06, "ease": { "hop": "out" } },
                         { "t": 0.47, "legs": 0.9 },
                         { "t": 0.55, "roll": s * (TAU + P), "hop": -0.42, "lift": 0, "legs": 0.3, "sq": 0.84, "sway": -s * 0.16, "armL": 2.9, "armR": 2.9, "ease": { "hop": "in" } }]
                 .concat(thud(0.55, "roll", s * (TAU + P), s * 0.08),
                         [{ "t": 0.8, "legs": 0 }, { "t": 1.5, "roll": s * (TAU + P), "hop": -0.42, "lift": 0, "sq": 1, "sway": -s * 0.16, "armL": 2.4, "armR": 2.4, "mood": "tired" }],
                         up(1.5, "roll", s * (TAU + P), 0, s * TAU, -s * 0.15)).sort((a, b) => a.t - b.t);
    // head first: he wobbles on his head, legs kicking (gag()), topples onto his back and the swing takes him
    // up onto his feet
    case "head": return [{ "t": 0.14, "flip": 0.2, "sq": 1.03, "dip": 0.02, "armL": 2.0, "armR": 2.0, "mood": "surprised" },
                         { "t": 0.4, "flip": Math.PI, "turn": 0.6, "lift": 0, "sq": 0.82, "fwd": 0.1, "armL": 2.9, "armR": 2.9, "ease": "in" },
                         { "t": 0.44, "sq": 0.78 },
                         { "t": 0.54, "sq": 1.08, "lift": 0.04, "roll": 0, "ease": { "lift": "out" } },
                         { "t": 0.64, "sq": 0.94, "lift": 0, "roll": 0.09, "ease": { "lift": "in" } },
                         { "t": 0.8, "sq": 1.01, "roll": -0.07 }, { "t": 0.98, "sq": 1, "roll": 0.05 }, { "t": 1.16, "roll": -0.03 },
                         { "t": 1.35, "flip": Math.PI, "turn": 0.6, "roll": 0, "fwd": 0.1, "mood": "tired" },
                         { "t": 1.5, "flip": Math.PI - 0.1 },
                         { "t": 1.72, "flip": 3 * P - 0.25, "sq": 0.9, "armL": 2.6, "armR": 2.6, "ease": "in" },
                         { "t": 2.0, "flip": TAU + 0.15, "turn": 0.2, "lift": 0, "dip": 0.07, "sq": 0.92, "fwd": 0, "armL": 1.3, "armR": 1.3 },
                         { "t": 2.1, "flip": TAU - 0.05, "dip": 0, "sq": 1.04 },
                         { "t": 2.2, "flip": TAU, "turn": 0, "sq": 1, "armL": 0.45, "armR": 0.45 }];
    // on his back with a big bounce and a small one, stars round his head; up on wobbly legs
    case "dizzy": return [{ "t": 0.15, "flip": -0.16, "sq": 1.03, "armL": 2.2, "armR": 1.6, "mood": "surprised" },
                          { "t": 0.4, "flip": -P, "lift": 0, "sq": 0.82, "legs": 0.3, "fwd": -0.14, "armL": 2.9, "armR": 2.9, "ease": FALLS_IN },
                          { "t": 0.44, "sq": 0.78 },
                          { "t": 0.58, "lift": 0.14, "flip": -1.28, "sq": 1.08, "legs": 0.8, "armL": 3.05, "armR": 3.05, "ease": { "lift": "out" } },
                          { "t": 0.74, "lift": 0, "flip": -P, "sq": 0.88, "mood": "dizzy", "ease": { "lift": "in" } },
                          { "t": 0.82, "lift": 0.035, "sq": 1.04, "legs": 0.5, "ease": { "lift": "out" } },
                          { "t": 0.9, "lift": 0, "sq": 0.96, "ease": { "lift": "in" } },
                          { "t": 1.02, "sq": 1, "legs": 0.15, "armL": 2.5, "armR": 2.5 },
                          { "t": 2.0, "flip": -P, "lift": 0, "sq": 1, "legs": 0.1, "fwd": -0.14, "armL": 2.4, "armR": 2.4, "mood": "dizzy" },
                          { "t": 2.18, "flip": -P, "legs": 0.85, "sq": 0.97, "armL": 3.0, "armR": 3.0 },
                          { "t": 2.42, "flip": 0.14, "roll": 0.1, "legs": 0, "lift": 0, "dip": 0.06, "sq": 0.93, "fwd": 0, "armL": 1.4, "armR": 1.0 },
                          { "t": 2.56, "flip": -0.04, "roll": -0.08, "dip": 0, "sq": 1.03, "armL": 0.9, "armR": 1.3 },
                          { "t": 2.7, "flip": 0, "roll": 0, "sq": 1, "armL": 0.45, "armR": 0.45 }];
    // on his bottom: his feet shoot out from under him, he lands sitting with a small bounce, his arms after;
    // up: he rocks back, pops up off his hands, tucks his legs under and drops onto bent knees
    default: return [{ "t": 0.12, "flip": -0.05, "lift": 0, "legs": 0, "sq": 1.03, "armL": 1.9, "armR": 1.9, "mood": "surprised" },
                     { "t": 0.26, "lift": 0.14, "legs": 0.6, "flip": -0.12 },
                     { "t": 0.4, "lift": 0, "legs": 1, "flip": -0.12, "sq": 0.82, "armL": 1.2, "armR": 1.2, "ease": { "lift": "in" } },
                     { "t": 0.44, "sq": 0.78 },
                     { "t": 0.53, "sq": 1.06, "lift": 0.03, "armL": 1.9, "armR": 1.9, "ease": { "lift": "out" } },
                     { "t": 0.63, "sq": 0.95, "lift": 0, "ease": { "lift": "in" } },
                     { "t": 0.75, "sq": 1.01, "armL": 0.7, "armR": 0.7 }, { "t": 0.86, "sq": 1, "flip": -0.05, "mood": "tired" },
                     { "t": 1.5, "lift": 0, "legs": 1, "flip": -0.05, "sq": 1, "armL": 0.6, "armR": 0.6, "mood": "tired" },
                     { "t": 1.66, "flip": -0.16, "sq": 0.9, "armL": 0.2, "armR": 0.2 },
                     { "t": 1.84, "lift": 0.16, "legs": 0.7, "flip": 0.06, "sq": 1.08, "armL": 2.2, "armR": 2.2, "ease": { "lift": "out" } },
                     { "t": 2.04, "lift": 0, "legs": 0, "dip": 0, "flip": 0.04, "sq": 1.04, "ease": { "lift": "in" } },
                     { "t": 2.1, "dip": 0.07, "sq": 0.86, "armL": 0.8, "armR": 0.8 },
                     { "t": 2.22, "dip": 0, "sq": 1.04, "flip": 0 },
                     { "t": 2.3, "sq": 1, "armL": 0.45, "armR": 0.45 }];
    }
}

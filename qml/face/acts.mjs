// What BMO does on his own or when asked, on top of his pose: the moves drawn by a formula, the gags (the hey
// face, the rizz face, the fart, the dizzy stars) and the falls a hard pull knocks him into.
import { H, LEG } from "./dimensions.mjs";
import { dizzyStars, fartCloud } from "./effects.mjs";
import { smooth } from "./motion.mjs";
import { REAR } from "./poses.mjs";
import { HOME } from "./swap.mjs";
import { putOn, takeOff } from "./sweater.mjs";

// A named move drawn by a formula, u (0 to 1) of the way through it
export function formulaMove(o, act, u) {
    const k = 2 * Math.PI * u;
    if (act === "spin") o.turn += 2 * Math.PI * smooth(u);
    else if (act === "jump") o.bob += 0.14 * Math.abs(Math.sin(2 * k));
    else if (act === "dance") {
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

// s: the side of the pull (1 his left, to the screen's right). Each fall: the hit at 0.4 s,
// lying there, then up again; keys as bmo_act's, the end goes back to rest by itself
// biome-ignore format: tables of keys and data read best as rows
export function fallKeys(kind, s) {
    const P = Math.PI / 2, hit = { "sq": 0.88, "armL": 2.9, "armR": 2.9, "mood": "surprised" };
    const lie = (c, v, more) => [Object.assign({ "t": 0.4, "lift": 0 }, hit, { [c]: v }, more || {}),
                                 { "t": 0.5, "sq": 1.05, "lift": 0.03 }, { "t": 0.62, "sq": 1, "lift": 0 },
                                 Object.assign({ "t": 1.7, "lift": 0, "armL": 2.4, "armR": 2.4, "mood": "tired" }, { [c]: v }, more || {})];
    switch (kind) {
    case "back": return lie("flip", -P).concat([{ "t": 2.3, "flip": 0, "armL": 0.45, "armR": 0.45 }]);
    case "belly": return lie("flip", P).concat([{ "t": 2.3, "flip": 0, "armL": 0.45, "armR": 0.45 }]);
    case "side": return lie("roll", s * P).concat([{ "t": 2.3, "roll": 0, "armL": 0.45, "armR": 0.45 }]);
    // he rolls over once and lands on his side, then rolls up the rest of the way
    case "roll": return [{ "t": 0.25, "roll": s * 2, "lift": 0.12, "mood": "surprised" }, { "t": 0.55, "roll": s * (2 * Math.PI + P), "lift": 0, "sq": 0.9, "armL": 2.9, "armR": 2.9 },
                         { "t": 0.7, "sq": 1 }, { "t": 1.7, "roll": s * (2 * Math.PI + P), "mood": "tired" }, { "t": 2.3, "roll": s * 2 * Math.PI, "armL": 0.45, "armR": 0.45 }];
    // head first, the legs kicking in the air (one after the other: gag()), then a roll forward back onto his feet
    case "head": return [{ "t": 0.4, "flip": Math.PI, "turn": 0.6, "lift": 0, "sq": 0.85, "armL": 2.9, "armR": 2.9, "mood": "surprised" }, { "t": 0.55, "sq": 1 },
                         { "t": 1.35, "flip": Math.PI, "turn": 0.6, "mood": "tired" }, { "t": 2.2, "flip": 2 * Math.PI, "armL": 0.45, "armR": 0.45 }];
    // on his back with a bounce, stars round his head
    case "dizzy": return [Object.assign({ "t": 0.4, "flip": -P, "lift": 0 }, hit), { "t": 0.55, "lift": 0.13, "flip": -1.3, "sq": 1.06 },
                          { "t": 0.72, "lift": 0, "flip": -P, "sq": 0.95, "mood": "dizzy" }, { "t": 0.82, "sq": 1 },
                          { "t": 2.1, "flip": -P, "armL": 2.4, "armR": 2.4, "mood": "dizzy" }, { "t": 2.7, "flip": 0, "armL": 0.45, "armR": 0.45 }];
    // on his bottom, legs out in front, like the show's sitting BMO
    // the legs swing out and back in the air (a small hop each way), never through the box or the ground
    default: return [{ "t": 0.2, "lift": 0.16, "legs": 0.15, "armL": 1.8, "armR": 1.8, "mood": "surprised" },
                     { "t": 0.32, "lift": 0.1, "legs": 1 },
                     { "t": 0.4, "lift": 0, "legs": 1, "flip": -0.12, "sq": 0.84, "armL": 1.4, "armR": 1.4 },
                     { "t": 0.52, "sq": 1.04 }, { "t": 0.64, "sq": 1 }, { "t": 1.6, "lift": 0, "legs": 1, "flip": -0.05, "armL": 0.6, "armR": 0.6, "mood": "tired" },
                     { "t": 1.72, "lift": 0, "sq": 0.9 }, { "t": 1.86, "lift": 0.16, "legs": 1, "sq": 1.06, "flip": 0 },
                     { "t": 1.98, "lift": 0.14, "legs": 0 }, { "t": 2.12, "lift": 0, "sq": 0.92 }, { "t": 2.3, "sq": 1, "armL": 0.45, "armR": 0.45 }];
    }
}

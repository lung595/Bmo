// BMO's poses outside a scene: the idle (breathing, blinking, a wave every 8 s), the dance and the talk the chat
// asks for, his faces (moods, his answers to a click), and moves made of keyframes applied on the idle.
import { D, H, LEG } from "./dimensions.mjs";
import { backOut, lowest, smooth, step, track } from "./motion.mjs";
import { HOME } from "./swap.mjs";

// The faces a mood names: eyes open, wide, half (tired), closed (content), happy; mouth smile, open, o, flat
export const MOODS = {
    happy: { eyes: "happy", mouth: "open" },
    surprised: { eyes: "wide", mouth: "o" },
    tired: { eyes: "half", mouth: "flat" },
    content: { eyes: "closed", mouth: "smile" },
    wink: { wink: true, mouth: "smile" },
    embarrassed: { eyes: "half", mouth: "flat", look: [0.035, -0.015] },
    dizzy: { eyes: "closed", mouth: "o" },
    proud: { eyes: "closed", mouth: "open" },
};

// His answer to a click on a button, or on his body
export const REACTIONS = {
    dpad: { wink: true, mouth: "open" },
    tri: { eyes: "wide", mouth: "o" },
    green: { eyes: "happy", mouth: "open" },
    red: { eyes: "wide", mouth: "open" },
    blue: { eyes: "half", mouth: "flat" },
    pillL: { eyes: "closed", mouth: "smile" },
    pillR: { eyes: "closed", mouth: "smile" },
    body: { blink: true },
};

// A key's numbers and their ranges (as the daemon's, plus the legs and the squash his own moves use)
const KEY_RANGES = {
    turn: [-12.6, 12.6],
    flip: [-12.6, 12.6],
    roll: [-12.6, 12.6],
    lift: [0, 1.5],
    lean: [-1.2, 1.2],
    legs: [0, 1],
    armL: [-0.5, 3.1],
    armR: [-0.5, 3.1],
    sq: [0.7, 1.3],
};
// his middle's height: spinning, flipping and rolling go through it
const CENTRE = LEG + H / 2;
// just off his back's bottom while he shows it (the fart), in the world
export const REAR = [HOME[0], LEG + 0.16, HOME[2] + D / 2 + 0.12];

// The idle at t seconds: breathing, a blink now and then, a wave every 8 s
export function idleAt(t) {
    const beat = (2 * Math.PI * t) / 1.6;
    const o = {
        pos: HOME,
        turn: 0.1 * Math.sin((2 * Math.PI * t) / 7),
        bob: 0.006 * Math.sin(beat),
        // the arms follow the breath a little late
        armL: { a: 0.45 + 0.05 * Math.sin(beat - 0.9), bend: 0.08 * Math.sin(beat - 1.4) },
        armR: { a: 0.45 + 0.05 * Math.sin(beat - 0.6), bend: 0.08 * Math.sin(beat - 1.1) },
        blink: t % 3.7 < 0.17,
        screen: { mouth: "smile" },
    };
    const w = (t % 8) - 2;
    if (w < 0 || w >= 2.9) return o;
    let a = 0.45,
        bend = 0,
        tilt = 0;
    if (w < 0.25) {
        // anticipation: the arm and the body dip first, and the arm stays down for the swing
        a = 0.45 - 0.15 * Math.sin((Math.PI * w) / 0.5);
        o.bob -= 0.012 * Math.sin((Math.PI * w) / 0.25);
    } else if (w < 0.6) {
        // up with an overshoot, the forearm trailing: it bends back as the arm leaves, then catches up
        // (the swing itself starts from rest: backOut alone leaves at full speed)
        const u = (w - 0.25) / 0.35;
        a = 0.3 + 2.0 * backOut(u * u * (2 - u));
        bend = -0.7 * (1 - u) * Math.min(1, u / 0.2);
    } else if (w < 2.3) {
        // the wave: the hand swings at the wrist, the forearm follows late; it swells from the raised arm and dies
        // back into it, so each part joins the next with no jump
        const k = 2 * Math.PI * 2.4 * (w - 0.6),
            swell = smooth(Math.min(1, (w - 0.6) / 0.2, (2.3 - w) / 0.2));
        a = 2.3 + 0.06 * swell * Math.sin(k - 0.5);
        bend = 0.22 * swell * Math.sin(k - 0.9);
        tilt = 0.45 * swell * Math.sin(k);
    } else {
        // down, settling past the rest pose
        const u = (w - 2.3) / 0.6;
        a = 2.3 - 1.85 * smooth(Math.min(1, u * 1.15)) + 0.05 * Math.sin(Math.PI * u);
        bend = 0.4 * Math.sin(Math.PI * u);
    }
    // out of the breathing arm and back into it
    const k = smooth(Math.min(1, w / 0.25, (2.9 - w) / 0.3)),
        rest = o.armR;
    o.armR = { a: rest.a + (a - rest.a) * k, bend: rest.bend + (bend - rest.bend) * k, tilt: tilt };
    o.screen.mouth = w > 0.3 && w < 2.5 ? "open" : "smile";
    o.turn -= 0.12 * Math.sin((Math.PI * w) / 2.9);
    return o;
}

// He dances on the spot while he works
export function dance(o, t) {
    const k = (2 * Math.PI * t) / 1.2;
    o.turn += 0.22 * Math.sin(k);
    o.bob += 0.018 * Math.abs(Math.sin(k));
    o.armL = { a: 1.5 + 0.45 * Math.sin(k), bend: 0.35 * Math.sin(k - 0.8) };
    o.armR = { a: 1.5 - 0.45 * Math.sin(k), bend: -0.35 * Math.sin(k - 0.8) };
    o.screen.eyes = "happy";
}

// In front of a video: he sits on the ground facing us, legs out, like the show's sitting BMO (the fall's sit
// without the fall). w: 0 standing, 1 seated; the legs swing out during a little hop
export function sit(o, w) {
    const s = smooth(Math.min(1, w)),
        hop = Math.sin(Math.PI * Math.min(1, w * 1.15));
    // seated, the idle's sway and the wave's turn are left out: he faces us whenever he sat down
    o.turn = (o.turn || 0) * (1 - s) - 0.45 * s;
    o.legs = s;
    o.flip = -0.06 * s;
    o.fc = CENTRE;
    o.pv = [CENTRE - 0.5, 0];
    o.armL = { a: 0.45 + 0.2 * s + 0.6 * hop, bend: 0.15 };
    o.armR = { a: 0.45 + 0.2 * s + 0.6 * hop, bend: 0.15 };
    o.bob = 0;
    delete o.dance;
    o.pos = [HOME[0], 0, HOME[2]];
    o.pos[1] = 0.12 * hop - lowest(o);
    o.shadow = s;
}

// A move started in his seat: its first moments blend from the seated pose s (k: 1 seated, 0 the move), so he
// rises into it instead of snapping up: w how far into his seat he was, u how far into the rise (0 to 1)
export function rise(o, s, w, u) {
    const k = w * (1 - smooth(Math.max(0, Math.min(1, u))));
    if (k <= 0.001) return;
    const mix = (a, b) => a + (b - a) * k;
    for (const c of ["turn", "flip", "roll", "lean", "legs", "bob"]) o[c] = mix(o[c] || 0, s[c] || 0);
    o.sq = mix(o.sq || 1, s.sq || 1);
    for (const c of ["armL", "armR"])
        o[c] = Object.assign({}, o[c], { a: mix(o[c]?.a ?? 0.45, s[c].a), bend: mix(o[c]?.bend || 0, s[c].bend || 0) });
    o.pos = [mix(o.pos[0], s.pos[0]), mix(o.pos[1], s.pos[1]), mix(o.pos[2], s.pos[2])];
    // never into the ground
    o.pos[1] -= Math.min(0, lowest(o));
    o.shadow = mix(o.shadow ?? 1, s.shadow ?? 1);
}

// The mouth moves while he answers
export function talk(o, t) {
    o.screen.mouth = Math.floor(t * 7) % 2 ? "open" : "smile";
}

// Keys to tracks for track(), checked again here: a bad message never breaks the drawing.
// At most 24 keys, t finite, increasing and at most 8 s, values clamped; null when none is left. own: his own
// moves (a named move done several times in a row), longer and turning further than a message may ask
export function tracksOf(keys, own) {
    if (!Array.isArray(keys)) return null;
    const ks = [];
    let last = -1;
    for (const k of own ? keys : keys.slice(0, 24))
        if (k && typeof k.t === "number" && k.t >= 0 && k.t > last && (own || k.t <= 8)) {
            ks.push(k);
            last = k.t;
        }
    if (!ks.length) return null;
    const len = last + 0.5,
        tr = { len: len, mood: [[0, ""]].concat(ks.filter((k) => MOODS[k.mood]).map((k) => [k.t, k.mood])) };
    for (const c in KEY_RANGES) {
        const r = own && KEY_RANGES[c][1] > 12 ? [-Infinity, Infinity] : KEY_RANGES[c],
            rest = c === "sq" ? 1 : c[0] === "a" ? 0.45 : 0;
        const pts = ks.filter((k) => Number.isFinite(k[c])).map((k) => [k.t, Math.max(r[0], Math.min(r[1], k[c]))]);
        if (!pts.length) continue;
        const end = KEY_RANGES[c][1] > 12 ? 2 * Math.PI * Math.round(pts[pts.length - 1][1] / (2 * Math.PI)) : rest;
        tr[c] = (pts[0][0] > 0 ? [[0, rest]] : []).concat(pts, [[len, end]]);
    }
    return tr;
}

// A move made of keyframes (bmo_act's keys, or one of moves.mjs): t in seconds from the start, turn, flip
// (forward > 0), roll (his top to his left > 0) and lean in radians, lift (the gap under his lowest point, in
// body heights), armL/armR (raise angles), mood; each optional. Spinning, flipping and rolling go through his
// middle; the drawing blends the keys and he comes back to rest (the nearest full turn) half a second after
// the last one. This puts the move's tracks K at x seconds on the idle pose o.
export function keyPose(o, K, x) {
    const at = (c, d) => (K[c] ? track(K[c], x) : d);
    o.turn += at("turn", 0);
    o.flip = at("flip", 0);
    o.roll = at("roll", 0);
    o.lean = at("lean", 0);
    o.sq = at("sq", 1);
    o.legs = at("legs", 0);
    o.fc = CENTRE;
    o.pv = [CENTRE - 0.5, 0];
    if (K.armL) o.armL = { a: at("armL"), bend: 0.15 };
    if (K.armR) o.armR = { a: at("armR"), bend: 0.15 };
    Object.assign(o.screen, MOODS[step(K.mood, x)] || {});
    o.pos = [o.pos[0], 0, o.pos[2]];
    o.pos[1] = at("lift", 0) - lowest(o);
    // his shadow comes in and goes with the move
    o.shadow = smooth(Math.min(1, x / 0.25, (K.len - x) / 0.25));
}

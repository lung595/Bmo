// The moves BMO knows by name. Some are drawn by a formula over their length (acts.mjs); the others are
// keyframes, played like bmo_act's own keys (poses.mjs). In Spider-Verse the big ones are held a moment at
// their peak as a comic freeze frame.

// Seconds a move lasts when it is not made of keys
export const ACT_LENGTHS = { spin: 1.6, jump: 1.2, dance: 3.0, wave: 1.6, nod: 1.2, shake: 1.2, "": 1.5 };

// The named moves made of keyframes (keys as bmo_act's: t, turn, flip, roll, lift, lean, legs, armL, armR, sq, mood)
// biome-ignore format: tables of keys and data read best as rows
export const KEY_MOVES = {
    "backflip": [{ "t": 0.3, "sq": 0.8, "lift": 0, "flip": 0.12, "armL": 0.1, "armR": 0.1 },
                 { "t": 0.45, "sq": 1.12, "lift": 0.15, "flip": -0.3, "armL": 2.8, "armR": 2.8, "mood": "happy" },
                 { "t": 0.75, "sq": 1, "lift": 0.25, "flip": -3.1, "armL": 2.2, "armR": 2.2 },
                 { "t": 1.05, "lift": 0.15, "flip": -5.6 },
                 { "t": 1.25, "lift": 0, "flip": -6.28, "sq": 1 },
                 { "t": 1.35, "sq": 0.82, "armL": 1.3, "armR": 1.3 },
                 { "t": 1.6, "sq": 1.04 }],
    "frontflip": [{ "t": 0.3, "sq": 0.8, "lift": 0, "flip": -0.12, "armL": 2.4, "armR": 2.4 },
                  { "t": 0.45, "sq": 1.12, "lift": 0.15, "flip": 0.3, "armL": 0.3, "armR": 0.3, "mood": "surprised" },
                  { "t": 0.75, "sq": 1, "lift": 0.25, "flip": 3.1 },
                  { "t": 1.05, "lift": 0.15, "flip": 5.6, "mood": "happy" },
                  { "t": 1.25, "lift": 0, "flip": 6.28, "sq": 1, "armL": 1.6, "armR": 1.6 },
                  { "t": 1.35, "sq": 0.82 },
                  { "t": 1.6, "sq": 1.04 }],
    "cartwheel": [{ "t": 0.25, "roll": -0.15, "sq": 0.9, "armL": 1.2, "armR": 1.2 },
                  { "t": 0.45, "roll": 0.6, "sq": 1, "armL": 2.7, "armR": 2.7, "lift": 0.04, "mood": "happy" },
                  { "t": 0.8, "roll": 3.14, "lift": 0.1 },
                  { "t": 1.15, "roll": 5.6, "lift": 0.04 },
                  { "t": 1.35, "roll": 6.28, "lift": 0, "sq": 0.86 },
                  { "t": 1.55, "sq": 1.03, "armL": 2.3, "armR": 2.3 }],
    "bow": [{ "t": 0.25, "lean": -0.06 },
            { "t": 0.7, "lean": 0.65, "armL": 0.15, "armR": 0.15, "mood": "content" },
            { "t": 1.5, "lean": 0.68 },
            { "t": 1.9, "lean": -0.05, "mood": "happy" },
            { "t": 2.1, "lean": 0 }],
    "shrug": [{ "t": 0.2, "sq": 0.95 },
              { "t": 0.4, "sq": 1.06, "armL": 1.4, "armR": 1.4, "roll": 0.08, "mood": "tired" },
              { "t": 1.1, "sq": 1.06, "armL": 1.45, "armR": 1.45, "roll": 0.1 },
              { "t": 1.4, "sq": 0.97 }],
    "sleep": [{ "t": 0.4, "lean": 0.05, "mood": "tired" },
              { "t": 1.0, "lean": 0.22, "armL": 0.15, "armR": 0.15, "sq": 0.97, "mood": "content" },
              { "t": 1.8, "lean": 0.18, "sq": 1.02 }, { "t": 2.6, "lean": 0.25, "sq": 0.96 },
              { "t": 3.4, "lean": 0.18, "sq": 1.02 }, { "t": 4.2, "lean": 0.26, "sq": 0.96 },
              { "t": 4.6, "lean": 0.27 },
              { "t": 4.85, "lean": -0.08, "sq": 1.06, "armL": 0.9, "armR": 0.9, "mood": "surprised" },
              { "t": 5.2, "lean": 0, "sq": 1, "mood": "happy" }],
    "look_around": [{ "t": 0.4, "turn": -0.8, "lean": -0.06 }, { "t": 1.0, "turn": -0.85 },
                    { "t": 1.6, "turn": 0.8, "lean": 0.06 }, { "t": 2.2, "turn": 0.85, "mood": "surprised" },
                    { "t": 2.7, "turn": 0, "lean": 0, "mood": "happy" }],
    // turns his back, wiggles, lets one go (the cloud: fartCloud), turns back embarrassed, then proud
    "fart": [{ "t": 0.45, "turn": 2.24, "armL": 0.3, "armR": 0.3 },
             { "t": 0.6, "roll": 0.1 }, { "t": 0.72, "roll": -0.1 }, { "t": 0.84, "roll": 0.1 }, { "t": 0.96, "roll": -0.08 },
             { "t": 1.05, "roll": 0, "sq": 0.92 }, { "t": 1.15, "sq": 1.07, "lean": -0.12 }, { "t": 1.35, "sq": 1, "lean": 0 },
             { "t": 1.9, "turn": 2.24 }, { "t": 2.3, "turn": 0, "mood": "embarrassed", "armL": 0.3, "armR": 0.3 },
             { "t": 2.9, "lean": 0, "sq": 1, "armL": 0.3, "armR": 0.3 },
             { "t": 3.1, "lean": -0.12, "sq": 1.05, "armL": 0.9, "armR": 0.9, "mood": "proud" }, { "t": 3.7, "lean": -0.1 }],
    // the hey face: he turns to the viewer, his head tilts a little (the face itself: acts.mjs)
    "hey": [{ "t": 0.3, "turn": -0.9 }, { "t": 0.6, "roll": 0 }, { "t": 0.9, "roll": 0.09 }, { "t": 1.9, "turn": -0.9, "roll": 0.07 }],
    // the rizz face: he pivots from his 3/4 view to face the viewer, almost front-on (0.1 short of the camera's yaw,
    // projection.mjs, so the idle's sway never shows his other side), and leans back, cool, his top cocked to his
    // own right, the screen's left (about 4°; the face itself: acts.mjs)
    "rizz": [{ "t": 0.25, "turn": -0.32 }, { "t": 0.55, "roll": 0, "lean": 0 }, { "t": 0.8, "roll": 0.07, "lean": -0.06 },
             { "t": 2.1, "turn": -0.32, "roll": 0.06, "lean": -0.05 }],
    // the winter sweater put on (sweater.mjs's putOn draws it): hugging himself, cold; he looks up, it lands (bonk),
    // he wriggles, pulls it down leaning back, one last tug and he pops out of it, cosy
    "sweater": [{ "t": 0.12, "armL": 0.1, "armR": 0.1, "sq": 0.97 }, { "t": 0.46, "armL": 0.1, "armR": 0.1, "sq": 0.97 },
                { "t": 0.64, "armL": 0.8, "armR": 0.8, "sq": 1.03 }, { "t": 0.74, "sq": 0.84 },
                { "t": 0.84, "sq": 1.04, "armL": 2.4, "armR": 1.3, "roll": 0.08 },
                { "t": 0.98, "roll": -0.09, "turn": 0.18, "armL": 1.3, "armR": 2.5, "lift": 0.03 },
                { "t": 1.12, "roll": 0.08, "turn": -0.16, "armL": 2.4, "armR": 1.3, "lift": 0 },
                { "t": 1.26, "roll": 0, "turn": 0, "armL": 1.2, "armR": 1.2, "sq": 1 },
                { "t": 1.5, "sq": 0.93, "lean": -0.06 }, { "t": 1.62, "sq": 0.96, "lean": -0.03 }, { "t": 1.76, "sq": 0.88, "lean": -0.08 },
                { "t": 1.88, "sq": 1.1, "lift": 0.06, "lean": 0, "armL": 0.6, "armR": 0.6, "mood": "happy" },
                { "t": 2.0, "sq": 0.95, "lift": 0 }, { "t": 2.12, "sq": 1 },
                { "t": 2.34, "turn": -0.15, "armL": 1.0, "armR": 1.0, "mood": "content" }, { "t": 2.56, "turn": 0.12 },
                { "t": 2.76, "turn": 0, "armL": 0.6, "armR": 0.6 }],
    // the winter sweater taken off and put away, the first time he shows after February (sweater.mjs's takeOff draws
    // it): he looks down at it, pulls it up straining, wriggles under it, it pops off, he catches it folded, puts it
    // away behind his back with a turn, done
    "sweaterOff": [{ "t": 0.25, "lean": 0.05, "sq": 0.97 }, { "t": 0.6, "lean": -0.05, "sq": 1.04 },
                   { "t": 0.85, "lean": 0, "sq": 1, "armL": 2.4, "armR": 1.3, "roll": 0.08 },
                   { "t": 1.0, "roll": -0.09, "turn": 0.18, "armL": 1.3, "armR": 2.5 },
                   { "t": 1.15, "roll": 0.08, "turn": -0.16, "armL": 2.4, "armR": 1.3 },
                   { "t": 1.3, "roll": 0, "turn": 0, "armL": 1.2, "armR": 1.2, "sq": 0.9 },
                   { "t": 1.45, "sq": 1.08, "lift": 0.05, "armL": 2.6, "armR": 2.6 },
                   { "t": 1.7, "sq": 0.94, "lift": 0, "mood": "happy" }, { "t": 1.85, "sq": 1 },
                   { "t": 2.25, "turn": 0 }, { "t": 2.6, "turn": -0.4 },
                   { "t": 2.9, "turn": 0, "armL": 0.6, "armR": 0.6, "mood": "content" }, { "t": 3.05, "sq": 0.96 },
                   { "t": 3.2, "sq": 1 }],
    "celebrate": [{ "t": 0.2, "sq": 0.82, "lift": 0, "armL": 0.3, "armR": 0.3, "mood": "happy" },
                  { "t": 0.4, "sq": 1.12, "lift": 0.15, "armL": 2.9, "armR": 2.9 },
                  { "t": 0.6, "sq": 1, "lift": 0.2, "turn": 3.14 },
                  { "t": 0.8, "lift": 0.05, "turn": 6.28 },
                  { "t": 0.9, "lift": 0, "sq": 0.82 },
                  { "t": 1.05, "sq": 1.08, "lift": 0.12, "armL": 2.5, "armR": 3.0 },
                  { "t": 1.25, "lift": 0, "sq": 0.9 },
                  { "t": 1.5, "sq": 1, "armL": 2.8, "armR": 2.6 },
                  { "t": 2.0, "armL": 2.5, "armR": 2.9 }]
};

// Spider-Verse: a big move is held a moment at its peak as a freeze frame with its word (at: seconds into the
// move, len: the hold, bg and word as in the swap's moments; inTime: the seconds of the move's own clock the hold
// takes up, so the move goes on under it and the hold adds only what it lasts beyond them)
// biome-ignore format: tables of keys and data read best as rows
export const ACT_MOMENTS = {
    "backflip": { "at": 0.75, "len": 0.8, "bg": ["#ff5fae", "#f0328c", "#c9207a", "#ffe9f4"], "word": ["FLIP !", 160, 318, 48, -0.06, "#ffe23d"] },
    "frontflip": { "at": 0.75, "len": 0.8, "bg": ["#2a33b8", "#3d55e0", "#22d4e8", "#fffbe6"], "word": ["FLIP !", 160, 318, 48, 0.06, "#ff2e6e"] },
    "cartwheel": { "at": 0.8, "len": 0.8, "bg": ["#ffd23f", "#ffab1f", "#ff7a2a", "#fff7cf"], "word": ["WHOOSH !", 160, 318, 36, -0.06, "#22e0ee"] },
    "celebrate": { "at": 1.05, "len": 0.8, "bg": ["#ff5fae", "#f0328c", "#c9207a", "#ffe9f4"], "word": ["YAY !", 160, 318, 52, -0.08, "#ffe23d"] },
    "jump": { "at": 0.15, "len": 0.6, "bg": ["#2a33b8", "#3d55e0", "#22d4e8", "#fffbe6"], "word": ["BOING !", 160, 318, 46, -0.07, "#ffe23d"] },
    // the mouth opens on "hey": the page turns pink and HEY ! bursts out
    "hey": { "at": 1.35, "len": 0.9, "bg": ["#ff5fae", "#f0328c", "#c9207a", "#ffe9f4"], "word": ["HEY !", 160, 318, 52, -0.07, "#ffe23d"] },
    // the rizz face lands: a velvet page, his line in a bubble (Face.qml writes the line of the moment in); held
    // until about a second after his line (assets/voice/rizz.wav, said from 0.7 s: test/qml/moves.test.ts), over
    // 1.2 s of the move's own clock
    "rizz": { "at": 0.8, "len": 2, "hold": 2.3, "inTime": 1.2, "bg": ["#5a2a9c", "#7d47d6", "#ff5fae", "#ffe9f4"], "say": [1, "T'ES EN MANQUE HEIN !", 160, 21, [174, 58]] },
    // it pops into place: a Christmas page, and he says so
    "sweater": { "at": 1.92, "len": 1.2, "bg": ["#d93a3a", "#bd2a0e", "#2a9a14", "#fff7cf"], "word": ["COZY !", 160, 318, 50, -0.07, "#fffbe6"], "say": [6, "BMO IS SO WARM!", 160, 22, [178, 62]] },
    "fart": { "at": 1.3, "len": 0.8, "bg": ["#b8f03a", "#8ad62e", "#4fae3a", "#f6ffdc"], "word": ["PFFRT !", 160, 318, 42, -0.07, "#fff27a"] },
    "surprised": { "at": 0.15, "len": 0.6, "bg": ["#3b1a6b", "#5a2a9c", "#7d47d6", "#ffd23f"], "word": ["WHOA !", 160, 318, 48, 0.06, "#fffbe6"] }
};

// Spider-Verse: a move made of keys gets its freeze frame too, at the key that turns him the most (a flip, a
// cartwheel) or lifts him the highest; small moves get none
export function keyMoment(keys) {
    let best = null,
        score = 0;
    for (const k of keys) {
        const f = Math.abs(+k.flip || 0),
            r = Math.abs(+k.roll || 0),
            l = +k.lift || 0;
        const s = Math.max(f, r, l * 6);
        if (s > score) {
            score = s;
            best = f >= r && f >= l * 6 ? "frontflip" : r >= l * 6 ? "cartwheel" : "jump";
            best = Object.assign({}, ACT_MOMENTS[best], { at: Math.max(0.1, +k.t || 0) });
        }
    }
    return score >= 2 ? best : null;
}

// bmo_act's times: a named move done again and again, at most MAX_TIMES; from DIZZY_FROM on he ends dizzy
export const MAX_TIMES = 5;
export const DIZZY_FROM = 3;

// A move of keys done n times in a row: each one starts where the one before landed, a flip going on from its
// full turn, so he never stops at rest between them
export function repeatKeys(keys, n) {
    const len = keys[keys.length - 1].t,
        out = [],
        turns = {};
    for (const c of ["turn", "flip", "roll"]) {
        const v =
            keys
                .filter((k) => Number.isFinite(k[c]))
                .map((k) => k[c])
                .pop() || 0;
        turns[c] = Math.abs(v) > 3 ? 2 * Math.PI * Math.round(v / (2 * Math.PI)) : 0;
    }
    for (let i = 0; i < n; i++)
        for (const k of keys) {
            const c = Object.assign({}, k, { t: k.t + i * len });
            for (const r in turns) if (Number.isFinite(k[r])) c[r] = k[r] + i * turns[r];
            out.push(c);
        }
    return out;
}

// The battery swap in Spider-Verse: when it goes out of focus, glitches, which moments freeze as comic
// pages (their close-ups, words and bubbles), the narration boxes and the panels the page is cut into.
import { D, H, LEG } from "./dimensions.mjs";
import { hash3 } from "./geometry.mjs";
import { bodyXf } from "./projection.mjs";
import { COM, handPt, IMPACT, SWAP_LENGTH, T_DIE, T_ON } from "./swap.mjs";

// the leap is drawn on ones (24 drawings a second) between these times
var ONES = [8.56, 9.36];
// how far out of focus he is, 0 to 1: tired at the start, sharp when he notices, lost with the power
// biome-ignore format: tables of keys and data read best as rows
var FOCUS = [[0, 0, "lin"], [0.2, 0, "lin"], [0.5, 0.7, "lin"], [0.8, 0.7, "lin"], [0.88, 0, "lin"], [T_DIE - 0.02, 0, "lin"], [T_DIE + 0.03, 1, "lin"],
             [IMPACT + 0.1, 0.55, "lin"], [T_ON, 0.55, "lin"], [8.2, 1, "lin"], [8.33, 0, "lin"], [10, 0]];
// glitch bursts: [from, to, strength, share of the 1/24 s frames left clean]
// biome-ignore format: tables of keys and data read best as rows
var GLITCH = [[T_DIE, T_DIE + 0.21, 1, 0.12], [6.6, 6.69, 0.8, 0], [7.3, 7.43, 0.6, 0.25], [7.74, 7.83, 0.6, 0], [8.04, 8.13, 0.5, 0]];

// narration boxes: [from, to, text, x, y on the sheet, turn, 1: x is the right edge]
// biome-ignore format: tables of keys and data read best as rows
var CAPS = [[0.1, 0.74, "BATTERY: 20%", 9, 10, -0.03, 0], [T_DIE, 7.2, "BATTERY: 0%", 9, 10, 0.025, 0], [9.38, 9.86, "BATTERY: 100%", 311, 324, -0.03, 1]];
// panels, in sheet pixels, clockwise: the whole page, and the page cut in two when the power dies. The paper shows
// around them as a white gutter (print.mjs)
var PAGE = [
    [8, 8],
    [312, 8],
    [312, 352],
    [8, 352],
];
var CUT_A = [
        [8, 8],
        [312, 8],
        [312, 220],
        [8, 142],
    ],
    CUT_B = [
        [8, 154],
        [312, 232],
        [312, 352],
        [8, 352],
    ];

// What a close-up panel looks at
var HAND = function (o) {
    return handPt(o.armR);
};
var EYES = function (o) {
    return bodyXf(o).pt([-0.02, LEG + (o.bob || 0) + H / 2 + 0.22, D / 2]);
};
var CELLS = function (o) {
    return bodyXf(o).pt([0, LEG + (o.bob || 0) + 0.46, -D / 2]);
};
var WIDE = function (o) {
    return bodyXf(o).pt(COM);
};
var THROWN = function (o) {
    var p = (o.props || []).filter(function (q) {
        return q.p && q.far !== undefined;
    })[0];
    return p ? p.p : handPt(o.armR);
};
var YEL = ["#ffd23f", "#ff8a1f"],
    PNK = ["#ff5fae", "#e0307f"],
    VIO = ["#6a3fc0", "#8a5fe0"];
// The comic moments: the action is held at t for len seconds, as a freeze frame.
// bg: the page behind him (ground, rays, dots, blast); word: the onomatopoeia [text,
// x, y of its middle on the sheet, height, turn, colour]; insets: close-up panels that
// pop in at their drawing (at, in twelfths of a second), each a quad on the sheet, what it
// looks at, a zoom, and the camera (face: the box's side looked at, with turn and tilt
// away from it; none: the scene's camera); say: a bubble [at, text, x, y, the tail's tip]
// biome-ignore format: tables of keys and data read best as rows
var MOMENTS = [
    // the catch
    { t: 19 / 12 + 0.004, len: 1.5, bg: ["#ffd23f", "#ffab1f", "#ff7a2a", "#fff7cf"], word: ["CATCH !", 160, 40, 50, -0.06, "#ff2e6e"],
      insets: [{ at: 4, poly: [[7, 229], [93, 224], [97, 349], [10, 352]], look: HAND, zoom: 1.55, bg: PNK },
               { at: 7, poly: [[224, 268], [314, 262], [316, 338], [227, 342]], look: EYES, zoom: 1.6, bg: VIO }],
      say: [8, "GOT 'EM!", 264, 250, [256, 286]] },
    // the throw
    { t: 71 / 12 + 0.004, len: 1.5, bg: ["#ff5fae", "#f0328c", "#c9207a", "#ffe9f4"], word: ["ZOOM !", 200, 318, 50, -0.1, "#22e0ee"],
      insets: [{ at: 4, poly: [[6, 150], [84, 146], [86, 262], [8, 266]], look: THROWN, zoom: 1.5, bg: YEL },
               { at: 7, poly: [[230, 8], [314, 6], [316, 84], [232, 88]], look: EYES, zoom: 1.6, bg: VIO, face: [0, 0, 1], turn: 0.35, tilt: 0.2 }],
      say: [8, "EMPTY!", 194, 26, [240, 44]] },
    // the power dies: a short hold, with the page cut in two
    { t: 77 / 12 + 0.004, len: 0.6 },
    // the fall onto the batteries
    { t: 83 / 12 + 0.004, len: 1.5, bg: ["#3b1a6b", "#5a2a9c", "#7d47d6", "#ffd23f"], word: ["CLICK !", 222, 46, 44, 0.08, "#fffbe6"],
      insets: [{ at: 4, poly: [[196, 246], [314, 240], [316, 352], [200, 354]], look: CELLS, zoom: 1.2, bg: ["#ff3355", "#ff7a45"], cam: [2.6, -0.95], bare: true },
               { at: 7, poly: [[6, 262], [92, 258], [95, 352], [8, 354]], look: WIDE, zoom: 0.42, bg: PNK }] },
    // the leap
    { t: 211 / 24 + 0.004, len: 1.5, bg: ["#2a33b8", "#3d55e0", "#22d4e8", "#fffbe6"], word: ["BOING !", 165, 316, 50, -0.07, "#ffe23d"],
      insets: [{ at: 4, poly: [[5, 160], [82, 156], [84, 226], [7, 230]], look: EYES, zoom: 1.5, bg: PNK, face: [0, 0, 1], turn: 0.35, tilt: 0.2 },
               { at: 7, poly: [[248, 176], [315, 172], [316, 262], [250, 266]], look: CELLS, zoom: 1.05, bg: YEL, face: [0, 0, -1], turn: 0.3, tilt: 0.2 }],
      say: [8, "FULL!", 50, 132, [42, 164]] }
];
// How fast a held moment plays: its drawings, close-ups and bubbles come this much sooner
var COMIC_PACE = 1.25;
// A moment stays on screen until a short beat after its last close-up or bubble pops in; one with only
// a word (a move's, a fall's) holds at most a short beat too. Its len is the longest it may hold; a moment
// that knows its own length on screen (the dance's, cut on the beat) gives it as hold, in seconds
var COMIC_TAIL = 0.35,
    COMIC_BARE = 0.5;
function holdTime(mo) {
    if (mo.hold > 0) return mo.hold;
    var last = (mo.insets || []).reduce(
        function (m, i) {
            return Math.max(m, i.at);
        },
        mo.say ? mo.say[0] : 0,
    );
    var most = mo.len / COMIC_PACE;
    return Math.min(most, last ? last / 12 / COMIC_PACE + COMIC_TAIL : COMIC_BARE);
}
var COMIC_LENGTH = MOMENTS.reduce(function (sum, mo) {
    return sum + holdTime(mo);
}, SWAP_LENGTH);
// The comic scene's clock to the action's: a is the action's time, fz the moment held
// (-1: none), u the seconds into it, at the comic pace
function comicTime(x) {
    for (var i = 0; i < MOMENTS.length; i++) {
        var mo = MOMENTS[i];
        if (x < mo.t) break;
        if (x < mo.t + holdTime(mo)) return { a: mo.t, fz: i, u: (x - mo.t) * COMIC_PACE };
        x -= holdTime(mo);
    }
    return { a: x, fz: -1, u: 0 };
}
// The other way: the scene's clock for the action at a, u seconds (at the comic pace) into its
// moment when one is held there (for tests and tools)
function sceneTime(a, u) {
    var x = a + (u || 0) / COMIC_PACE;
    MOMENTS.forEach(function (mo) {
        if (mo.t < a) x += holdTime(mo);
    });
    return x;
}

// u: the seconds a moment has been held, so the glitch goes on while the action waits
function glitchAt(t, u) {
    for (var i = 0; i < GLITCH.length; i++) {
        var b = GLITCH[i];
        if (t >= b[0] && t < b[1]) {
            var n = Math.floor((t + u) * 24 + 1e-6),
                h = hash3(n, 5.5, 1.1, 0.3);
            return h[0] < b[3] ? null : { n: n, amp: b[2], h: h[1] };
        }
    }
    return null;
}

export {
    CAPS,
    COMIC_LENGTH,
    COMIC_PACE,
    CUT_A,
    CUT_B,
    comicTime,
    FOCUS,
    glitchAt,
    holdTime,
    MOMENTS,
    ONES,
    PAGE,
    sceneTime,
};

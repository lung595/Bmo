// The battery swap, 10 s. A pose is a function of the time alone, so any frame can be
// drawn on its own: keyed tracks through clamped cubic splines (slow in and out at each
// extreme, no overshoot between keys), a walk on planted feet, arms that follow late,
// and limp arms that hang from their sockets when the power is out.
import { ARM_Y, D, H, LEG, SLOTS, W } from "./dimensions.mjs";
import { a3, clamp, lerp, m3, mix3, n3, s3, sstep } from "./geometry.mjs";
import { idleArm, smooth, step, track } from "./motion.mjs";
import { bodyXf } from "./projection.mjs";

var PI = Math.PI,
    SWAP_LENGTH = 10;

// The stage. He stands at HOME, walks DW along FW, lays the batteries down ahead of
// him, hops HB back as he turns, and falls on his back onto them.
var HOME = [-0.05, 0, -0.3],
    TW = -0.15,
    TB = TW + PI,
    DW = 0.5,
    HB = 0.5;
var FW = [Math.sin(TW), 0, Math.cos(TW)],
    EX_W = [Math.cos(TW), 0, -Math.sin(TW)];
var P_LAY = a3(HOME, m3(FW, DW)),
    P_FALL = a3(HOME, m3(FW, DW - HB)),
    P_END = a3(P_FALL, m3(FW, 0.42));
// Tipping back he turns on his heels until the box's bottom edge touches the ground
// (at PHI_C), then on that edge
var PHI_C = Math.atan2(LEG, D / 2),
    TIP_PV = [LEG, -D / 2];
var TIP_SHIFT = [-LEG, D / 2 - (LEG * Math.sin(PHI_C) + (D / 2) * Math.cos(PHI_C))];
var LIE = bodyXf({ pos: P_FALL, turn: TB, lean: -PI / 2, pv: TIP_PV, shift: TIP_SHIFT });
var COM = [0, LEG + H / 2, 0],
    C_LIE = LIE.pt(COM),
    C_END = a3(P_END, COM);
// Where the compartment's two places are on the ground once he lies there is where
// the new batteries must wait
var SPOT = SLOTS.map(LIE.pt),
    SPOT_AX = LIE.dir([1, 0, 0]);

// The clock. Sides are 1 (his right arm, +x) and -1.
var T_CATCH = { 1: 1.42, "-1": 1.52 },
    FALL = 0.75;
var WALK0 = 1.84,
    STEP = 0.26,
    WALK1 = WALK0 + 4 * STEP;
var T_LAY = { 1: 3.2, "-1": 3.3 };
var HOP0 = 3.82,
    HOP1 = 4.08,
    T_GRIP = 4.42,
    T_OPEN = 4.66;
var T_GRAB = { 1: 4.98, "-1": 5.05 },
    T_REL = { 1: 5.86, "-1": 5.93 };
// In winter his sweater's back lifts off the hatch as he reaches for it, and falls back once he has jumped up
export function sweaterLift(t) {
    return smooth(clamp((t - (T_GRIP - 0.34)) / 0.3, 0, 1)) * (1 - smooth(clamp((t - JUMP1) / 0.25, 0, 1)));
}
var T_DIE = 6.3,
    TIP0 = 6.44,
    IMPACT = 6.8,
    T_ON = 8.0,
    JUMP0 = 8.72,
    JUMP1 = 9.08;

// biome-ignore format: tables of keys and data read best as rows
var K = {
    turn: [[0, 0], [1.72, 0], [1.84, 0.06], [2.12, TW], [3.6, TW], [3.8, TW - 0.32], [4.07, TB + 0.22], [4.21, TB - 0.06], [4.34, TB],
           [9.22, TB], [9.34, TB + 0.26], [9.58, -0.13], [9.74, 0.035], [9.88, 0], [10, 0]],
    lean: [[0, 0], [0.4, 0.12], [0.8, 0.12], [0.88, 0.15], [1.02, -0.14], [1.4, -0.12], [1.56, -0.03], [1.72, 0], [1.95, 0.07], [2.8, 0.07],
           [2.92, 0.04], [3.2, 0.55], [3.36, 0.55], [3.56, -0.06], [3.68, 0.02], [3.8, 0.13], [3.95, -0.1], [4.12, 0.12], [4.3, 0],
           [4.4, 0], [4.52, -0.04], [4.66, 0.02], [4.9, 0.03], [5.02, 0.06], [5.16, -0.09], [5.36, 0.02], [5.6, 0], [5.8, -0.07], [5.92, 0.1],
           [6.15, 0], [T_DIE, 0], [6.37, 0.035], [TIP0, 0]],
    lean2: [[JUMP1, 0], [9.16, 0.1], [9.3, -0.03], [9.42, 0.02], [9.6, -0.04], [9.76, 0.01], [9.9, 0], [10, 0]],
    sq: [[0, 1], [0.8, 1], [0.88, 0.93], [1.0, 1.06], [1.16, 1], [1.42, 1], [1.5, 0.93], [1.6, 0.9], [1.72, 1.04], [1.84, 1],
         [3.6, 1], [3.79, 0.88], [3.87, 1.1], [4.04, 1.03], [4.13, 0.86], [4.24, 1.05], [4.36, 1], [4.98, 1], [5.05, 0.97], [5.16, 1.04], [5.3, 1],
         [5.66, 1], [5.8, 0.93], [5.9, 1.07], [6.1, 1], [T_DIE, 1], [6.36, 1.035], [6.52, 1],
         [JUMP0, 1], [8.8, 1.14], [9.0, 1.03], [JUMP1, 1], [9.15, 0.86], [9.27, 1.06], [9.36, 0.96], [9.5, 1.03], [9.7, 1], [10, 1]],
    sz: [[IMPACT - 0.02, 1], [IMPACT + 0.04, 0.8], [IMPACT + 0.13, 1.07], [IMPACT + 0.22, 0.98], [IMPACT + 0.3, 1],
         [8.3, 1], [8.36, 1.06], [8.46, 1], [8.56, 1], [8.7, 0.8], [8.76, 1.1], [8.86, 1], [10, 1]],
    bob: [[0, 0], [0.4, -0.03], [0.8, -0.03], [0.88, -0.055], [1.0, 0], [1.42, 0], [1.52, -0.03], [1.62, -0.06], [1.76, 0],
          [2.92, 0], [3.2, -0.05], [3.36, -0.05], [3.56, 0], [3.6, 0], [3.79, -0.08], [3.85, 0], [4.08, 0], [4.14, -0.07], [4.26, 0.005], [4.36, 0],
          [5.66, 0], [5.8, -0.04], [5.9, 0.01], [6.1, 0], [JUMP1, 0], [9.15, -0.045], [9.28, 0.01], [9.36, -0.03], [9.5, 0], [10, 0]],
    roll: [[0, 0], [0.45, 0.035], [0.8, 0.035], [0.92, 0], [5.66, 0], [5.8, -0.05], [5.88, 0.06], [5.96, -0.05], [6.06, 0.02], [6.16, 0]],
    // the legs once he lies there: flicked up by the fall, dropped, a twitch when the power is back
    legDrop: [[IMPACT, 0], [IMPACT + 0.08, 0.1, "in"], [IMPACT + 0.3, -0.23], [IMPACT + 0.4, -0.17, "in"], [IMPACT + 0.5, -0.23],
              [8.3, -0.23], [8.38, -0.15, "in"], [8.5, -0.23], [8.6, -0.23], [8.72, -0.1], [8.86, 0.06], [9.0, 0], [JUMP1, 0]],
    legTuck: [[8.56, 0], [8.7, 0.07], [8.78, -0.03], [8.9, 0.03], [JUMP1, 0]],
    hatchPull: [[T_GRIP, 0], [T_GRIP + 0.08, 0.06], [T_OPEN, 1.25]],
    hatchShut: [[JUMP1, PI - 0.25, "in"], [JUMP1 + 0.12, 0], [JUMP1 + 0.18, 0.16], [JUMP1 + 0.25, 0], [10, 0]],
    shadow: [[0, 0], [0.6, 1], [9.4, 1], [10, 0]],
    // the camera: the point looked at, zoom, pitch, that point's shift on the sheet
    cam: [[0, [0, 0, 0, 1, 0.3, 0, 0]], [0.55, [0, 0, 0, 1, 0.3, 0, 0]], [1.2, [0, 0, 0, 0.9, 0.3, 20, 14]], [6.2, [0, 0, 0, 0.9, 0.3, 20, 14]],
          [6.95, [C_LIE[0], 0.2, C_LIE[2], 0.8, 0.92, 17, -104]], [8.6, [C_LIE[0], 0.2, C_LIE[2], 0.86, 0.92, 17, -104]],
          [9.3, [P_END[0] - HOME[0], 0, P_END[2] - HOME[2], 1, 0.3, 0, 0]], [10, [P_END[0] - HOME[0], 0, P_END[2] - HOME[2], 1, 0.3, 0, 0]]],
    // how the new batteries stand in the hand: upright, then across for the ground
    axNew: [[0, [0, 1, 0]], [2.92, [0, 1, 0]], [3.16, [-1, 0, 0]]],
    axOld: [[0, [1, 0, 0]], [5.14, [1, 0, 0]], [5.36, [0.25, 1, 0]]],
    screen: [[0, { eyes: "open", mouth: "smile" }], [0.22, { eyes: "half", mouth: "flat" }], [0.84, { eyes: "wide", mouth: "o", look: [0, 0.03] }],
             [T_CATCH[1], { eyes: "happy", mouth: "open", look: [0, 0.012] }], [1.86, { eyes: "open", mouth: "smile" }],
             [1.94, { eyes: "open", mouth: "smile", blink: true }], [2.02, { eyes: "open", mouth: "smile" }],
             [2.96, { eyes: "open", mouth: "o", look: [0, -0.03] }], [3.44, { eyes: "open", mouth: "smile" }], [T_DIE, { off: true }],
             [8.26, { flash: true }], [8.31, { eyes: "open", mouth: "flat", blink: true }], [8.44, { eyes: "open", mouth: "flat" }],
             [8.54, { eyes: "wide", mouth: "open" }], [9.3, { eyes: "happy", mouth: "open" }],
             [9.82, { eyes: "open", mouth: "open" }], [9.92, { eyes: "open", mouth: "smile" }], [9.96, { eyes: "open", mouth: "smile", blink: true }]]
};

function walkS(u) {
    return 0.72 * u + 0.28 * sstep(u);
}
function bodyAt(t) {
    var o = {
        turn: track(K.turn, t),
        sq: track(K.sq, t),
        sz: track(K.sz, t),
        bob: track(K.bob, t),
        roll: track(K.roll, t),
        pv: [LEG, 0.1],
        shift: [0, 0],
        pos: HOME,
    }; // standing, he leans from the hips
    var u, i, ph, env, side;
    // he breathes, deeper while he is tired, not at all with no power
    o.sq +=
        Math.sin((2 * PI * t) / 1.6) *
        (0.006 + 0.008 * sstep(t / 0.4) * (1 - sstep((t - 0.7) / 0.2))) *
        (1 - sstep((t - T_DIE + 0.2) / 0.2) + sstep((t - JUMP1 - 0.3) / 0.3)) *
        (1 - sstep((t - 9.7) / 0.3));
    if (t < TIP0) o.lean = track(K.lean, t);
    else if (t < IMPACT)
        // the fall: slow, then faster and faster
        o.lean = ((-PI / 2) * (Math.cosh((3.4 * (t - TIP0)) / (IMPACT - TIP0)) - 1)) / (Math.cosh(3.4) - 1);
    else if (t < JUMP0)
        o.lean = -PI / 2 + 0.075 * Math.exp(-10 * (t - IMPACT)) * Math.abs(Math.sin(2 * PI * 3.4 * (t - IMPACT)));
    else if (t < JUMP1) o.lean = (-PI / 2) * (1 - sstep((t - JUMP0) / (JUMP1 - JUMP0) / 0.85));
    else o.lean = track(K.lean2, t);
    // the shiver as the power dies
    if (t > T_DIE && t < T_DIE + 0.24) o.roll += 0.03 * Math.sin(2 * PI * 14 * (t - T_DIE)) * (1 - (t - T_DIE) / 0.24);
    if (t >= WALK0 && t < WALK1) {
        u = (t - WALK0) / (WALK1 - WALK0);
        i = Math.floor((t - WALK0) / STEP);
        ph = (t - WALK0) / STEP - i;
        env = sstep(u / 0.12) * sstep((1 - u) / 0.12);
        side = i % 2 ? -1 : 1; // the foot in the air
        // down after each contact, up as the leg passes; the weight goes over the standing foot
        o.bob += (-0.03 * Math.cos(2 * PI * (ph - 0.12)) - 0.008) * env;
        o.roll += side * 0.06 * Math.sin(PI * ph) * env;
        o.turn -= side * 0.05 * Math.sin(PI * ph) * env;
        o.pos = a3(a3(HOME, m3(FW, DW * walkS(u))), m3(EX_W, -side * 0.018 * Math.sin(PI * ph) * env));
    } else if (t >= WALK1 && t < HOP0) {
        o.pos = P_LAY;
    } else if (t >= HOP0 && t < HOP1) {
        u = (t - HOP0) / (HOP1 - HOP0);
        o.pos = a3(mix3(P_LAY, P_FALL, u), [0, 0.72 * u * (1 - u), 0]);
    } else if (t >= HOP1 && t < JUMP0) {
        o.pos = P_FALL;
    } else if (t >= JUMP0 && t < JUMP1) {
        // in the air he turns about his middle, which flies on an arc
        u = (t - JUMP0) / (JUMP1 - JUMP0);
        o.pv = [COM[1], 0];
        o.pos = s3(a3(mix3(C_LIE, C_END, u), [0, 1.7 * u * (1 - u), 0]), COM);
    } else if (t >= JUMP1) {
        o.pos = P_END;
    }
    if (t >= TIP0 && t < JUMP0) {
        o.pv = o.lean < -PHI_C ? TIP_PV : [0, 0];
        o.shift = o.lean < -PHI_C ? TIP_SHIFT : [0, 0];
    }
    return o;
}

// A foot on the ground under a body at base turned to th, lifted and pitched (toe up > 0)
function plant(sx, base, th, lift, pitch) {
    var c = Math.cos(th),
        s = Math.sin(th),
        hx = (sx * W) / 4,
        cp = Math.cos(pitch),
        sp = Math.sin(pitch);
    // toe down: the foot turns on its toe, which stays on the ground
    return {
        p: [base[0] + hx * c, lift + Math.max(0, -sp) * 0.08, base[2] - hx * s],
        f: [s * cp, sp, c * cp],
        u: [-s * sp, cp, -c * sp],
    };
}
// Each foot's footfalls on the walk: [the step it swings in, where the body would stand, heading]
var PLANTS = (function () {
    var at = function (i) {
        return a3(HOME, m3(FW, Math.min(DW, DW * walkS((i + 1) / 4) + 0.06)));
    };
    return {
        1: [
            [0, HOME, 0],
            [0, at(0), TW],
            [2, P_LAY, TW],
        ],
        "-1": [
            [0, HOME, 0],
            [1, at(1), TW],
            [3, P_LAY, TW],
        ],
    };
})();
function footAt(sx, t, b, xf) {
    var u, k, pl;
    if (t < WALK0) return plant(sx, HOME, 0, 0, 0);
    if (t < HOP0) {
        pl = PLANTS[sx];
        for (k = 1; k < pl.length; k++) {
            u = (t - WALK0 - pl[k][0] * STEP) / STEP;
            if (u < 0) return plant(sx, pl[k - 1][1], pl[k - 1][2], 0, 0);
            // the swing: heel up first, toe up before the heel strikes, then the foot slaps flat
            if (u < 1)
                return plant(
                    sx,
                    mix3(pl[k - 1][1], pl[k][1], sstep(u)),
                    lerp(pl[k - 1][2], pl[k][2], sstep(u)),
                    (k === 2 && sx < 0 ? 0.06 : 0.1) * Math.sin(PI * Math.pow(u, 0.8)),
                    u < 0.45 ? -0.6 * Math.sin((PI * u) / 0.45) : 0.4 * Math.sin((PI * (u - 0.45)) / 1.1),
                );
            if (u < 1.3) return plant(sx, pl[k][1], pl[k][2], 0, 0.4 * (1 - (u - 1) / 0.3));
        }
        return plant(sx, P_LAY, TW, 0, 0);
    }
    if (t < HOP1) {
        // the hop: the feet leave late, hang toe down and turn after the body
        u = (t - HOP0) / (HOP1 - HOP0);
        return plant(sx, b.pos, lerp(TW, TB, sstep((u - 0.15) / 0.85)), b.pos[1] * 0.8, -0.55 * Math.sin(PI * u));
    }
    if (t < TIP0) return plant(sx, P_FALL, TB, 0, 0);
    // stiff with the body from the fall to the landing
    if (t < JUMP1)
        return {
            p: xf.pt([(sx * W) / 4, track(K.legTuck, t), t < IMPACT ? 0 : track(K.legDrop, t)]),
            f: xf.dir([0, 0, 1]),
            u: xf.dir([0, 1, 0]),
        };
    // he turns to us in two steps, one foot after the other
    u = (t - (sx > 0 ? 9.36 : 9.46)) / 0.13;
    return plant(
        sx,
        P_END,
        lerp(TB, 0, sstep(u)),
        u > 0 && u < 1 ? 0.045 * Math.sin(PI * u) : 0,
        u > 0 && u < 1 ? -0.3 * Math.sin(PI * u) : 0,
    );
}

// The arms' keys, in the body's frame (x to his right, y up from the ground, z to his
// front) unless marked: w in the world, grip on the hatch's edge, hang limp
// biome-ignore format: tables of keys and data read best as rows
var ARMS = (function () {
    var A = function (p, hd) { return { p: p, hd: hd }; };
    var M = function (q) { return { p: [-q.p[0], q.p[1], q.p[2]], hd: [-q.hd[0], q.hd[1], q.hd[2]] }; };
    var lay = function (k) { var hd = n3([FW[0] * 0.45, -1, FW[2] * 0.45]); return { w: true, p: s3(SPOT[k], m3(hd, 0.035)), hd: hd }; };
    // the idle's first pose, where the scene starts and ends
    var I = { "1": idleArm(1, 0.45 + 0.05 * Math.sin(-0.6), 0.08 * Math.sin(-1.1)), "-1": idleArm(-1, 0.45 + 0.05 * Math.sin(-0.9), 0.08 * Math.sin(-1.4)) };
    var REST = A([0.451, 0.147, 0.1], [0.435, -0.9, 0]), TIRED = A([0.4, 0.115, 0.08], [0.12, -1, 0.05]);
    var UP = A([0.5, 1.3, 0.06], [0, 1, 0]), CARRY = A([0.62, 0.95, 0.1], [0.15, 1, 0]);
    var OUT = A([0.66, 0.78, -0.12], [0.8, 0.6, 0]), HANG = { hang: true }, GRIP = { grip: true };
    // what both arms do alike, the left one d seconds late
    var both = function (sx, d) {
        var m = sx > 0 ? function (q) { return q; } : M;
        return {
            start: [[0, I[sx]], [0.4 + d, m(TIRED)], [0.8, m(TIRED)], [0.9 + d, m(A([0.44, 0.2, 0.12], [0.5, -0.85, 0]))],
                    [1.02 + d, m(A([0.52, 0.75, 0.1], [0.6, 0.8, 0]))], [1.16 + d, m(A([0.5, 1.37, 0.06], [-0.05, 1, 0]))], [1.26 + d, m(UP)],
                    [T_CATCH[sx], m(UP)], [T_CATCH[sx] + 0.08, m(A([0.51, 1.14, 0.08], [0.05, 1, 0]))], [T_CATCH[sx] + 0.22, m(A([0.5, 1.25, 0.08], [0.03, 1, 0]))],
                    [1.9 + d, m(CARRY)], [WALK1 + d * 0.4, m(CARRY)], sx > 0 ? [T_LAY[sx] - 0.16, A([0.72, 0.45, 0.05], [0.9, -0.3, 0.2])] : null, [T_LAY[sx], lay(sx > 0 ? 0 : 1)], [T_LAY[sx] + 0.08, lay(sx > 0 ? 0 : 1)],
                    [T_LAY[sx] + 0.24, m(A([0.64, 0.4, 0.24], [0.8, -0.4, 0.3]))], [3.6 + d, m(REST)]].filter(Boolean),
            pull: [[T_GRAB[sx] - 0.07, A([sx * 0.01, SLOTS[sx > 0 ? 1 : 0][1], -0.3], [0, 0, 1])], [T_GRAB[sx], A([0, SLOTS[sx > 0 ? 1 : 0][1], -0.245], [0, 0, 1])],
                   [T_GRAB[sx] + 0.05, A([0, SLOTS[sx > 0 ? 1 : 0][1], -0.245], [0, 0, 1])],
                   [T_GRAB[sx] + 0.2, m(A([0.12, sx > 0 ? 0.62 : 0.8, -0.52], [-0.3, 0, 1]))], [T_GRAB[sx] + 0.4, m(OUT)],
                   [T_GRAB[sx] + 0.52, m(A([0.63, 0.72, -0.1], [0.9, 0.4, 0]))], [T_REL[sx] - 0.24, m(A([0.65, 0.76, -0.08], [0.85, 0.5, 0]))],
                   // the throw: wound up, whipped out, let go on the way
                   [T_REL[sx] - 0.07, m(A([0.4, 0.52, -0.25], [0.3, -0.3, -1]))], [T_REL[sx] + 0.02, m(A([0.78, 0.95, -0.05], [1, 0.7, 0]))],
                   [T_REL[sx] + 0.14, m(A([0.72, 0.6, 0.12], [0.9, -0.4, 0.2]))], [T_REL[sx] + 0.32, m(A([0.44, 0.14, 0.1], [0.3, -0.95, 0]))], [T_DIE + 0.02, m(REST)],
                   [T_DIE + 0.07, HANG], [8.58, HANG],
                   // he pushes on the ground and springs up, the arms trailing
                   [8.71, m(A([0.5, 0.62, -0.215], [0.2, -0.3, -1]))], [8.8, m(A([0.47, 0.3, -0.3], [0.2, -1, -0.4]))], [8.94, m(A([0.5, 0.2, -0.1], [0.4, -1, 0]))],
                   [9.06 + d, m(A([0.6, 0.55, 0.05], [1, 0.3, 0]))], [9.18 + d, m(A([0.44, 0.1, 0.12], [0.2, -1, 0]))], [9.3 + d, m(A([0.5, 0.22, 0.1], [0.6, -0.7, 0]))],
                   [9.46 + d, m(A([0.6, 0.36, 0.04], [1, -0.3, 0]))], [9.66 + d, m(A([0.41, 0.12, 0.11], [0.25, -1, 0]))], [9.8 + d, m(A([0.47, 0.165, 0.1], [0.5, -0.85, 0]))],
                   [9.94, I[sx]], [10, I[sx]]]
        };
    };
    var R = both(1, 0), Lf = both(-1, 0.05);
    return {
        // the right arm waits, then comes round the far edge to the lower battery
        "1": R.start.concat([[3.8, A([0.47, 0.22, 0.22], [0.3, -0.8, 0.5])], [3.95, A([0.62, 0.42, 0], [1, -0.2, 0])], [4.14, A([0.42, 0.13, 0.1], [0.2, -1, 0])],
                             [4.28, A([0.47, 0.16, 0.1], [0.5, -0.85, 0])], [4.4, REST], [4.52, REST], [4.74, A([0.5, 0.5, -0.36], [-0.3, 0.3, -1])]], R.pull),
        // the left arm opens the hatch: round the near edge, pull, let go, in for the upper battery
        "-1": Lf.start.concat([[3.8, A([-0.47, 0.22, -0.1], [-0.3, -0.8, -0.5])], [3.95, A([-0.62, 0.42, 0], [-1, -0.2, 0])], [4.14, A([-0.42, 0.13, 0.1], [-0.2, -1, 0])],
                               [4.26, A([-0.55, 0.4, -0.16], [-0.4, 0.4, -1])], [4.34, A([-0.46, 0.56, -0.44], [0.5, 0.2, 0.3])], [T_GRIP, GRIP], [T_OPEN, GRIP], [T_OPEN + 0.12, A([-0.3, 0.5, -0.5], [0.2, -0.5, 0.5])]], Lf.pull)
    };
})();

function hatchAt(t) {
    var hang = PI - 0.16,
        u,
        h;
    if (t < T_GRIP) return 0;
    if (t < T_OPEN) return track(K.hatchPull, t);
    if (t < IMPACT - 0.04) {
        // let go, it falls open, knocks on the back and hangs
        h = hang - (hang - 1.25) * Math.exp(-4.5 * (t - T_OPEN)) * Math.cos(2 * PI * 1.6 * (t - T_OPEN));
        return h > PI - 0.03 ? 2 * (PI - 0.03) - h : h;
    }
    // flat under him on the ground, trailing in the air, slammed shut by the landing
    if (t < JUMP0) return lerp(hang, PI, sstep((t - IMPACT + 0.04) / 0.04));
    if (t < JUMP1) {
        u = (t - JUMP0) / (JUMP1 - JUMP0);
        return PI - 0.25 * sstep(u) - 0.9 * Math.sin(PI * u);
    }
    return track(K.hatchShut, t);
}
// An arm with no power: it hangs from its socket, trails behind what the socket does
// and lies on the ground where the ground stops it
var HIT = {};
function limp(sx, t, xf) {
    var S = [sx * (W / 2 + 0.05), LEG + ARM_Y, 0],
        Sw = xf.pt(S),
        at = function (x) {
            return bodyXf(bodyAt(x)).pt(S);
        },
        out = xf.dir([sx, 0, 0]);
    // how far the socket went in the last moment. He stops dead as he hits the ground: what the fall left dies
    // away from there (cut off a moment later, both arms whipped round on the ground within a frame)
    var lag = s3(at(Math.max(t - 0.08, t < IMPACT ? 0 : IMPACT)), Sw);
    if (t >= IMPACT) {
        if (!HIT[sx]) HIT[sx] = s3(at(IMPACT - 0.08), at(IMPACT));
        lag = a3(lag, m3(HIT[sx], Math.exp(-(t - IMPACT) / 0.1)));
    }
    var dir = n3([out[0] * 0.3 + lag[0] * 6, -1 + lag[1] * 6, out[2] * 0.3 + lag[2] * 6]);
    var len = 0.27,
        p = a3(Sw, m3(dir, len)),
        g = 0.035;
    if (t > IMPACT) g += 0.09 * Math.exp(-7 * (t - IMPACT)) * Math.abs(Math.sin(2 * PI * 2.6 * (t - IMPACT)));
    if (p[1] < g) {
        var r = Math.sqrt(Math.max(0.0036, len * len - (Sw[1] - g) * (Sw[1] - g))),
            hd = n3([dir[0], 0, dir[2]]);
        p = [Sw[0] + hd[0] * r, g, Sw[2] + hd[2] * r];
    }
    return { p: p, hd: n3(s3(p, Sw)) };
}
function armAt(sx, t, b, xf) {
    var a = track(ARMS[sx], t, function (q) {
        if (q.w) return q;
        if (q.hang) return limp(sx, t, xf);
        if (q.grip) {
            // on the hatch's top edge, wherever the hatch is
            var h = hatchAt(t);
            return {
                p: xf.pt([-0.04, LEG + 0.3 + 0.3 * Math.cos(h), -D / 2 - 0.3 * Math.sin(h) - 0.015]),
                hd: xf.dir(n3([0.25, -0.2 - 0.5 * Math.sin(h), 1 - 0.6 * Math.sin(h)])),
            };
        }
        return { p: xf.pt(q.p), hd: xf.dir(n3(q.hd)) };
    });
    var p = a.p,
        hd = a.hd,
        u;
    // carried batteries bounce a little late with each step
    if (t > WALK0 && t < WALK1 + 0.1) {
        u = (t - WALK0) / STEP;
        p = a3(p, [
            0,
            0.022 * Math.sin(2 * PI * u - 1.9) * sstep((WALK1 + 0.1 - t) / 0.2) * sstep((t - WALK0) / 0.15),
            0,
        ]);
    }
    // a quick turn leaves the arms behind
    var d = clamp((-(track(K.turn, t) - track(K.turn, t - 0.05)) / 0.05) * 0.035, -0.7, 0.7);
    if (Math.abs(d) > 0.002) {
        var c = Math.cos(d),
            s = Math.sin(d),
            r = s3(p, b.pos);
        p = [b.pos[0] + r[0] * c + r[2] * s, p[1], b.pos[2] - r[0] * s + r[2] * c];
        hd = [hd[0] * c + hd[2] * s, hd[1], -hd[0] * s + hd[2] * c];
    }
    return { w: p, hd: n3(hd) };
}
function handPt(a) {
    return a3(a.w, m3(a.hd, 0.035));
}
// where a hand is at a set time (a catch, a throw)
var memo = {};
function handAt(sx, t) {
    var k = sx + ":" + t;
    if (!memo[k]) {
        var b = bodyAt(t);
        memo[k] = handPt(armAt(sx, t, b, bodyXf(b)));
    }
    return memo[k];
}

// The four batteries. The new ones fall into the hands, are carried, laid down and end
// in the compartment when he lands on them; the old ones leave it and are thrown away.
function propsAt(t, o, xf) {
    var out = [],
        hp = function (sx) {
            return handPt(sx > 0 ? o.armR : o.armL);
        };
    var spin = function (a) {
        return [Math.sin(a), Math.cos(a), 0];
    };
    [1, -1].forEach(function (sx) {
        var tc = T_CATCH[sx],
            slot = sx > 0 ? 0 : 1,
            dt = tc - t;
        if (dt > FALL) return;
        if (dt > 0) {
            var c = handAt(sx, tc);
            out.push({ p: [c[0], c[1] + 1.9 * dt + 3.6 * dt * dt, c[2]], ax: spin(sx * 5 * dt), far: 0.05 * dt });
        } else if (t < T_LAY[sx] + 0.05) out.push({ p: hp(sx), ax: xf.dir(n3(track(K.axNew, t))), hand: sx });
        else if (t < IMPACT) out.push({ p: SPOT[slot], ax: SPOT_AX });
        else out.push({ slot: slot });
    });
    [1, -1].forEach(function (sx) {
        var slot = sx > 0 ? 1 : 0,
            dt = t - T_REL[sx];
        if (t < T_GRAB[sx]) out.push({ slot: slot });
        else if (dt < 0) out.push({ p: hp(sx), ax: xf.dir(n3(track(K.axOld, t - (sx > 0 ? 0 : 0.07)))), hand: sx });
        else if (dt < 1) {
            // thrown off to his side, up and a little toward us, spinning
            var r = handAt(sx, T_REL[sx]),
                vel = a3(m3(SPOT_AX, sx * 2.3), a3([0, 2.1, 0], m3(FW, 0.35)));
            out.push({
                p: [r[0] + vel[0] * dt, r[1] + vel[1] * dt - 3.75 * dt * dt, r[2] + vel[2] * dt],
                ax: n3(a3(m3(SPOT_AX, Math.cos(1.2 + sx * 15 * dt)), [0, Math.sin(1.2 + sx * 15 * dt), 0])),
                far: Math.min(0.05, 0.07 * dt),
            });
        }
    });
    return out;
}

// Dust where he lands: [start, where, which way it drifts, size, seconds]
var DUST = (function () {
    var d = [],
        ex = LIE.dir([1, 0, 0]),
        g = function (q) {
            var w = LIE.pt(q);
            return [w[0], 0.03, w[2]];
        };
    [
        [-1, 0.5, 0],
        [1, 0.62, 0.02],
        [-1, 0.95, 0.03],
        [1, 1.12, 0.01],
        [-1, 1.2, 0.05],
    ].forEach(function (k) {
        d.push([IMPACT + k[2], g([k[0] * (W / 2 + 0.02), k[1], -D / 2]), m3(ex, k[0]), 0.05, 0.5]);
    });
    d.push([IMPACT + 0.02, g([0.12, LEG + H + 0.03, -D / 2]), FW, 0.045, 0.45]);
    [-1, 1].forEach(function (k) {
        d.push([HOP1, a3(P_FALL, m3(SPOT_AX, k * 0.22)), m3(SPOT_AX, k), 0.03, 0.34]);
        d.push([JUMP1, a3(P_END, m3(SPOT_AX, k * 0.24)), m3(SPOT_AX, k), 0.036, 0.4]);
    });
    return d;
})();
function fxAt(t) {
    var fx = [];
    DUST.forEach(function (d) {
        var u = (t - d[0]) / d[4];
        if (u <= 0 || u >= 1) return;
        fx.push({
            p: a3(a3(d[1], m3(d[2], 0.2 * (1 - (1 - u) * (1 - u)))), [0, 0.06 * u, 0]),
            size: d[3] * (0.5 + 0.8 * u) * (u > 0.55 ? (1 - u) / 0.45 : 1),
        });
    });
    return fx;
}

// The scene's pose at t; from is the idle pose it started from, left over a moment
function sceneAt(t, from) {
    var o = bodyAt(t),
        xf = bodyXf(o),
        w;
    o.armR = armAt(1, t, o, xf);
    o.armL = armAt(-1, t, o, xf);
    o.footR = footAt(1, t, o, xf);
    o.footL = footAt(-1, t, o, xf);
    o.hatch = hatchAt(t);
    o.cam = track(K.cam, t);
    o.screen = step(K.screen, t);
    // the power comes back: lines of static, on and off
    if (t >= T_ON && t < 8.26) o.screen = { off: true, static: Math.floor(t * 12) % 3 !== 0 };
    o.shadow = track(K.shadow, t);
    o.props = propsAt(t, o, xf);
    o.slots = [false, false];
    o.props.forEach(function (pr) {
        if (pr.slot !== undefined) o.slots[pr.slot] = true;
    });
    o.fx = fxAt(t);
    if (from && t < 0.4) {
        w = 1 - sstep(t / 0.4);
        o.turn = lerp(o.turn, from.turn || 0, w);
        o.bob = lerp(o.bob, from.bob || 0, w);
        xf = bodyXf(o);
        [
            ["armR", 1],
            ["armL", -1],
        ].forEach(function (s) {
            var q = from[s[0]] || {},
                i = idleArm(s[1], q.a === undefined ? 0.45 : q.a, q.bend),
                a = o[s[0]];
            o[s[0]] = { w: mix3(a.w, xf.pt(i.p), w), hd: n3(mix3(a.hd, xf.dir(i.hd), w)) };
        });
        if (w > 0.5) o.screen = from.screen || o.screen;
    }
    return o;
}

export { COM, HOME, handPt, IMPACT, K, PI, SWAP_LENGTH, sceneAt, T_DIE, T_ON };

// BMO dancing to music, like "BMO dancing to No Wonder I": a pool of moves counted in beats, strung into sets
// of 2 to 4 moves over 8 or 16 beats, a new set picked at the end of each one (never the same twice in a row),
// mirrored, seen from the front or three-quarters, bigger with the song's energy. Everything is a function of
// the beat and a seed, so a song always gets the same dance and a frame can be drawn at any beat.
// A move gives a pose's numbers (P, below); moves, sets and the idle blend in that space, then apply() puts them
// on the drawing's pose and finish() plants his feet in the world, so they never slide while they stand.
import { ARM_Y, LEG, W } from "./dimensions.mjs";
import { HOME } from "./swap.mjs";

// P: view (the stance's turn from his rest, the three-quarter view; FRONT faces the viewer), tw (the body's own
// turn on top), x, z (the hips' shift in the stance), bob (the box's height: below 0 the knees bend), hop (off
// the ground, the feet with him), roll (his top to his left > 0), lean (forward > 0); aL, aR the arms: a (raise
// in the side plane), fw (swing forward), bend, r (more reach), tilt (the hand at the wrist); fL, fR the feet:
// x, z (from under the hip, in the stance), h (lift), v (the stance view this foot stands in); eyes and mouth.
var FRONT = -0.45;

function arm(a, fw, bend, r, tilt) {
    return { a: a, fw: fw || 0, bend: bend || 0, r: r || 0, tilt: tilt || 0 };
}
function foot(h, z, v, x, out) {
    return { x: x || 0, z: z || 0, h: h || 0, v: v || 0, o: out || 0 };
}
function neutral(view) {
    return {
        view: view,
        tw: 0,
        x: 0,
        z: 0,
        bob: 0,
        hop: 0,
        roll: 0,
        lean: 0,
        aL: arm(0.45),
        aR: arm(0.45),
        fL: foot(0, 0, view),
        fR: foot(0, 0, view),
        eyes: "open",
        mouth: "smile",
    };
}

function clamp01(x) {
    return x < 0 ? 0 : x > 1 ? 1 : x;
}
function smooth(u) {
    u = clamp01(u);
    return u * u * (3 - 2 * u);
}
// a sine that lingers at its extremes, as a dancer holds each side a moment
function soft(x, p) {
    return (x < 0 ? -1 : 1) * Math.pow(Math.abs(x), p);
}
// 1 on each beat, 0 between: the bounce, down on the beat
function onBeat(b) {
    var c = Math.cos(Math.PI * b);
    return c * c;
}
function frac(x) {
    return x - Math.floor(x);
}
// the singing mouth: a shape per beat, closed again just before the next one
var SING = ["open", "round", "wide", "open", "o", "wide", "round", "open"];
function sing(b) {
    return frac(b) < 0.72 ? SING[Math.floor(b) & 7] : "smile";
}

// The moves: b beats into the move (0 is a bar's first beat), E the energy (0 calm, 1 wild), k the amplitude
// it gives. Each returns P for a dancer facing his own way (mirror() makes the other side). period: beats in a
// cycle, so a move cut anywhere on its period joins the next one on the same foot.
var MOVES = {
    // (1) the bouncy walk toward the camera, singing: steps on the spot, arms swinging against the legs
    walk: {
        view: FRONT,
        period: 2,
        f: function (b, E, k) {
            var s = Math.sin(Math.PI * b),
                H = 0.06 + 0.03 * E,
                P = neutral(FRONT);
            var l = Math.pow(Math.max(0, s), 0.9),
                r = Math.pow(Math.max(0, -s), 0.9);
            P.fL = foot(H * l, 0.08 * l, FRONT, -0.05 * l, 0.9);
            P.fR = foot(H * r, 0.08 * r, FRONT, 0.05 * r, 0.9);
            P.bob = -0.022 * k * onBeat(b) + 0.006;
            P.x = 0.026 * k * s;
            P.roll = -0.045 * k * s;
            P.tw = 0.07 * k * s;
            P.aL = arm(0.4, -0.5 * k * s, 0.35);
            P.aR = arm(0.4, 0.5 * k * s, 0.35);
            P.mouth = sing(b);
            return P;
        },
    },
    // (2) facing us, a sway from side to side, the arms low and out, singing
    sway: {
        view: FRONT,
        period: 2,
        f: function (b, _E, k) {
            var c = soft(Math.cos(Math.PI * b), 0.7),
                P = neutral(FRONT);
            P.x = 0.035 * k * c;
            P.roll = -0.07 * k * c;
            P.tw = 0.06 * k * c;
            P.bob = -0.016 * k * onBeat(b);
            P.aL = arm(0.8 - 0.12 * c, 0.1, 0.25 + 0.15 * c, 0, -0.25 * c);
            P.aR = arm(0.8 + 0.12 * c, 0.1, 0.25 - 0.15 * c, 0, 0.25 * c);
            P.fL = foot(0.022 * Math.max(0, c), 0, FRONT);
            P.fR = foot(0.022 * Math.max(0, -c), 0, FRONT);
            P.mouth = sing(b);
            return P;
        },
    },
    // (3) the signature: three-quarters, eyes closed in bliss, the hips rocking, a knee up on each beat in turn,
    // bent arms swinging against each other, the whole box leaning one way then the other
    groove: {
        view: 0,
        period: 2,
        f: function (b, E, k, view) {
            var s = Math.sin(Math.PI * b),
                Hk = 0.06 + 0.03 * E,
                P = neutral(view);
            var l = Math.pow(Math.max(0, s), 1.3),
                r = Math.pow(Math.max(0, -s), 1.3);
            P.fL = foot(Hk * l, (0.2 + 0.06 * E) * l, view, -0.03 * l, 0.4);
            P.fR = foot(Hk * r, (0.2 + 0.06 * E) * r, view, 0.03 * r, 0.4);
            P.x = 0.045 * k * s;
            P.roll = 0.13 * k * s;
            P.lean = 0.04;
            P.tw = 0.1 * k * s;
            P.bob = -0.03 * k * onBeat(b);
            P.aL = arm(0.75, -0.75 * k * s, 1.15, 0.03, 0.25 * s);
            P.aR = arm(0.75, 0.75 * k * s, 1.15, 0.03, -0.25 * s);
            P.eyes = "closed";
            // now and then the mouth opens, singing along with his eyes shut
            P.mouth = Math.floor(b / 4) % 2 ? sing(b) : "smile";
            return P;
        },
    },
    // (4) one arm stretched out to the side, facing us, swaying
    reach: {
        view: FRONT,
        period: 2,
        f: function (b, _E, k) {
            var c = soft(Math.cos(Math.PI * b), 0.7),
                P = neutral(FRONT);
            P.x = 0.03 * k * c;
            P.roll = -0.06 * k * c;
            P.tw = 0.05 * k * c;
            P.bob = -0.018 * k * onBeat(b);
            P.aR = arm(1.6 + 0.08 * c, 0.15, -0.05, 0.1, 0.3 * Math.sin(Math.PI * b));
            P.aL = arm(0.35, 0.25, 0.4);
            P.fL = foot(0.02 * Math.max(0, c), 0, FRONT);
            P.fR = foot(0.02 * Math.max(0, -c), 0, FRONT);
            P.eyes = "happy";
            P.mouth = sing(b);
            return P;
        },
    },
    // (5) hands clasped in front, a shy sway, the box tilting slowly
    shy: {
        view: FRONT,
        period: 4,
        f: function (b, _E, k, view) {
            var c = soft(Math.sin((Math.PI * b) / 2), 0.8),
                P = neutral(view);
            P.roll = 0.11 * k * c;
            P.tw = 0.14 * k * c;
            P.x = -0.02 * k * c;
            P.bob = -0.018 * k * onBeat(b);
            P.aL = arm(-0.7, 1.15, -0.6, 0.2);
            P.aR = arm(-0.7, 1.15, -0.6, 0.2);
            P.fL = foot(0.03 * Math.max(0, -c), 0, view);
            P.fR = foot(0.03 * Math.max(0, c), 0, view);
            P.eyes = Math.floor(b / 2) % 2 ? "closed" : "happy";
            P.mouth = "smile";
            return P;
        },
    },
    // (6) little steps on the spot, knees up, leaning side to side
    steps: {
        view: FRONT,
        period: 2,
        f: function (b, E, k) {
            var s = Math.sin(Math.PI * b),
                H = 0.1 + 0.04 * E,
                P = neutral(FRONT);
            var l = Math.pow(Math.max(0, s), 1.1),
                r = Math.pow(Math.max(0, -s), 1.1);
            P.fL = foot(H * l, 0.1 * l, FRONT, -0.08 * l, 1);
            P.fR = foot(H * r, 0.1 * r, FRONT, 0.08 * r, 1);
            P.roll = -0.1 * k * s;
            P.x = 0.03 * k * s;
            P.tw = -0.06 * k * s;
            P.bob = -0.028 * k * onBeat(b);
            P.aL = arm(0.95 + 0.2 * s, 0.2, 0.7, 0, 0.2 * s);
            P.aR = arm(0.95 - 0.2 * s, 0.2, 0.7, 0, 0.2 * s);
            P.eyes = "happy";
            P.mouth = sing(b);
            return P;
        },
    },
    // robot arms: stiff, each pose snapped onto the beat and held
    robot: {
        view: FRONT,
        period: 4,
        f: function (b, _E, k) {
            // each arm's raise and bend: the forearm up (an L), down, or the arm straight out
            var KEYS = [
                [2.2, 0.9, 0.95, -0.95],
                [0.95, -0.95, 2.2, 0.9],
                [2.2, 0.9, 2.2, 0.9],
                [1.55, 0, 1.55, 0],
            ];
            var i = Math.floor(b) & 3,
                j = (i + 3) & 3,
                u = smooth(frac(b) / 0.3),
                q = KEYS[i],
                p = KEYS[j];
            var at = function (n) {
                return p[n] + (q[n] - p[n]) * u;
            };
            var P = neutral(FRONT),
                side = i & 1 ? 1 : -1,
                was = j & 1 ? 1 : -1;
            P.aL = arm(at(0), 0.15, at(1));
            P.aR = arm(at(2), 0.15, at(3));
            P.tw = 0.16 * k * (was + (side - was) * u);
            P.bob = -0.02 * k * (1 - u) * (frac(b) < 0.3 ? 1 : 0) - 0.006;
            P.eyes = "open";
            P.mouth = i === 2 ? "o" : "flat";
            return P;
        },
    },
    // both arms up, waving side to side; small hops when the song is wild
    hands: {
        view: FRONT,
        period: 2,
        f: function (b, E, k) {
            var c = soft(Math.cos(Math.PI * b), 0.7),
                P = neutral(FRONT);
            P.aL = arm(2.65 - 0.2 * c, -0.1, 0.25, 0.04, -0.4 * c);
            P.aR = arm(2.65 + 0.2 * c, -0.1, 0.25, 0.04, 0.4 * c);
            P.x = 0.03 * k * c;
            P.roll = -0.07 * k * c;
            P.bob = -0.03 * k * onBeat(b);
            P.hop = Math.max(0, E - 0.55) * 0.14 * Math.abs(Math.sin(Math.PI * b));
            P.eyes = "happy";
            P.mouth = "open";
            return P;
        },
    },
    // a little spin on the spot: down, a hop all the way round, the landing
    spin: {
        view: FRONT,
        period: 4,
        once: true,
        f: function (b, E, _k, view) {
            var P = neutral(view),
                hi = 0.07 + 0.06 * E,
                u = clamp01((b - 1.1) / 1.3);
            // down on beat 1, up from 1.1 to 2.4, round while he is in the air; the knees unbend as he leaves the
            // ground and bend again as he lands, never at once
            P.bob =
                -0.05 * smooth(b / 1.1) * (1 - smooth((b - 1.1) / 0.15)) -
                0.045 * smooth((b - 2.4) / 0.15) * (1 - smooth((b - 2.55) / 0.65));
            P.hop = b > 1.1 && b < 2.4 ? hi * 4 * u * (1 - u) : 0;
            P.tw = 2 * Math.PI * smooth((b - 1.25) / 1.0);
            var up = smooth((b - 0.6) / 0.6) * (1 - smooth((b - 2.5) / 0.9));
            P.aL = arm(0.5 + 2.0 * up, 0, 0.3, 0.03, 0);
            P.aR = arm(0.5 + 2.0 * up, 0, 0.3, 0.03, 0);
            P.eyes = b > 1 && b < 2.8 ? "happy" : "open";
            P.mouth = b > 1 && b < 2.8 ? "open" : "smile";
            return P;
        },
    },
};
var MOVE_NAMES = Object.keys(MOVES);

// The same moves with weight (Face.realism; opt.real in pose()): he drops into each beat and the ground stops
// him, his hips go over the foot he stands on before the other one leaves the ground, the box follows the hips
// a moment later and his arms later still, a foot is put down faster than it came up, each side is held.
// hit: the bounce. He drops into the beat faster and faster (1 on the beat), comes up slowing, a little past
// his height (below 0), and settles before the next drop
function hit(b) {
    var f = frac(b),
        u;
    if (f > 0.6) {
        u = (f - 0.6) / 0.4;
        return u * u;
    }
    if (f < 0.32) {
        u = 1 - f / 0.32;
        return 1.12 * u * u - 0.12;
    }
    return -0.12 * (1 - smooth((f - 0.32) / 0.28));
}
// side: his weight from one foot to the other, a beat each way (1: his right, on the even beats). He holds a
// side, falls to the other into the beat, goes a little past it and comes back
function side(b) {
    var n = Math.floor(b),
        f = b - n,
        s = n & 1 ? -1 : 1;
    if (f < 0.24) return s * (1 + 0.14 * Math.sin((Math.PI * f) / 0.24));
    if (f < 0.62) return s;
    return s * (1 - 2 * Math.pow((f - 0.62) / 0.38, 2));
}
// a step's height through its beat: the foot peels off once his weight has left it, comes up fast, hangs,
// and is put down faster and faster, onto the beat. [his left, his right]: the left on the even beats
function stepLR(b) {
    var n = Math.floor(b),
        u = (b - n - 0.08) / 0.92,
        h = u <= 0 ? 0 : u < 0.42 ? 1 - Math.pow(1 - u / 0.42, 2) : 1 - Math.pow((u - 0.42) / 0.58, 2);
    return n & 1 ? [0, h] : [h, 0];
}
// snapped to a pose: past it, then back
function pop(u) {
    if (u >= 1) return 1;
    var v = u - 1;
    return 1 + 2.70158 * v * v * v + 1.70158 * v * v;
}
var REAL = {
    walk: function (b, E, k) {
        var sd = side(b),
            top = side(b - 0.1),
            st = stepLR(b),
            sw = Math.sin(Math.PI * (b - 0.2)),
            H = 0.07 + 0.03 * E,
            P = neutral(FRONT);
        P.fL = foot(H * st[0], 0.09 * st[0], FRONT, -0.05 * st[0], 0.9);
        P.fR = foot(H * st[1], 0.09 * st[1], FRONT, 0.05 * st[1], 0.9);
        P.bob = -0.03 * k * hit(b) - 0.006;
        P.x = 0.055 * k * sd;
        P.roll = -0.06 * k * top;
        P.tw = 0.08 * k * top;
        P.aL = arm(0.4, -0.55 * k * sw, 0.35);
        P.aR = arm(0.4, 0.55 * k * sw, 0.35);
        P.mouth = sing(b);
        return P;
    },
    sway: function (b, _E, k) {
        var sd = side(b),
            top = side(b - 0.12),
            late = side(b - 0.22),
            P = neutral(FRONT);
        P.x = 0.06 * k * sd;
        P.roll = -0.085 * k * top;
        P.tw = 0.07 * k * top;
        P.bob = -0.022 * k * hit(b);
        P.aL = arm(0.8 - 0.14 * late, 0.1, 0.25 + 0.18 * late, 0, -0.3 * late);
        P.aR = arm(0.8 + 0.14 * late, 0.1, 0.25 - 0.18 * late, 0, 0.3 * late);
        // the heel of the foot his weight has left comes up
        P.fL = foot(0.03 * Math.max(0, sd - 0.3), 0, FRONT);
        P.fR = foot(0.03 * Math.max(0, -sd - 0.3), 0, FRONT);
        P.mouth = sing(b);
        return P;
    },
    // the signature: his hips well over the foot he stands on, the box leaning the other way over them
    groove: function (b, E, k, view) {
        var sd = side(b),
            top = side(b - 0.1),
            st = stepLR(b),
            sw = Math.sin(Math.PI * (b - 0.18)),
            Hk = 0.07 + 0.03 * E,
            P = neutral(view);
        P.fL = foot(Hk * st[0], (0.2 + 0.06 * E) * st[0], view, -0.03 * st[0], 0.4);
        P.fR = foot(Hk * st[1], (0.2 + 0.06 * E) * st[1], view, 0.03 * st[1], 0.4);
        P.x = 0.075 * k * sd;
        P.roll = 0.11 * k * top;
        P.lean = 0.04;
        P.tw = 0.1 * k * top;
        P.bob = -0.035 * k * hit(b) - 0.01;
        P.aL = arm(0.75, -0.8 * k * sw, 1.15, 0.03, 0.25 * sw);
        P.aR = arm(0.75, 0.8 * k * sw, 1.15, 0.03, -0.25 * sw);
        P.eyes = "closed";
        P.mouth = Math.floor(b / 4) % 2 ? sing(b) : "smile";
        return P;
    },
    reach: function (b, _E, k) {
        var sd = side(b),
            top = side(b - 0.12),
            late = side(b - 0.25),
            P = neutral(FRONT);
        P.x = 0.05 * k * sd;
        P.roll = -0.07 * k * top;
        P.tw = 0.06 * k * top;
        P.bob = -0.024 * k * hit(b);
        P.aR = arm(1.6 + 0.1 * late, 0.15, -0.05, 0.1, 0.35 * Math.sin(Math.PI * (b - 0.25)));
        P.aL = arm(0.35 - 0.08 * late, 0.25, 0.4);
        P.fL = foot(0.028 * Math.max(0, sd - 0.3), 0, FRONT);
        P.fR = foot(0.028 * Math.max(0, -sd - 0.3), 0, FRONT);
        P.eyes = "happy";
        P.mouth = sing(b);
        return P;
    },
    // two beats each way: his top tilts, his hips go the other way under it
    shy: function (b, _E, k, view) {
        var c = side((b - 1) / 2),
            top = side((b - 1.3) / 2),
            P = neutral(view);
        P.roll = 0.11 * k * top;
        P.tw = 0.14 * k * top;
        P.x = 0.03 * k * c;
        P.bob = -0.016 * k * hit(b) - 0.012;
        P.aL = arm(-0.7, 1.15, -0.6, 0.2);
        P.aR = arm(-0.7, 1.15, -0.6, 0.2);
        P.fL = foot(0.03 * Math.max(0, c - 0.3), 0, view);
        P.fR = foot(0.03 * Math.max(0, -c - 0.3), 0, view);
        P.eyes = Math.floor(b / 2) % 2 ? "closed" : "happy";
        P.mouth = "smile";
        return P;
    },
    steps: function (b, E, k) {
        var sd = side(b),
            top = side(b - 0.1),
            late = side(b - 0.2),
            st = stepLR(b),
            H = 0.11 + 0.04 * E,
            P = neutral(FRONT);
        P.fL = foot(H * st[0], 0.1 * st[0], FRONT, -0.08 * st[0], 1);
        P.fR = foot(H * st[1], 0.1 * st[1], FRONT, 0.08 * st[1], 1);
        P.roll = -0.09 * k * top;
        P.x = 0.055 * k * sd;
        P.tw = -0.06 * k * top;
        P.bob = -0.034 * k * hit(b) - 0.006;
        P.aL = arm(0.95 + 0.22 * late, 0.2, 0.7, 0, 0.25 * late);
        P.aR = arm(0.95 - 0.22 * late, 0.2, 0.7, 0, 0.25 * late);
        P.eyes = "happy";
        P.mouth = sing(b);
        return P;
    },
    // each pose snapped past its place and back, with a drop of the box on the beat
    robot: function (b, _E, k) {
        var P = MOVES.robot.f(b, _E, k),
            Q = MOVES.robot.f(Math.floor(b) + 0.999, _E, k),
            R = MOVES.robot.f(Math.floor(b) - 0.001, _E, k),
            u = pop(frac(b) / 0.3);
        ["aL", "aR"].forEach(function (c) {
            P[c] = arm(R[c].a + (Q[c].a - R[c].a) * u, 0.15, R[c].bend + (Q[c].bend - R[c].bend) * u);
        });
        P.tw = R.tw + (Q.tw - R.tw) * u;
        P.bob = -0.026 * k * hit(b) - 0.006;
        return P;
    },
    // wild, he leaves the ground between the beats (a throw's parabola) and lands on the beat
    hands: function (b, E, k) {
        var sd = side(b),
            top = side(b - 0.12),
            late = side(b - 0.24),
            u = clamp01((frac(b) - 0.12) / 0.88),
            P = neutral(FRONT);
        P.aL = arm(2.65 - 0.22 * late, -0.1, 0.25, 0.04, -0.45 * late);
        P.aR = arm(2.65 + 0.22 * late, -0.1, 0.25, 0.04, 0.45 * late);
        P.x = 0.045 * k * sd;
        P.roll = -0.075 * k * top;
        P.bob = -0.032 * k * hit(b);
        P.hop = Math.max(0, E - 0.55) * 0.16 * 4 * u * (1 - u);
        P.eyes = "happy";
        P.mouth = "open";
        return P;
    },
    // round once on his feet: he winds up the other way, knees bent, then six quick steps take him round, each
    // foot put down ahead of the box, his arms flung out; he goes past the turn and comes back
    spin: function (b, _E, _k, view) {
        var P = neutral(view),
            TAU = 2 * Math.PI,
            turn = function (x) {
                return TAU * smooth((x - 1) / 1.7);
            };
        P.tw =
            -0.3 * smooth(b / 0.9) * (1 - smooth((b - 0.9) / 0.4)) +
            turn(b) +
            0.2 * Math.sin(Math.PI * clamp01((b - 2.5) / 0.9));
        P.bob = -0.05 * smooth(b / 0.9) * (1 - smooth((b - 2.7) / 0.7));
        var v = [view, view],
            h = [0, 0],
            at = [0, 0];
        for (var j = 0; j < 6; j++) {
            // the foot on the turn's side first (his right)
            var i = 1 - (j & 1),
                a = 1 + 0.27 * j,
                u = clamp01((b - a) / 0.42),
                to = j > 3 ? TAU : turn(a + 0.52);
            v[i] += (to - at[i]) * smooth(u);
            h[i] = Math.max(h[i], 0.05 * Math.sin(Math.PI * u));
            at[i] = to;
        }
        // round once: each foot is back where it stood
        P.fL = foot(h[0], 0, v[0] - view > TAU - 1e-6 ? view : v[0]);
        P.fR = foot(h[1], 0, v[1] - view > TAU - 1e-6 ? view : v[1]);
        var out = Math.sin(Math.PI * clamp01((b - 1.15) / 1.9));
        P.aL = arm(0.5 + 1.1 * out, 0, 0.3, 0.03, 0);
        P.aR = arm(0.5 + 1.1 * out, 0, 0.3, 0.03, 0);
        P.eyes = b > 1 && b < 2.8 ? "happy" : "open";
        P.mouth = b > 1 && b < 2.8 ? "open" : "smile";
        return P;
    },
};
// which ones play: set by pose()
var real = false;

// Mirrored: his left for his right
function mirror(P) {
    var o = Object.assign({}, P);
    o.tw = -P.tw;
    o.x = -P.x;
    o.roll = -P.roll;
    o.aL = P.aR;
    o.aR = P.aL;
    // (a foot's own stance turn, about the stance's: the spin on his feet)
    o.fL = Object.assign({}, P.fR, { x: -P.fR.x, v: 2 * P.view - P.fR.v });
    o.fR = Object.assign({}, P.fL, { x: -P.fL.x, v: 2 * P.view - P.fL.v });
    return o;
}

// The blend of two poses, u of the way from P to Q. Angles take the short way round (a spin ends where it began).
// The feet step: the left one moves in the first half, lifted, then the right one, so a foot that changes place
// is never dragged along the ground.
function lerp(a, b, u) {
    return a + (b - a) * u;
}
function lerpAngle(a, b, u) {
    var d = b - a;
    d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
    return a + d * u;
}
function mixArm(a, b, u) {
    return {
        a: lerp(a.a, b.a, u),
        fw: lerp(a.fw, b.fw, u),
        bend: lerp(a.bend, b.bend, u),
        r: lerp(a.r, b.r, u),
        tilt: lerp(a.tilt, b.tilt, u),
    };
}
function mixFoot(a, b, u) {
    var moved = Math.abs(b.x - a.x) + Math.abs(b.z - a.z) + 0.3 * Math.abs(b.v - a.v);
    return {
        o: lerp(a.o, b.o, u),
        x: lerp(a.x, b.x, smooth(u)),
        z: lerp(a.z, b.z, smooth(u)),
        v: lerp(a.v, b.v, smooth(u)),
        h: Math.max(lerp(a.h, b.h, u), Math.min(1, moved / 0.04) * 0.06 * Math.sin(Math.PI * clamp01(u))),
    };
}
function mix(P, Q, u) {
    if (u <= 0) return P;
    if (u >= 1) return Q;
    return {
        view: lerpAngle(P.view, Q.view, smooth(u)),
        tw: lerpAngle(P.tw, Q.tw, u),
        x: lerp(P.x, Q.x, u),
        z: lerp(P.z, Q.z, u),
        bob: lerp(P.bob, Q.bob, u),
        hop: lerp(P.hop, Q.hop, u),
        roll: lerp(P.roll, Q.roll, u),
        lean: lerp(P.lean, Q.lean, u),
        aL: mixArm(P.aL, Q.aL, u),
        aR: mixArm(P.aR, Q.aR, u),
        fL: mixFoot(P.fL, Q.fL, clamp01(2 * u)),
        fR: mixFoot(P.fR, Q.fR, clamp01(2 * u - 1)),
        eyes: u < 0.5 ? P.eyes : Q.eyes,
        mouth: u < 0.5 ? P.mouth : Q.mouth,
    };
}

// The sets: moves and their beats (and -1 for a move mirrored within the set), the energy they suit (0 calm,
// 1 either, 2 wild). The signature comes back in most of them, as in the clip.
// biome-ignore format: tables of keys and data read best as rows
var SETS = [
    { id: "groove-sway", lvl: 1, moves: [["groove", 4], ["sway", 4]] },
    { id: "groove-steps", lvl: 1, moves: [["groove", 8], ["steps", 4], ["groove", 4]] },
    { id: "walk-reach", lvl: 1, moves: [["walk", 4], ["sway", 4], ["reach", 4], ["groove", 4]] },
    { id: "shy-groove", lvl: 0, moves: [["shy", 4], ["groove", 4]] },
    { id: "robot", lvl: 2, moves: [["groove", 4], ["robot", 4], ["groove", 4], ["hands", 4]] },
    { id: "steps-spin", lvl: 2, moves: [["steps", 4], ["spin", 4]] },
    { id: "reach-both", lvl: 1, moves: [["reach", 4], ["reach", 4, -1], ["groove", 8]] },
    { id: "hands-spin", lvl: 2, moves: [["hands", 4], ["spin", 4], ["groove", 8]] },
    { id: "calm", lvl: 0, moves: [["sway", 4], ["shy", 4], ["groove", 8]] },
    { id: "robot-steps", lvl: 2, moves: [["robot", 4], ["steps", 4]] },
    { id: "walk-groove", lvl: 1, moves: [["walk", 8], ["groove", 8]] },
    { id: "groove-reach", lvl: 0, moves: [["groove", 4], ["reach", 4]] },
];
var WORDS = [
    { word: "GROOVE !", bg: ["#ff5fae", "#f0328c", "#c9207a", "#ffe9f4"], ink: "#ffe23d", size: 42 },
    { word: "DANCE !", bg: ["#2a33b8", "#3d55e0", "#22d4e8", "#fffbe6"], ink: "#ff2e6e", size: 46 },
    { word: "GROOVE !", bg: ["#ffd23f", "#ffab1f", "#ff7a2a", "#fff7cf"], ink: "#22e0ee", size: 42 },
];

// A small seeded generator (mulberry32), so a seed always gives the same sets
function rng(seed) {
    var a = seed >>> 0;
    return function () {
        a = (a + 0x6d2b79f5) >>> 0;
        var t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
// A song's seed from its name
function seedOf(text) {
    var h = 2166136261;
    for (var i = 0; i < String(text).length; i++) h = Math.imul(h ^ String(text).charCodeAt(i), 16777619);
    return h >>> 0;
}

// The next set after prev (an id, or ""), picked with rnd() for energy E: never prev again, the sets that suit
// the energy most often. Each comes mirrored or not, and the signature now and then facing us; in Spider-Verse,
// one set in three has a freeze frame with its word.
function pickSet(rnd, prev, E) {
    var lvl = E < 0.35 ? 0 : E > 0.7 ? 2 : 1;
    var pool = SETS.filter(function (s) {
            return s.id !== prev;
        }),
        weights = pool.map(function (s) {
            return s.lvl === lvl ? 3 : Math.abs(s.lvl - lvl) === 1 ? 1 : 0.15;
        });
    var total = weights.reduce(function (a, w) {
            return a + w;
        }, 0),
        x = rnd() * total,
        i = 0;
    while (i < pool.length - 1 && x >= weights[i]) x -= weights[i++];
    var set = pool[i],
        m = rnd() < 0.5 ? 1 : -1,
        flipView = rnd() < 0.3,
        hold = rnd() < 0.34 ? WORDS[Math.floor(rnd() * WORDS.length)] : null,
        at = 0;
    var moves = set.moves.map(function (mv) {
        var def = MOVES[mv[0]],
            view = def.view;
        // the signature and the shy sway turn to face us, or away to three-quarters, for a set
        if (flipView && (mv[0] === "groove" || mv[0] === "shy")) view = view === 0 ? FRONT : 0;
        var o = { name: mv[0], from: at, len: mv[1], m: m * (mv[2] || 1), view: view };
        at += mv[1];
        return o;
    });
    return { id: set.id, len: at, moves: moves, hold: hold ? { word: hold, at: 2.5 } : null };
}

// The sets of a seed from beat 0, made as far as needed and kept
var PLANS = {};
function plan(seed, E, upTo) {
    var key = seed + ":" + Math.round(E * 4);
    var p = PLANS[key];
    if (!p) {
        p = PLANS[key] = { rnd: rng(seed), sets: [], end: 0 };
        // a dozen songs at most stay in memory
        var keys = Object.keys(PLANS);
        if (keys.length > 12) delete PLANS[keys[0]];
    }
    while (p.end <= upTo) {
        var prev = p.sets.length ? p.sets[p.sets.length - 1].id : "",
            s = pickSet(p.rnd, prev, E);
        s.from = p.end;
        p.sets.push(s);
        p.end += s.len;
    }
    return p.sets;
}
// The set playing at beat b (before beat 0, the first one)
function setAt(seed, E, b) {
    // made a set ahead, so the one playing knows the next it blends into
    var sets = plan(seed, E, Math.max(0, b) + 16);
    var lo = 0,
        hi = sets.length - 1;
    while (lo < hi) {
        var mid = (lo + hi + 1) >> 1;
        if (sets[mid].from <= b) lo = mid;
        else hi = mid - 1;
    }
    return { set: sets[lo], prev: lo > 0 ? sets[lo - 1] : null, next: sets[lo + 1] || null, index: lo };
}

// One move of a set at x beats into it
function moveP(mv, x, E) {
    var def = MOVES[mv.name],
        k = 0.6 + 0.6 * E;
    // a move done once holds its start before it and its end after it; the others go on cycling either way
    var b = def.once ? Math.max(0, Math.min(x, def.period)) : x;
    var P = (real ? REAL[mv.name] : def.f)(b, E, k, mv.view);
    return mv.m < 0 ? mirror(P) : P;
}
// The blend across a boundary lasts a beat, two when he turns to another view
var BLEND = 1;
function blendLen(a, b) {
    return Math.abs(a.view - b.view) > 0.05 ? 2 : BLEND;
}

// The dance's pose at beat b for a seed and an energy: the move playing, blended into the next across each
// boundary (between moves and between sets alike)
function danceP(seed, E, b) {
    var at = setAt(seed, E, b),
        set = at.set,
        x = b - set.from;
    var list = set.moves,
        i = 0;
    while (i < list.length - 1 && x >= list[i].from + list[i].len) i++;
    var mv = list[i],
        P = moveP(mv, x - mv.from, E);
    // the move before this one (in this set or the last), still fading out
    var before = i > 0 ? list[i - 1] : at.prev ? at.prev.moves[at.prev.moves.length - 1] : null;
    if (before) {
        var into = x - mv.from,
            half = blendLen(before, mv) / 2;
        if (into < half) {
            var back = (i > 0 ? before.from : before.from - at.prev.len) - mv.from;
            var Pb = moveP(before, into - back, E);
            return mix(Pb, P, 0.5 + (0.5 * into) / half);
        }
    }
    var after = i < list.length - 1 ? list[i + 1] : at.next ? at.next.moves[0] : null;
    if (after) {
        var left = mv.from + mv.len - x,
            h2 = blendLen(mv, after) / 2;
        if (left < h2) {
            var Pa = moveP(after, -left, E);
            return mix(P, Pa, 0.5 - (0.5 * left) / h2);
        }
    }
    return P;
}

// The idle pose o as P, so the dance can come in from it and go back to it
function idleP(o) {
    // the idle's sway is his stance's: his feet turn with him, as they do out of the dance
    var P = neutral(o.turn || 0);
    P.bob = o.bob || 0;
    var a = function (q) {
        return arm(q.a === undefined ? 0.45 : q.a, 0, q.bend || 0, 0, q.tilt || 0);
    };
    P.aL = a(o.armL || {});
    P.aR = a(o.armR || {});
    P.eyes = o.screen.eyes || "open";
    P.mouth = o.screen.mouth || "smile";
    return P;
}

// While he speaks: a gentle sway, the mouth left to his voice
function calmP(b) {
    var P = (real ? REAL.sway : MOVES.sway.f)(b, 0, 0.45);
    P.aL = arm(0.55, 0.05, 0.2, 0, P.aL.tilt * 0.5);
    P.aR = arm(0.55, 0.05, 0.2, 0, P.aR.tilt * 0.5);
    P.eyes = "open";
    P.mouth = "smile";
    return P;
}

// An arm's wrist and hand direction in the body's frame: the idle's arm in the side plane (the same numbers
// give the very same drawing), then swung forward about the shoulder by fw
function armWrist(sx, q, B) {
    var a = q.a,
        b2 = a + q.bend,
        reach = 0.27 + 0.14 * Math.max(0, Math.sin(a / 2) - Math.sin(0.225)) + q.r,
        lift = Math.max(0, -Math.cos(a));
    var d = [sx * Math.sin(a) * reach, -Math.cos(a) * reach, 0.1 - 0.16 * lift],
        h = [sx * Math.sin(b2), -Math.cos(b2), 0];
    var c = Math.cos(q.fw),
        s = Math.sin(q.fw);
    var rx = function (v) {
        return [v[0], v[1] * c + v[2] * s, v[2] * c - v[1] * s];
    };
    if (q.fw) {
        d = rx(d);
        h = rx(h);
    }
    return { wr: [sx * (W / 2) + d[0], B + ARM_Y + d[1], d[2]], hd: h, tilt: q.tilt };
}

// P on the pose o (the idle's, which it replaces): the body, the arms and the face; the place and the feet
// wait for finish(), once the face has added his rest turn and the drag
function apply(o, P) {
    o.turn = P.view + P.tw;
    o.bob = P.bob;
    o.roll = P.roll;
    o.lean = P.lean;
    // he rocks about his hips, and leans about his feet
    o.fc = LEG;
    o.pv = [LEG, 0];
    var B = LEG + P.bob;
    o.armL = armWrist(-1, P.aL, B);
    o.armR = armWrist(1, P.aR, B);
    o.screen.eyes = P.eyes;
    o.screen.mouth = P.mouth;
    o.dance = { tw: P.tw, view: P.view, x: P.x, z: P.z, hop: P.hop, fL: P.fL, fR: P.fR };
}

function rotY(t, v) {
    var c = Math.cos(t),
        s = Math.sin(t);
    return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}
// The place and the feet in the world, from the final turn: the stance is the turn without the body's own
// twist. A foot on the ground stays where the stance puts it; off the ground (a hop) it goes with the hips.
function finish(o) {
    var d = o.dance;
    if (!d) return;
    var st = o.turn - d.tw,
        base = st - d.view,
        sh = rotY(st, [d.x, 0, d.z]);
    o.pos = [HOME[0] + sh[0], HOME[1] + d.hop, HOME[2] + sh[2]];
    var air = smooth(d.hop / 0.03);
    [-1, 1].forEach(function (sx) {
        var f = sx > 0 ? d.fR : d.fL,
            s = base + f.v,
            tuck = Math.min(1, f.h / 0.06);
        var planted = rotY(s, [(sx * W) / 4 + f.x, 0, f.z]),
            attached = rotY(o.turn, [(sx * W) / 4 + f.x, 0, f.z]);
        var p = [0, 1, 2].map(function (i) {
            return planted[i] + (attached[i] - planted[i]) * air;
        });
        // the short way round: after a spin his turn is a whole turn ahead of his stance
        var ft = s + (o.turn - s - 2 * Math.PI * Math.round((o.turn - s) / (2 * Math.PI))) * air;
        o[sx > 0 ? "footR" : "footL"] = {
            p: [HOME[0] + p[0] + sh[0] * air, d.hop + f.h, HOME[2] + p[2] + sh[2] * air],
            // a lifted foot hangs, its toe a little down, under a knee that comes forward
            f: rotY(ft, norm3([0, -0.45 * tuck, 1])),
            u: rotY(ft, norm3([0, 1, 0.45 * tuck])),
            knee: tuck,
            out: f.o,
        };
        // the hip of a lifted leg comes to the front of the box, as when he sits
        o[sx > 0 ? "legsR" : "legsL"] = 0.9 * tuck;
    });
    o.shadow = d.w === undefined ? 1 : d.w;
}
function norm3(v) {
    var l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
}

// The dance on the idle pose o at beat b. opt: seed, energy (0 to 1), w (how far he is into the dance, from the
// idle: 0 to 1), calm (how far into the gentle sway he does while he speaks), from (another beat it comes from:
// beat, seed, energy, k 0 to 1 of the way), move (one move alone, for tests: name, m, view), real (the moves
// with weight)
function pose(o, b, opt) {
    var E = opt.energy === undefined ? 0.5 : opt.energy,
        P;
    real = !!opt.real;
    if (opt.move) {
        var def = MOVES[opt.move.name];
        P = moveP(
            { name: opt.move.name, m: opt.move.m || 1, view: opt.move.view === undefined ? def.view : opt.move.view },
            b,
            E,
        );
    } else P = danceP(opt.seed || 0, E, b);
    // from another beat (a new song, a seek): its dance fades into this one
    if (opt.from && opt.from.k < 1) {
        var Ef = opt.from.energy === undefined ? 0.5 : opt.from.energy;
        P = mix(danceP(opt.from.seed || 0, Ef, opt.from.beat), P, opt.from.k * opt.from.k * (3 - 2 * opt.from.k));
    }
    if (opt.calm > 0) P = mix(P, calmP(b), opt.calm);
    var w = opt.w === undefined ? 1 : opt.w;
    if (w < 1) P = mix(idleP(o), P, w);
    apply(o, P);
    o.dance.w = w;
}

// The raise angle of each arm of a dance pose (a fall's keys start from them): from the shoulder to the wrist
function armAngles(o) {
    var B = LEG + (o.bob || 0);
    return [-1, 1].map(function (sx) {
        var q = (sx > 0 ? o.armR : o.armL) || {};
        if (!q.wr) return q.a === undefined ? 0.45 : q.a;
        return Math.atan2(sx * (q.wr[0] - (sx * W) / 2), B + ARM_Y - q.wr[1]);
    });
}

// Spider-Verse: how long the dance's freeze frame holds, in seconds, when it starts at beat b and bps beats
// go by each second: it cuts on the beat nearest HOLD_AIM, a strong one (even) when one falls between HOLD_LO
// and HOLD_HI, so the dance comes back on the music
var HOLD_AIM = 1.5,
    HOLD_LO = 1.3,
    HOLD_HI = 1.7;
function holdEnd(b, bps) {
    if (!(bps > 0)) return HOLD_AIM;
    var lo = Math.ceil(b + HOLD_LO * bps - 1e-9),
        hi = Math.floor(b + HOLD_HI * bps + 1e-9),
        aim = b + HOLD_AIM * bps,
        best = null,
        n;
    for (n = lo; n <= hi; n++) if (n % 2 === 0 && (best === null || Math.abs(n - aim) < Math.abs(best - aim))) best = n;
    if (best === null) {
        // no strong beat in the window: the nearest beat, of either kind
        best = Math.round(aim);
        if (best <= b) best += 1;
    }
    return (best - b) / bps;
}

// Spider-Verse: the freeze frame due between beats b0 (excluded) and b1, as a moment for the comic page, or null.
// Given the beats a second (bps), it holds until the beat holdEnd picks and pulses on the beat: beat is the
// beat it started on
function holdBetween(seed, E, b0, b1, bps) {
    if (!(b1 > b0)) return null;
    var found = setAt(seed, E, b1),
        at = found.set;
    if (!at.hold || found.index === 0) return null;
    var hb = at.from + at.hold.at;
    if (!(hb > b0 && hb <= b1)) return null;
    var wd = at.hold.word;
    var mo = {
        at: hb,
        len: 0.75,
        bg: wd.bg,
        word: [wd.word, 160, 318, wd.size, (seedOf(at.id + hb) & 1 ? 1 : -1) * 0.07, wd.ink],
    };
    if (bps > 0) {
        mo.hold = holdEnd(b1, bps);
        mo.beat = { b: b1, bps: bps };
    }
    return mo;
}

export {
    armAngles,
    calmP,
    danceP,
    FRONT,
    finish,
    holdBetween,
    holdEnd,
    idleP,
    MOVE_NAMES,
    MOVES,
    mirror,
    mix,
    pickSet,
    plan,
    pose,
    rng,
    SETS,
    seedOf,
    setAt,
};

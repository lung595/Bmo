// BMO on his skateboard: the board rolls in from the side, he hops on, does his tricks on the spot (one, or a
// combo without getting off), then kicks it away and it rolls out. A trick may fail: he lands badly and falls
// (one of the falls of acts.mjs) while the board shoots off on its own. plan() lays the act out once; pose()
// puts him and the board in place x seconds in. Everything is computed in a frame turned with his heading at
// rest and centred on where he stands; finish() takes it to the world once the face added his turn.
import { FALL_MOODS, fallKeys, fallMoment, gag } from "./acts.mjs";
import { boardLow, boardTopNear, DECK_Y } from "./board.mjs";
import { D, H, LEG, W } from "./dimensions.mjs";
import { clamp, lerp, n3, sstep } from "./geometry.mjs";
import { textWidth } from "./lettering.mjs";
import { legK, smooth, track } from "./motion.mjs";
import { keyPose, MOODS, tracksOf } from "./poses.mjs";
import { bodyXf } from "./projection.mjs";
import { HOME } from "./swap.mjs";

var PI = Math.PI,
    CENTRE = LEG + H / 2;

// The tricks: word (Spider-Verse's panel), len (seconds), air (the jump's height over the deck), the board's
// roll (about its length: kickflip +, heelflip -) and yaw (shove-it), turn (he and the board turn together),
// tuck (how far the feet leave the board), ground (a trick on the wheels), peak (the panel's moment),
// catchAt (where a bail starts), bails (the falls that fit)
// biome-ignore format: tables of keys and data read best as rows
var TRICKS = {
    ollie: { word: "OLLIE !", len: 1.15, air: 0.22, tuck: 0, bails: ["back", "sit"] },
    kickflip: { word: "KICKFLIP !", len: 1.2, air: 0.26, roll: 2 * PI, tuck: 1, bails: ["side", "roll"] },
    heelflip: { word: "HEELFLIP !", len: 1.2, air: 0.26, roll: -2 * PI, tuck: 1, bails: ["side", "roll"] },
    shove_it: { word: "POP SHOVE-IT !", len: 1.15, air: 0.24, yaw: -PI, tuck: 0.6, bails: ["back", "sit"] },
    tre_flip: { word: "360 FLIP !", len: 1.25, air: 0.28, roll: 2 * PI, yaw: -2 * PI, tuck: 1, bails: ["side", "roll", "dizzy"] },
    frontside_180: { word: "FRONTSIDE 180 !", len: 1.2, air: 0.24, turn: -PI, tuck: 0.15, bails: ["sit", "roll"] },
    backside_180: { word: "BACKSIDE 180 !", len: 1.2, air: 0.24, turn: PI, tuck: 0.15, bails: ["sit", "roll"] },
    manual: { word: "MANUAL !", len: 2.0, ground: true, peak: 1.0, catchAt: 1.25, bails: ["back", "sit"] },
    pivot: { word: "PIVOT !", len: 1.7, ground: true, turn: PI, peak: 0.8, catchAt: 0.9, bails: ["side", "sit"] }
};
var NAMES = Object.keys(TRICKS);
// the comic pages behind the panels, in turn
// biome-ignore format: tables of keys and data read best as rows
var PAGES = [[["#ff7a2a", "#f0522c", "#c9302a", "#fff2d6"], "#ffe23d"], [["#2a33b8", "#3d55e0", "#22d4e8", "#fffbe6"], "#ff2e6e"],
             [["#ff5fae", "#f0328c", "#c9207a", "#ffe9f4"], "#ffe23d"], [["#b8f03a", "#8ad62e", "#4fae3a", "#f6ffdc"], "#fff27a"]];
var ROLL_IN = 1.45,
    EXIT = 1.6,
    GAP = 0.12,
    AIR_CATCH = 0.74,
    LAND = 0.88;

// a name's letters, smaller for a long one so it fits the panel
function fitSize(word) {
    return Math.min(48, (280 * 7.3) / (textWidth(word) * 1.1));
}

// The act laid out: names (tricks, or none for one at random), bail (the index of the trick that fails, -1
// none, undefined: each fails one time in six), rnd (Math.random or a test's). Times in seconds into the act
function plan(names, bail, rnd, real) {
    rnd = rnd || Math.random;
    var list = (Array.isArray(names) ? names : names ? [names] : [])
        .filter(function (n) {
            return TRICKS[n];
        })
        .slice(0, 5);
    if (!list.length) list = [NAMES[Math.floor(rnd() * NAMES.length)]];
    if (bail === undefined) {
        bail = -1;
        for (var i = 0; i < list.length && bail < 0; i++) if (rnd() < 1 / 6) bail = i;
    }
    if (bail >= list.length) bail = -1;
    if (bail >= 0) list = list.slice(0, bail + 1);
    // h: his heading, bh and br: the board's yaw and roll, as each trick leaves them
    var segs = [],
        t = ROLL_IN,
        h = 0,
        bh = 0,
        br = 0;
    list.forEach(function (n) {
        var k = TRICKS[n];
        segs.push({ name: n, t0: t, len: k.len, h: h, bh: bh, br: br });
        h += k.turn || 0;
        bh += (k.turn || 0) + (k.yaw || 0);
        br += k.roll || 0;
        t += k.len + GAP;
    });
    var P = { segs: segs, exit: t, h: h, bh: bh, br: br, bail: null, len: t + EXIT, moments: [], real: !!real };
    if (bail >= 0) {
        var sg = segs[bail],
            tk = TRICKS[sg.name],
            kind = tk.bails[Math.floor(rnd() * tk.bails.length)],
            side = rnd() < 0.5 ? 1 : -1,
            at = sg.t0 + (tk.catchAt || AIR_CATCH);
        var reaction = ["vexed", "dazed", "laugh"][Math.floor(rnd() * 3)];
        var S = stateAt(P, at),
            pre = { screen: {} };
        apply(pre, S, 0);
        var keys = [
            {
                t: 0,
                flip: 0,
                roll: S.roll,
                lean: S.lean,
                sq: S.sq,
                lift: pre.skLift,
                turn: S.turn,
                armL: S.armL,
                armR: S.armR,
            },
        ].concat(fallKeys(kind, side));
        keys[keys.length - 1].mood = FALL_MOODS[reaction];
        P.bail = {
            at: at,
            kind: kind,
            side: side,
            reaction: reaction,
            tracks: tracksOf(keys),
            from: S,
            // the board goes on its way along its nose, or back
            dir: rnd() < 0.5 ? 1 : -1,
            // a flip that was not caught keeps turning a little
            spin: Math.sign(tk.roll || 0),
        };
        P.bail.upAt = at + keys[keys.length - 1].t;
        P.len = at + P.bail.tracks.len;
    }
    // a panel per trick landed; the one that fails gets the crash's alone
    segs.forEach(function (sg, i) {
        var tk = TRICKS[sg.name],
            pg = PAGES[i % PAGES.length];
        if (P.bail && i === bail) return;
        P.moments.push({
            at: sg.t0 + (tk.peak || 0.56),
            len: 0.8,
            bg: pg[0],
            word: [tk.word, 160, 318, fitSize(tk.word), i % 2 ? 0.06 : -0.06, pg[1]],
        });
    });
    if (P.bail) P.moments.push(Object.assign({}, fallMoment(P.bail.kind, P.bail.side), { at: P.bail.at + 0.4 }));
    return P;
}

// a track of keys [t, v] at x (a clamped spline: slow at each extreme)
function tr(keys, x) {
    return track(keys, x);
}
function bump(x, a, b) {
    var u = clamp((x - a) / (b - a), 0, 1);
    return Math.sin(PI * u);
}
// e: an ease out (fast, then slowing to a stop)
function easeOut(u) {
    u = clamp(u, 0, 1);
    return 1 - (1 - u) * (1 - u);
}

// The state x seconds into the act (outside a fall): the body (y: his feet's height when they stand,
// turn, lean, roll, sq, arms, mood), each foot (c: on what is under it, raise: tucked up, dx: out along
// the board), the board in this frame and w (how much the act holds him rather than the idle). P.real
// (Face.realism): the same act with weight (crouch: how far his knees bend)
function stateAt(P, x) {
    var S = {
        y: DECK_Y,
        turn: 0,
        lean: 0,
        roll: 0,
        sq: 1,
        armL: 0.5,
        armR: 0.5,
        mood: "happy",
        c: [1, 1],
        raise: [0, 0],
        dx: [0, 0],
        board: { p: [0, DECK_Y, 0], yaw: 0, roll: 0, pitch: 0, spin: 0 },
        w: 1,
        fromFeet: false,
        fx: [],
    };
    if (x < ROLL_IN) {
        // the board rolls in from the tail's side and stops under him; he hops on as it comes
        var d = -2.5 * (1 - easeOut(x / 1.05));
        S.board.p = [d, DECK_Y, 0];
        S.board.spin = (d + 2.5) / 0.03;
        var v = clamp((x - 0.3) / 0.65, 0, 1);
        S.y = x < 0.3 ? 0 : DECK_Y * smooth(v) + 0.2 * Math.sin(PI * v);
        S.sq = tr(
            [
                [0, 1],
                [0.1, 1],
                [0.28, 0.88],
                [0.38, 1.06],
                [0.65, 1],
                [0.93, 1],
                [1.01, 0.9],
                [1.3, 1],
            ],
            x,
        );
        S.lean = tr(
            [
                [0, 0],
                [0.28, 0.1],
                [0.45, -0.03],
                [0.93, 0],
                [1.01, 0.06],
                [1.35, 0],
            ],
            x,
        );
        var a = tr(
            [
                [0, 0.45],
                [0.28, 0.3],
                [0.45, 1.7],
                [0.92, 1.3],
                [1.4, 0.5],
            ],
            x,
        );
        S.armL = a;
        S.armR = a + 0.15 * bump(x, 0.35, 1.2);
        var c = tr(
            [
                [0, 1],
                [0.3, 1],
                [0.4, 0],
                [0.84, 0],
                [0.94, 1],
            ],
            x,
        );
        S.c = [c, c];
        S.raise = [0.05 * (1 - c), 0.05 * (1 - c)];
        S.w = smooth(clamp(x / 0.3, 0, 1));
        S.mood = x < 0.35 ? "" : "happy";
        S.fx = dust(x - 0.95, [0, 0, 0], 0.6);
        if (P.real) {
            // with weight: he bends his knees and swings his arms back, jumps (his middle flies a throw's
            // parabola, knees up), lands on bent knees, squashed, his arms dropping after him, and finds
            // his balance
            var kn = 0.05 * bump(x, 0.36, 0.93);
            S.y = x < 0.3 ? 0 : DECK_Y * v + 0.2 * 4 * v * (1 - v) + kn;
            S.crouch =
                kn +
                tr(
                    [
                        [0, 0],
                        [0.26, 0.08],
                        [0.34, 0],
                        [0.94, 0],
                        [1.03, 0.085],
                        [1.2, -0.006],
                        [1.4, 0],
                    ],
                    x,
                );
            S.sq = tr(
                [
                    [0, 1],
                    [0.26, 0.9],
                    [0.36, 1.1],
                    [0.62, 1.02],
                    [0.93, 1.05],
                    [1.0, 0.86],
                    [1.16, 1.04],
                    [1.4, 1],
                ],
                x,
            );
            S.lean = tr(
                [
                    [0, 0],
                    [0.26, 0.12],
                    [0.4, -0.05],
                    [0.9, 0.02],
                    [1.03, 0.11],
                    [1.2, -0.02],
                    [1.4, 0],
                ],
                x,
            );
            S.roll = tr(
                [
                    [0, 0],
                    [0.95, 0],
                    [1.06, -0.05],
                    [1.22, 0.025],
                    [1.4, 0],
                ],
                x,
            );
            S.armL = tr(
                [
                    [0, 0.45],
                    [0.26, 0.12],
                    [0.5, 1.9],
                    [0.93, 1.35],
                    [1.04, 0.75],
                    [1.18, 1.3],
                    [1.42, 0.6],
                ],
                x,
            );
            S.armR = S.armL + 0.3 * bump(x, 0.95, 1.42);
        }
        return S;
    }
    for (var i = 0; i < P.segs.length; i++) {
        var sg = P.segs[i];
        if (x < sg.t0 + sg.len + GAP) {
            S.turn = sg.h;
            S.board.yaw = sg.bh;
            S.board.roll = sg.br;
            if (x >= sg.t0) trick(S, TRICKS[sg.name], x - sg.t0, sg, P.real);
            return S;
        }
    }
    exit(S, x - P.exit, P);
    return S;
}

// a puff of dust under each truck as the wheels hit the ground, u seconds after
function dust(u, p, k) {
    if (u < 0 || u > 0.45) return [];
    var g = u / 0.45;
    return [-0.32, 0.32].map(function (dx) {
        return { p: [p[0] + dx * (1 + 0.5 * g), 0.03 + 0.05 * g, p[2] + 0.06], size: (0.03 + 0.04 * g) * k, a: 1 - g };
    });
}

// One trick, x seconds into it, from where the segment sg starts (his heading h, the board's bh and br)
function trick(S, k, x, sg, real) {
    var h = sg.h;
    if (k.ground) {
        groundTrick(S, k, x, sg, real);
        return;
    }
    var L = k.len;
    // the jump: up just before the pop (0.2), back on the deck at LAND; a flat top, so he hangs while the
    // board turns well under his feet, his legs long under him. With weight: his middle flies a throw's
    // parabola, and his knees come up under him while the board turns
    var hang = real
            ? function (x) {
                  var u = clamp((x - 0.22) / (LAND - 0.22), 0, 1);
                  return 1.1 * k.air * 4 * u * (1 - u) + 0.06 * bump(x, 0.3, LAND - 0.02);
              }
            : function (x) {
                  var u = clamp((x - 0.2) / (LAND - 0.2), 0, 1);
                  return k.air * (1 - Math.pow(1 - 2 * u, 4));
              },
        lift = hang(x);
    S.y = DECK_Y + lift;
    S.sq = tr(
        [
            [0, 1],
            [0.22, 0.88],
            [0.3, 1.08],
            [0.5, 1],
            [LAND - 0.02, 1],
            [LAND + 0.04, 0.88],
            [1.02, 1.04],
            [L, 1],
        ],
        x,
    );
    S.lean = tr(
        [
            [0, 0],
            [0.22, 0.12],
            [0.32, -0.04],
            [0.6, 0.04],
            [LAND, 0.1],
            [L, 0],
        ],
        x,
    );
    var a = tr(
        [
            [0, 0.5],
            [0.22, 0.25],
            [0.34, 2.1],
            [0.6, 1.6],
            [LAND, 1.1],
            [L, 0.5],
        ],
        x,
    );
    S.armL = a;
    S.armR = a + 0.25 * bump(x, 0.3, LAND);
    S.mood = x < 0.24 ? "happy" : x < 0.8 ? (k.roll || k.yaw ? "surprised" : "happy") : "happy";
    // the turn of a 180: a wind-up the other way first, then he and the board turn together
    var turn =
        (k.turn || 0) * smooth(clamp((x - 0.28) / 0.56, 0, 1)) -
        (k.turn ? (k.turn > 0 ? 0.22 : -0.22) * bump(x, 0, 0.36) : 0);
    S.turn = h + turn;
    // the board: on the ground until the pop (the tail snaps down, the nose up), then up with his feet,
    // a little under them while it flips, caught at AIR_CATCH and back on the ground at LAND
    var b = S.board,
        r = smooth(clamp((x - 0.36) / 0.36, 0, 1)),
        tuck = k.tuck || 0;
    b.pitch = tr(
        [
            [0, 0],
            [0.21, 0],
            [0.31, 0.45],
            [0.44, 0],
            [0.58, -0.05],
            [0.84, 0],
        ],
        x,
    );
    b.roll = sg.br + (k.roll || 0) * r;
    b.yaw = sg.bh + (k.yaw || 0) * r + turn;
    var lift0 = hang(0.31),
        gap =
            x < 0.31
                ? lift
                : tr(
                      [
                          [0.31, lift0],
                          [0.44, 0.19 * tuck],
                          [0.66, 0.19 * tuck],
                          [0.78, 0],
                      ],
                      x,
                  );
    b.p = [0, DECK_Y + lift - gap, 0];
    // the feet: on the deck, tucked up while it turns under them (off it before it starts to turn at 0.36: a
    // foot still half on a deck that is no longer under it dropped at once), then down on it again
    var c = tuck
        ? tr(
              [
                  [0, 1],
                  [0.3, 1],
                  [0.36, 0],
                  [0.66, 0],
                  [0.76, 1],
              ],
              x,
          )
        : 1;
    S.c = [c, c];
    S.raise = [0.03 * tuck * (1 - c), 0.03 * tuck * (1 - c)];
    S.fx = dust(x - LAND, [0, 0, 0], 1);
    if (!real) return;
    // with weight: a deep crouch, arms swung back; he throws himself up stretched, his arms after him; they
    // float at the top; he reaches for the deck with his legs, his knees take the landing a moment after the
    // squash, his arms drop and come out again for his balance, and he rises a little past his height
    S.crouch =
        0.06 * bump(x, 0.3, LAND - 0.02) +
        tr(
            [
                [0, 0],
                [0.2, 0.085],
                [0.28, -0.01],
                [0.4, 0],
                [LAND - 0.02, 0],
                [LAND + 0.08, 0.09],
                [L - 0.07, -0.008],
                [L, 0],
            ],
            x,
        );
    S.sq = tr(
        [
            [0, 1],
            [0.2, 0.88],
            [0.3, 1.1],
            [0.56, 1.02],
            [LAND - 0.03, 1.06],
            [LAND + 0.05, 0.84],
            [L - 0.09, 1.04],
            [L, 1],
        ],
        x,
    );
    S.lean = tr(
        [
            [0, 0],
            [0.2, 0.13],
            [0.32, -0.06],
            [0.6, 0.03],
            [LAND - 0.02, 0.05],
            [LAND + 0.07, 0.13],
            [L - 0.07, -0.02],
            [L, 0],
        ],
        x,
    );
    S.roll =
        (k.turn ? (k.turn > 0 ? 0.07 : -0.07) : 0.03) * bump(x, LAND, L) * Math.cos((2 * PI * (x - LAND)) / (L - LAND));
    var ar = tr(
        [
            [0, 0.5],
            [0.2, 0.1],
            [0.42, 2.3],
            [0.62, 1.85],
            [LAND, 1.5],
            [LAND + 0.1, 0.8],
            [L - 0.08, 1.25],
            [L, 0.55],
        ],
        x,
    );
    S.armL = ar;
    S.armR = ar + 0.3 * bump(x, 0.3, L);
}

// manual (on the back wheels, leaning back) and pivot (the nose up, a half turn on the spot)
function groundTrick(S, k, x, sg, real) {
    var b = S.board,
        h = sg.h;
    S.fromFeet = true;
    if (k.turn) {
        b.pitch = tr(
            [
                [0, 0],
                [0.2, 0],
                [0.4, 0.22],
                [1.25, 0.22],
                [1.4, 0],
            ],
            x,
        );
        var turn = k.turn * smooth(clamp((x - 0.35) / 0.9, 0, 1));
        S.turn = h + turn;
        b.yaw = sg.bh + turn;
        S.lean = tr(
            [
                [0, 0],
                [0.3, -0.12],
                [1.2, -0.1],
                [1.45, 0.06],
                [k.len, 0],
            ],
            x,
        );
        S.roll = tr(
            [
                [0, 0],
                [0.4, 0.08],
                [1.25, 0.06],
                [1.45, 0],
            ],
            x,
        );
        S.sq = tr(
            [
                [0, 1],
                [0.25, 0.94],
                [0.45, 1.02],
                [1.38, 1],
                [1.46, 0.9],
                [k.len, 1],
            ],
            x,
        );
        S.armL = tr(
            [
                [0, 0.5],
                [0.4, 1.5],
                [0.8, 1.9],
                [1.2, 1.4],
                [k.len, 0.5],
            ],
            x,
        );
        S.armR = tr(
            [
                [0, 0.5],
                [0.4, 2.0],
                [0.8, 1.5],
                [1.2, 1.8],
                [k.len, 0.5],
            ],
            x,
        );
    } else {
        b.pitch = tr(
            [
                [0, 0],
                [0.25, 0],
                [0.5, 0.2],
                [0.85, 0.17],
                [1.2, 0.22],
                [1.5, 0.18],
                [1.68, 0.2],
                [1.82, 0],
            ],
            x,
        );
        S.lean = tr(
            [
                [0, 0],
                [0.3, -0.06],
                [0.55, -0.16],
                [1.0, -0.2],
                [1.4, -0.15],
                [1.75, -0.18],
                [1.88, 0.06],
                [k.len, 0],
            ],
            x,
        );
        S.roll = tr(
            [
                [0, 0],
                [0.5, 0.1],
                [1.0, 0.13],
                [1.5, 0.09],
                [1.8, 0.02],
                [k.len, 0],
            ],
            x,
        );
        S.sq = tr(
            [
                [0, 1],
                [0.3, 0.94],
                [0.5, 1.02],
                [1.82, 1],
                [1.9, 0.9],
                [k.len, 1],
            ],
            x,
        );
        S.armL = tr(
            [
                [0, 0.5],
                [0.5, 1.4],
                [0.9, 1.7],
                [1.3, 1.3],
                [1.7, 1.6],
                [k.len, 0.5],
            ],
            x,
        );
        S.armR = tr(
            [
                [0, 0.5],
                [0.5, 1.9],
                [0.9, 1.5],
                [1.3, 1.9],
                [1.7, 1.4],
                [k.len, 0.5],
            ],
            x,
        );
    }
    S.mood = x < 0.3 ? "happy" : x < k.len - 0.3 ? "content" : "happy";
    // with weight: he rides it low on bent knees, and they take the wheels coming down
    if (real) {
        var down = k.turn ? 1.4 : 1.82;
        S.crouch = tr(
            [
                [0, 0],
                [0.3, 0.06],
                [down - 0.05, 0.045],
                [down + 0.09, 0.085],
                [k.len - 0.04, -0.005],
                [k.len, 0],
            ],
            x,
        );
    }
}

// The way off: a hop down to the ground, the front foot kicks the board away along its nose, then he turns
// back to his rest (a whole number of turns) and the idle takes him back
function exit(S, x, P) {
    var h = P.h,
        bh = P.bh,
        u = clamp((x - 0.18) / 0.38, 0, 1),
        back = 2 * PI * Math.round(h / (2 * PI));
    S.y = x < 0.18 ? DECK_Y : DECK_Y * (1 - smooth(u)) + 0.16 * Math.sin(PI * u);
    S.sq = tr(
        [
            [0, 1],
            [0.18, 0.9],
            [0.28, 1.06],
            [0.5, 1],
            [0.56, 0.9],
            [0.75, 1],
        ],
        x,
    );
    S.lean = tr(
        [
            [0, 0],
            [0.18, 0.08],
            [0.3, -0.05],
            [0.56, 0.06],
            [0.8, 0],
        ],
        x,
    );
    S.turn = h + (back - h) * smooth(clamp((x - 0.6) / 0.7, 0, 1));
    var c = tr(
        [
            [0, 1],
            [0.2, 1],
            [0.28, 0],
            [0.5, 0],
            [0.56, 1],
        ],
        x,
    );
    S.c = [c, c];
    S.raise = [0.05 * (1 - c), 0.05 * (1 - c)];
    // the foot on the nose's side kicks toward it
    var nose = Math.cos(bh - h) >= 0 ? 1 : -1,
        kick = 0.09 * nose * bump(x, 0.2, 0.46);
    S.dx = nose > 0 ? [0, kick] : [kick, 0];
    S.armL = tr(
        [
            [0, 0.5],
            [0.18, 0.3],
            [0.34, 1.5],
            [0.56, 1.0],
            [1.4, 0.45],
        ],
        x,
    );
    S.armR = tr(
        [
            [0, 0.5],
            [0.18, 0.3],
            [0.34, 1.7],
            [0.56, 1.1],
            [1.4, 0.45],
        ],
        x,
    );
    S.mood = x < 1.0 ? "happy" : "proud";
    if (P.real) {
        // with weight: the hop down is a throw's parabola from bent knees, and they take the ground
        var kn = 0.04 * bump(x, 0.22, 0.54);
        S.y = x < 0.18 ? DECK_Y : DECK_Y * (1 - u) + 0.16 * 4 * u * (1 - u) + kn;
        S.crouch =
            kn +
            tr(
                [
                    [0, 0],
                    [0.16, 0.07],
                    [0.24, 0],
                    [0.55, 0],
                    [0.64, 0.085],
                    [0.84, -0.006],
                    [1.0, 0],
                ],
                x,
            );
        S.sq = tr(
            [
                [0, 1],
                [0.16, 0.9],
                [0.26, 1.08],
                [0.5, 1.04],
                [0.6, 0.86],
                [0.78, 1.04],
                [1.0, 1],
            ],
            x,
        );
        S.lean = tr(
            [
                [0, 0],
                [0.16, 0.1],
                [0.3, -0.05],
                [0.64, 0.1],
                [0.82, -0.02],
                [1.0, 0],
            ],
            x,
        );
        S.armL = tr(
            [
                [0, 0.55],
                [0.16, 0.15],
                [0.38, 1.8],
                [0.56, 1.3],
                [0.66, 0.7],
                [0.82, 1.15],
                [1.4, 0.45],
            ],
            x,
        );
        S.armR = S.armL + 0.25 * bump(x, 0.2, 1.3);
    }
    S.w = 1 - smooth(clamp((x - 1.1) / 0.5, 0, 1));
    var d = 3.2 * easeOut((x - 0.27) / 1.2);
    S.board = { p: [d * Math.cos(bh), DECK_Y, -d * Math.sin(bh)], yaw: bh, roll: P.br, pitch: 0, spin: d / 0.03 };
    S.fx = dust(x - 0.56, [0, 0, 0], 0.5);
}

// The camera while he rides (projection.mjs's cam), w of the way from the usual one: a little further back,
// so he, his jump and the board stay in the sheet and in a comic panel
function camFor(w) {
    return [0, 0, 0, 1 - 0.16 * w, 0.3, 0, 10 * w];
}

// The body-frame place of each foot at rest
function restFoot(sx) {
    return [(sx * W) / 4, 0, 0];
}

// S on the pose o (the idle, its turn idleTurn): his body, his feet on what is under them, the board
function apply(o, S, idleTurn) {
    var w = S.w;
    o.turn = idleTurn * (1 - w) + S.turn;
    o.skTurn = S.turn;
    o.flip = 0;
    o.lean = S.lean;
    o.roll = S.roll;
    o.sq = S.sq;
    // (with weight) his knees bend: the box comes down over his feet
    if (S.crouch) o.bob = (o.bob || 0) - S.crouch * w;
    o.legs = 0;
    o.fc = CENTRE;
    o.pv = [CENTRE - 0.5, 0];
    var al = o.armL || { a: 0.45, bend: 0 },
        ar = o.armR || { a: 0.45, bend: 0 };
    o.armL = { a: lerp(al.a, S.armL, w), bend: lerp(al.bend || 0, 0.15, w) };
    o.armR = { a: lerp(ar.a, S.armR, w), bend: lerp(ar.bend || 0, 0.15, w) };
    if (w > 0.5) Object.assign(o.screen, MOODS[S.mood] || {});
    o.shadow = w;
    o.cam = camFor(w);
    var b = { p: S.board.p.slice(), yaw: S.board.yaw, roll: S.board.roll, pitch: S.board.pitch, spin: S.board.spin };
    var lo = boardLow(b);
    if (lo < 0) b.p[1] -= lo;
    // in this frame: he stands at the origin, turned by S.turn
    var lp = { turn: S.turn, lean: o.lean, roll: o.roll, flip: 0, sq: o.sq, fc: o.fc, pv: o.pv, pos: [0, S.y, 0] };
    var xf = bodyXf(lp),
        tops = [-1, 1].map(function (sx) {
            var f = xf.pt(restFoot(sx)),
                toe = xf.dir([0, 0, 1]);
            return boardTopNear(b, f[0] + toe[0] * 0.04, f[2] + toe[2] * 0.04, 0.07);
        });
    if (S.fromFeet) {
        // on the wheels: he stands on the lower foot, the other one bends
        lp.pos[1] = Math.min(tops[0] === null ? DECK_Y : tops[0], tops[1] === null ? DECK_Y : tops[1]);
        xf = bodyXf(lp);
    }
    o.pos = [HOME[0], lp.pos[1], HOME[2]];
    o.skLift = lp.pos[1];
    o.skFeet = {};
    [-1, 1].forEach(function (sx, i) {
        var q = restFoot(sx);
        q = [q[0] + S.dx[i], S.raise[i], 0];
        var f = xf.pt(q),
            top = tops[i],
            y = lerp(f[1], top === null ? 0 : top, S.c[i]);
        if (top !== null) y = Math.max(y, top + 0.004);
        y = Math.max(y, 0);
        o.skFeet[sx] = xf.inv([f[0], y, f[2]]);
    });
    o.skBoard = b;
    o.skFx = S.fx;
}

// The act's pose x seconds in, on the idle pose o
function pose(o, P, x) {
    var idleTurn = o.turn;
    if (!P.bail || x < P.bail.at) {
        apply(o, stateAt(P, x), idleTurn);
        return;
    }
    // the bail: he falls from where he was (the fall's keys) while the board shoots off
    var B = P.bail,
        u = x - B.at,
        K = B.tracks;
    o.turn = idleTurn * sstep((u - (K.len - 0.5)) / 0.5);
    keyPose(o, K, u);
    gag(o, "fall", B.kind, u);
    o.shadow = Math.min(1, (K.len - u) / 0.25);
    o.cam = camFor(1 - sstep((u - (K.len - 0.5)) / 0.5));
    o.skTurn = o.turn;
    if (u < 0.3) {
        var from = B.from,
            pre = { screen: {} };
        apply(pre, from, 0);
        o.skFeet = feetBlend(pre.skFeet, smooth(u / 0.3), o);
    }
    var b0 = B.from.board,
        k = B.dir,
        f = B.from;
    var d = 3.4 * u,
        dir = [Math.cos(b0.yaw) * k, 0, -Math.sin(b0.yaw) * k];
    var b = {
        p: [b0.p[0] + dir[0] * d, Math.max(DECK_Y, f.y - 0.05 + 0.5 * u - 3 * u * u), b0.p[2] + dir[2] * d],
        yaw: b0.yaw + 0.6 * k * u,
        roll: b0.roll + B.spin * 3 * (1 - Math.exp(-3 * u)),
        pitch: (b0.pitch || 0) * Math.exp(-6 * u),
        spin: (k * d) / 0.03,
    };
    var lo = boardLow(b);
    if (lo < 0) b.p[1] -= lo;
    o.skBoard = u < 1.4 ? b : null;
}

// the feet from where they were (body frame) to where the pose o has them (under the hips, or out in front
// when he lands on his bottom, as body.mjs draws them), k of the way
function feetBlend(from, k, o) {
    var out = {},
        B = LEG + (o.bob || 0);
    [-1, 1].forEach(function (sx) {
        var kl = legK(o, sx),
            r = [(sx * W) / 4, kl * B, kl * (D / 2 + LEG * 1.2)],
            q = from[sx];
        out[sx] = [lerp(q[0], r[0], k), lerp(q[1], r[1], k), lerp(q[2], r[2], k)];
    });
    return out;
}

// A hard pull knocked him off while he rode: his feet go back under him, x seconds into the fall (len
// long), and the camera comes back at its end
function feetFrom(o, from, x, len) {
    if (!from) return;
    if (x < 0.3) o.skFeet = feetBlend(from, smooth(x / 0.3), o);
    o.cam = camFor(1 - sstep((x - (len - 0.5)) / 0.5));
}

// The board on its own after a hard pull: it flies off toward the pull (dir, in the world) and lands on its
// side; L: the board in the world when it left, x seconds ago
function loose(o, L, x) {
    if (x > 1.5) return;
    var b0 = L.b,
        r0 = b0.roll || 0,
        side = L.dir[0] >= 0 ? 1 : -1,
        to = PI / 2 + PI * Math.round((r0 + side * 0.8 - PI / 2) / PI);
    var d = 2.4 * x;
    var b = {
        p: [b0.p[0] + L.dir[0] * d, b0.p[1] + 0.9 * x - 4 * x * x, b0.p[2] + L.dir[2] * d],
        yaw: b0.yaw + 1.2 * x * side,
        roll: lerp(r0, to, smooth(clamp(x / 0.35, 0, 1))),
        pitch: 0,
        spin: (b0.spin || 0) + 40 * x,
    };
    var lo = boardLow(b);
    if (lo < 0) b.p[1] -= lo;
    o.board = b;
}

// In the world, once the face added his turn at rest and the drag: the board, his feet, the dust
function finish(o) {
    if (o.skTurn === undefined) return;
    var F = o.turn - o.skTurn,
        cf = Math.cos(F),
        sf = Math.sin(F);
    var R = function (q) {
        return [HOME[0] + q[0] * cf + q[2] * sf, q[1], HOME[2] - q[0] * sf + q[2] * cf];
    };
    if (o.skBoard) {
        var b = o.skBoard;
        o.board = { p: R(b.p), yaw: b.yaw + F, roll: b.roll, pitch: b.pitch, spin: b.spin };
    }
    if (o.skFeet) {
        var xf = bodyXf(o);
        // toes forward, or up with the legs out in front (a fall onto his bottom)
        [-1, 1].forEach(function (sx) {
            var kl = legK(o, sx);
            o[sx > 0 ? "footR" : "footL"] = {
                p: xf.pt(o.skFeet[sx]),
                f: xf.dir(n3([0, kl, 1 - kl])),
                u: xf.dir(n3([0, 1 - kl, -kl])),
            };
        });
    }
    if (o.skFx && o.skFx.length)
        o.fx = (o.fx || []).concat(
            o.skFx.map(function (f) {
                return Object.assign({}, f, { p: R(f.p) });
            }),
        );
}

// The IPC's words: a trick, a list of them ("kickflip,heelflip"), random, combo (three at random), bail (one
// at random that fails). ":bail" after a trick makes it fail, ":clean" lands them all; else each fails one
// time in six. Gives names and bail, as plan() takes them
function parseWords(arg, rnd) {
    rnd = rnd || Math.random;
    var pick = function () {
        return NAMES[Math.floor(rnd() * NAMES.length)];
    };
    var a = String(arg || "random")
        .trim()
        .toLowerCase();
    if (a === "combo") return { names: [pick(), pick(), pick()], bail: undefined };
    if (a === "bail") return { names: [pick()], bail: 0 };
    var names = [],
        bail;
    a.split(/[,+ ]+/).forEach(function (w) {
        var p = w.split(":"),
            n = p[0] === "random" ? pick() : p[0].replace(/-/g, "_");
        if (!TRICKS[n]) return;
        if (p[1] === "bail" && !(bail >= 0)) bail = names.length;
        else if (p[1] === "clean" && bail === undefined) bail = -1;
        names.push(n);
    });
    if (!names.length) names = [pick()];
    return { names: names, bail: bail };
}

export { camFor, feetFrom, finish, loose, NAMES, parseWords, plan, pose, stateAt, TRICKS };

// BMO's skateboard, a real object in the face's projection: its geometry (the deck with its kicktails, the
// trucks, the wheels), where its points are for a pose, and its drawing in the face's ink. In its own frame:
// x along it (the nose at +x), y up from the deck's top, z across.
import { a3, circle, hull, rrect } from "./geometry.mjs";
import { C, line, MONO, poly, stroke } from "./ink.mjs";

// BW: the deck's width, BT its thickness; the trucks at +-TRUCK, the axles AXLE under the deck's top, the
// wheels' radius WHEEL; standing on the ground, the deck's top is DECK_Y up
var BW = 0.26,
    BT = 0.025,
    TRUCK = 0.3,
    AXLE = 0.075,
    WHEEL = 0.03,
    DECK_Y = AXLE + WHEEL;
// biome-ignore format: tables of keys and data read best as rows
var BC = { top: "#4a2c1d", stripe: "#f08a24", under: "#f5b335", edge: "#a8642c", truck: "#e5482d",
           wheel: "#dfe3e4", hub: "#9aa3a6", bone: "#f4ecd8", horn: "#e6d6b0" };

// the deck's half width at x: half rounds at the ends; its kicktails bend up past +-0.3
function deckW(x) {
    var a = Math.abs(x);
    return a <= 0.37 ? BW / 2 : (BW / 2) * Math.sqrt(Math.max(0, 1 - Math.pow((a - 0.37) / 0.13, 2)));
}
function kick(x) {
    return Math.max(0, Math.abs(x) - 0.3) * 0.25;
}
// the outline of the deck's top, round the board, and of its bottom
var DECK = (function () {
    var xs = [0.5, 0.49, 0.47, 0.44, 0.41, 0.37, 0.3, 0.15, 0, -0.15, -0.3, -0.37, -0.41, -0.44, -0.47, -0.49, -0.5],
        top = [];
    xs.forEach(function (x) {
        top.push([x, kick(x), deckW(x)]);
    });
    xs.slice()
        .reverse()
        .forEach(function (x) {
            top.push([x, kick(x), -deckW(x)]);
        });
    return {
        top: top,
        bot: top.map(function (q) {
            return [q[0], q[1] - BT, q[2]];
        }),
    };
})();

// b: p (the deck top's middle in the world), yaw (about the upright), roll (about its length, through the
// deck's middle; + takes the top toward +z), pitch (nose up > 0, about the wheels of the truck that stays
// down, so a pitched board stands on those wheels)
function boardXf(b) {
    var yaw = b.yaw || 0,
        pitch = b.pitch || 0,
        roll = b.roll || 0;
    var cy = Math.cos(yaw),
        sy = Math.sin(yaw),
        cp = Math.cos(pitch),
        sp = Math.sin(pitch),
        cr = Math.cos(roll),
        sr = Math.sin(roll);
    var px = pitch >= 0 ? -TRUCK : TRUCK,
        py = -DECK_Y;
    var r = function (q, k) {
        var y0 = q[1] + (BT / 2) * k,
            y = y0 * cr - q[2] * sr - (BT / 2) * k,
            z = y0 * sr + q[2] * cr;
        var dx = q[0] - px * k,
            dy = y - py * k,
            x2 = px * k + dx * cp - dy * sp,
            y2 = py * k + dx * sp + dy * cp;
        return [x2 * cy + z * sy, y2, -x2 * sy + z * cy];
    };
    return {
        pt: function (q) {
            return a3(b.p, r(q, 1));
        },
        dir: function (n) {
            return r(n, 0);
        },
    };
}

// Points round the whole board in its frame: both faces of the deck on a grid, and each wheel's rim
var SAMPLES = (function () {
    var out = [];
    for (var i = 0; i <= 20; i++) {
        var x = -0.5 + i * 0.05,
            w = deckW(x);
        [-1, -0.5, 0, 0.5, 1].forEach(function (k) {
            out.push([x, kick(x), k * w], [x, kick(x) - BT, k * w]);
        });
    }
    [-TRUCK, TRUCK].forEach(function (x) {
        [-0.127, -0.1, 0.1, 0.127].forEach(function (z) {
            for (var a = 0; a < 8; a++)
                out.push([x + WHEEL * Math.cos((a * Math.PI) / 4), -AXLE + WHEEL * Math.sin((a * Math.PI) / 4), z]);
        });
    });
    return out;
})();
function boardPoints(b) {
    var X = boardXf(b);
    return SAMPLES.map(X.pt);
}
// its lowest point's height
function boardLow(b) {
    var lo = 1e9;
    boardPoints(b).forEach(function (q) {
        lo = Math.min(lo, q[1]);
    });
    return lo;
}
// the height of its highest point within r of (x, z) seen from above, or null when it is not there
function boardTopNear(b, x, z, r) {
    var hi = null;
    boardPoints(b).forEach(function (q) {
        if (Math.hypot(q[0] - x, q[2] - z) <= r && (hi === null || q[1] > hi)) hi = q[1];
    });
    return hi;
}

// Under the deck: a horned skull (an emblem of BMO's own), its top toward the nose, inked like the rest.
// Coordinates on the deck's bottom face: along it, then across it
function emblem(ctx, E, ink) {
    poly(ctx, E(circle(0, 0, 0.112)), BC.top, true, ink * 0.8);
    // the horns: they leave the skull's temples and curl forward and out
    [-1, 1].forEach(function (k) {
        var h = [
            [0.03, k * 0.04],
            [0.065, k * 0.062],
            [0.098, k * 0.085],
            [0.112, k * 0.068],
            [0.092, k * 0.05],
            [0.062, k * 0.028],
        ];
        poly(ctx, E(h), BC.horn, true, ink * 0.7);
    });
    // the cranium and the jaw, one outline round both
    var head = circle(0.012, 0, 0.056, 0.058),
        jaw = rrect(-0.046, 0, 0.044, 0.068, 0.014);
    stroke(
        ctx,
        function (g) {
            [head, jaw].forEach(function (sh) {
                var q = E(sh);
                g.moveTo(q[0][0], q[0][1]);
                q.forEach(function (p) {
                    g.lineTo(p[0], p[1]);
                });
                g.closePath();
            });
        },
        ink * 1.4,
        C.ink,
    );
    poly(ctx, E(head), BC.bone, false);
    poly(ctx, E(jaw), BC.bone, false);
    // the eyes, the nose, the teeth
    [-1, 1].forEach(function (k) {
        poly(ctx, E(circle(0.006, k * 0.024, 0.02, 0.016)), C.ink, false);
    });
    poly(
        ctx,
        E([
            [-0.022, 0],
            [-0.036, -0.009],
            [-0.036, 0.009],
        ]),
        C.ink,
        false,
    );
    [-0.017, 0, 0.017].forEach(function (w) {
        var q = E([
            [-0.054, w],
            [-0.072, w],
        ]);
        line(ctx, q[0], q[1], ink * 0.7, C.ink);
    });
}

// The board b in the view v (s pixels a unit, ink the line's width), with its shadow on the ground
function drawBoard(ctx, v, s, ink, b) {
    var X = boardXf(b),
        P = function (q) {
            return v.p(X.pt(q));
        },
        up = v.facing(X.dir([0, 1, 0]));
    var top = DECK.top.map(P),
        bot = DECK.bot.map(P);
    // its shadow straight under it, fainter as it leaves the ground
    if (!MONO) {
        var lo = boardLow(b);
        ctx.globalAlpha = 0.2 * (b.a === undefined ? 1 : b.a) * Math.max(0, 1 - 2.2 * Math.max(0, lo));
        if (ctx.globalAlpha > 0.01)
            poly(
                ctx,
                hull(
                    DECK.top.map(function (q) {
                        var w = X.pt(q);
                        return v.p([w[0], 0, w[2]]);
                    }),
                ),
                "#000000",
                false,
            );
        ctx.globalAlpha = 1;
    }
    // the trucks and the wheels, the far ones first; the wheels turn with spin (a mark on each cap)
    var gear = function () {
        var items = [];
        [-TRUCK, TRUCK].forEach(function (x) {
            items.push({
                d: v.depth(X.pt([x, -AXLE, 0])),
                f: function () {
                    var a = P([x, -AXLE, -0.1]),
                        c = P([x, -AXLE, 0.1]),
                        m = P([x, -AXLE, 0]),
                        base = P([x, -BT, 0]);
                    line(ctx, base, m, 0.04 * s + 2 * ink, C.ink, "butt");
                    line(ctx, a, c, 0.024 * s + 2 * ink, C.ink);
                    line(ctx, base, m, 0.04 * s, BC.truck, "butt");
                    line(ctx, a, c, 0.024 * s, BC.truck);
                },
            });
            [-1, 1].forEach(function (sz) {
                var i = [x, -AXLE, sz * 0.1],
                    o = [x, -AXLE, sz * 0.127];
                items.push({
                    d: v.depth(X.pt(o)),
                    f: function () {
                        var a = P(i),
                            c = P(o),
                            out = v.depth(X.pt(o)) > v.depth(X.pt(i)),
                            cz = out ? o[2] : i[2],
                            cap = out ? c : a,
                            sp = b.spin || 0;
                        line(ctx, a, c, 2 * WHEEL * s + 2 * ink, C.ink);
                        line(ctx, a, c, 2 * WHEEL * s, BC.wheel);
                        poly(ctx, circle(cap[0], cap[1], WHEEL * s * 0.4), BC.hub, false);
                        line(
                            ctx,
                            cap,
                            P([x + WHEEL * 0.85 * Math.cos(sp), -AXLE + WHEEL * 0.85 * Math.sin(sp), cz]),
                            ink * 0.8,
                            C.ink,
                        );
                    },
                });
            });
        });
        items
            .sort(function (p, q) {
                return p.d - q.d;
            })
            .forEach(function (it) {
                it.f();
            });
    };
    if (up) gear();
    // the deck: both faces and the edge between, all outlined first, then filled, so one ink line goes round it
    var shapes = [top, bot];
    for (var i = 0; i < top.length; i++) {
        var j = (i + 1) % top.length;
        shapes.push([top[i], top[j], bot[j], bot[i]]);
    }
    stroke(
        ctx,
        function (g) {
            shapes.forEach(function (sh) {
                g.moveTo(sh[0][0], sh[0][1]);
                sh.forEach(function (p) {
                    g.lineTo(p[0], p[1]);
                });
                g.closePath();
            });
        },
        2 * ink,
        C.ink,
    );
    shapes.forEach(function (sh) {
        poly(ctx, sh, BC.edge, false);
    });
    poly(ctx, up ? top : bot, up ? BC.top : BC.under, true, ink * 0.7);
    if (up) {
        // one orange stripe along the top
        var st = [-0.46, -0.3, 0, 0.3, 0.46].map(function (x) {
            return [x, kick(x) + 0.002];
        });
        poly(
            ctx,
            st
                .map(function (q) {
                    return P([q[0], q[1], 0.024]);
                })
                .concat(
                    st
                        .slice()
                        .reverse()
                        .map(function (q) {
                            return P([q[0], q[1], -0.024]);
                        }),
                ),
            BC.stripe,
            false,
        );
    } else
        emblem(
            ctx,
            function (pts) {
                return pts.map(function (q) {
                    return P([q[0], -BT - 0.002, q[1]]);
                });
            },
            ink,
        );
    if (!up) gear();
}

export { BC, boardLow, boardPoints, boardTopNear, boardXf, DECK_Y, drawBoard, TRUCK };

// BMO's winter sweater, December to February, after the user's photo: a real garment over his box, drawn like his
// body (flat fills, black ink). A knitted tube that stands off the box on every side, softer and rounder at its
// corners and bulging at its middle, from under his bottom to just under his screen, which stays bare with all of him
// above it: a thick red collar of fat ribs there, a hem of the same at the bottom; green wool with a stitch texture,
// pale dots, a snowman and a twig knitted into its front; fat striped sleeves with ribbed cuffs, puffed at the
// shoulder, over his rubber-hose arms (body.mjs draws them along each arm: sleeve()). Its back lifts off his battery
// hatch during the swap (lift). putOn() is the scene where it falls on his head and he pulls it down, takeOff() the
// one where he pulls it off and puts it away; wardrobe() says when he wears it and which scene is due.
import { ARM_Y, D, LEG, RND, W } from "./dimensions.mjs";
import { circle, clamp, hull, lerp, mix3, n3, rrect, shade } from "./geometry.mjs";
import { C, dots, line, MONO, poly, stroke } from "./ink.mjs";
import { idleArm, smooth } from "./motion.mjs";

// The wool, from the photo
// biome-ignore format: tables of keys and data read best as rows
var K = { front: "#2a9a14", side: "#1f7f0f", back: "#24890f", red: "#bd2a0e", redSide: "#97200b", stripe: "#0f4c18",
          dot: "#cdf28a", inside: "#0f3d09", snow: "#fbfbf6", scarf: "#a5121a", carrot: "#f08a2c", twig: "#a8823e" };
var GREEN = { front: K.front, side: K.side, back: K.back, rim: "#34ad1c" },
    RED = { front: K.red, side: K.redSide, back: K.redSide, rim: "#d0381a" };

// Its pieces: from y0 to y1 above his bottom, standing t off the box at their ends and t + bulge at their middle,
// in rows (the bulge's)
// (the photo's proportions: the collar a little under his screen, which starts 0.55 up, as thick as the hem)
var HEM = [-0.03, 0.04, 0.042, 0.008, 2],
    WOOL = [0.004, 0.46, 0.04, 0.032, 6],
    COLLAR = [0.452, 0.528, 0.052, 0.014, 2];
// A sleeve starts this far up his side over the arm's socket, as the photo's start just under the collar
var PUFF = 0.08;
// During the battery swap its back lifts clear of the hatch (0.3 to 0.62 up his back): its hem this high, bunched
// up under its collar, which lifts this high, over the hatch's top
var LIFT = 0.6,
    CLIFT = 0.18;
// a knitted dot, an octagon: small enough that more corners would not show
var DOT = [0, 1, 2, 3, 4, 5, 6, 7].map(function (k) {
    return [0.012 * Math.cos((k * Math.PI) / 4), 0.012 * Math.sin((k * Math.PI) / 4)];
});
// a sleeve is this many times as thick as an arm
export var SLEEVE_W = 3.5;
// a sleeve covers this share of an arm: under its red shoulder, dark green and red stripes ending in the red cuff
// (where each ends, a share of the way from the shoulder to the cuff's end)
var SLEEVE = 0.9,
    BANDS = [0.3, 0.55, 0.8, 1],
    // its cuff, the last of them, is snug round his wrist: this share of the sleeve's width, the sleeve gathered
    // into it, so that the hand comes out of its mouth whichever way the arm points
    CUFF = 0.6;

// biome-ignore format: tables of keys and data read best as rows
var FRONT_DOTS = [[-0.24, 0.38], [-0.25, 0.27], [-0.25, 0.15], [0.06, 0.37], [0.22, 0.36], [0.13, 0.25], [0.25, 0.22],
                  [0.04, 0.11], [0.24, 0.08], [-0.01, 0.25]],
    SIDE_DOTS = [[-0.12, 0.42], [0.08, 0.4], [-0.02, 0.3], [0.13, 0.27], [-0.13, 0.22], [0.1, 0.1], [-0.07, 0.07]],
    BACK_DOTS = [[-0.2, 0.41], [-0.03, 0.4], [0.14, 0.42], [-0.12, 0.3], [0.06, 0.29], [0.21, 0.27], [-0.22, 0.17],
                 [-0.04, 0.16], [0.13, 0.15], [-0.13, 0.05], [0.05, 0.05], [0.21, 0.07]];

// The winter a date is in: the year of its December (2026 from December 2026 to February 2027), -1 out of it
export function winterOf(date) {
    var m = date.getMonth();
    return m === 11 ? date.getFullYear() : m <= 1 ? date.getFullYear() - 1 : -1;
}
// From December 1 to the end of February
export function winterSeason(date) {
    return winterOf(date) >= 0;
}

// What he wears now and the scene due at his next appearance, from what winter.json remembers (state: on, he wears
// it, since the winter winter; null: nothing yet), the date and Settings › Appearance › Winter outfit (setting).
// wear: drawn at rest; scene: "sweater" (he puts it on: once a winter, and again when the setting is turned back
// on), "sweaterOff" (the first time he shows after February, he takes it off and puts it away) or ""; after: what to
// remember once the scene has played, or at once when there is none (the setting turned off: he wears nothing).
export function wardrobe(state, date, setting) {
    var w = winterOf(date),
        on = !!(state && state.on),
        last = state && typeof state.winter === "number" ? state.winter : -1;
    if (!setting) return { wear: false, scene: "", after: { on: false, winter: last } };
    if (w >= 0)
        return on && last === w
            ? { wear: true, scene: "", after: state }
            : { wear: false, scene: "sweater", after: { on: true, winter: w } };
    return on
        ? { wear: true, scene: "sweaterOff", after: { on: false, winter: last } }
        : { wear: false, scene: "", after: state };
}

// How far its back is lifted at depth z (the swap's lift, 0 to 1), k the most (LIFT by default): all of it on his
// back, none from his sides' middle forward
function liftAt(g, z, k) {
    return g.lift ? g.lift * (k === undefined ? LIFT : k) * smooth(clamp(-z / (D / 2 + 0.04), 0, 1)) : 0;
}

// How far a piece stands off the box at f (0 its bottom, 1 its top)
function off(p, f) {
    return p[2] + p[3] * Math.sin(Math.PI * clamp(f, 0, 1));
}
function wool(y) {
    return off(WOOL, (y - WOOL[0]) / (WOOL[1] - WOOL[0]));
}

// The tube's section: a rounded rectangle of half sizes hx, hz, corners of radius r, 7 points a corner and m along
// each wall (to follow the swap's lift), each with its outward normal (x, z)
function section(hx, hz, r, m) {
    var pts = [],
        cs = [
            [hx - r, hz - r],
            [-hx + r, hz - r],
            [-hx + r, -hz + r],
            [hx - r, -hz + r],
        ];
    for (var c = 0; c < 4; c++) {
        for (var k = 0; k <= 6; k++) {
            var a = ((c + k / 6) * Math.PI) / 2;
            pts.push({ x: cs[c][0] + r * Math.cos(a), z: cs[c][1] + r * Math.sin(a), n: [Math.cos(a), Math.sin(a)] });
        }
        // and along the straight wall to the next corner, so a wall can follow the swap's lift
        var b = ((c + 1) * Math.PI) / 2,
            nb = [Math.cos(b), Math.sin(b)],
            next = cs[(c + 1) % 4];
        for (k = 1; k <= (m || 0); k++)
            pts.push({
                x: lerp(cs[c][0], next[0], k / (m + 1)) + r * nb[0],
                z: lerp(cs[c][1], next[1], k / (m + 1)) + r * nb[1],
                n: nb,
            });
    }
    return pts;
}
// its section at a height: t off the box, its corners rounder than the box's (never inside them)
function sectionAt(t, m) {
    return section(W / 2 + t, D / 2 + t, RND + t + 0.02, m);
}
// the box's own, and with points along its walls
var INNERS = [section(W / 2, D / 2, RND, 0), section(W / 2, D / 2, RND, 4)];

function path(pts) {
    return function (c) {
        c.moveTo(pts[0][0], pts[0][1]);
        for (var i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    };
}

// Clips to all but his box's outline: what lies behind his box from the viewer
function outsideBox(ctx, g) {
    var b = [],
        a = 0,
        R = 1e5,
        frame = [
            [-R, -R],
            [R, -R],
            [R, R],
            [-R, R],
        ];
    [-1, 1].forEach(function (x) {
        [-1, 1].forEach(function (z) {
            b.push(g.L([(x * W) / 2, g.lo, (z * D) / 2]), g.L([(x * W) / 2, g.hi, (z * D) / 2]));
        });
    });
    var h = hull(b);
    for (var i = 0; i < h.length; i++) a += h[i][0] * h[(i + 1) % h.length][1] - h[(i + 1) % h.length][0] * h[i][1];
    // the frame goes round the other way from the outline: the outline is a hole in it
    if (a > 0) frame.reverse();
    ctx.beginPath();
    [frame, h].forEach(function (pts) {
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (var k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
        ctx.closePath();
    });
    ctx.clip();
}

// One piece of the tube: the far walls' inside where an open end shows it, the near walls in their tones, their
// ink (the silhouette, the folds where two sides meet, ribs on a band) and its open end's rim (end: 1 its top, -1
// its bottom, 0 none), the wool's thickness. lifted: how high the swap's lift takes its bottom and its top (none: not
// at all)
function ring(ctx, g, p, cols, ribs, end, lifted) {
    var rows = p[4],
        // walls split only while the swap lifts it (a wall's points are on its line: the same outline)
        m = lifted && g.lift ? 4 : 0,
        seams = [],
        INNER = INNERS[m ? 1 : 0],
        n = INNER.length,
        ys = [],
        secs = [],
        P = [],
        i,
        k;
    for (k = 0; k <= rows; k++) {
        ys.push(g.y + lerp(p[0], p[1], k / rows));
        secs.push(sectionAt(off(p, k / rows), m));
    }
    // a row's height at a point of its section, lifted or not
    var Y = function (k, q) {
        return lifted && g.lift ? ys[k] + liftAt(g, q.z, lerp(lifted[0], lifted[1], k / rows)) : ys[k];
    };
    for (k = 0; k <= rows; k++)
        P.push(
            secs[k].map(function (q) {
                return g.L([q.x, Y(k, q), q.z]);
            }),
        );
    var seg = secs[0].map(function (q, i) {
        var r = secs[0][(i + 1) % n],
            nx = q.n[0] + r.n[0],
            nz = q.n[1] + r.n[1];
        // the tone of the box's face under it: a corner takes its nearer face's, or the other one's when the box
        // does not show that face (no sliver of side where the box shows none)
        var fz = nz > 0 ? "front" : "back",
            nzOn = g.up([0, 0, nz > 0 ? 1 : -1]),
            nxOn = g.up([nx > 0 ? 1 : -1, 0, 0]),
            face = Math.abs(nz) > Math.abs(nx) ? (nzOn || !nxOn ? fz : "side") : nxOn || !nzOn ? "side" : fz;
        return { vis: g.up([nx, 0, nz]), face: face };
    });
    var quad = function (sec, ya, yb, j) {
        var q = sec[j],
            r = sec[(j + 1) % n];
        return [g.L([q.x, ya, q.z]), g.L([r.x, ya, r.z]), g.L([r.x, yb, r.z]), g.L([q.x, yb, q.z])];
    };
    var top = g.up([0, 1, 0]),
        bot = g.up([0, -1, 0]);
    // through an open end, the inside of the far walls where the box does not fill the tube
    [
        [top, Math.max(ys[0], g.hi), ys[rows], secs[rows]],
        [bot, ys[0], Math.min(ys[rows], g.lo), secs[0]],
    ].forEach(function (e) {
        if (!e[0] || e[2] <= e[1]) return;
        for (i = 0; i < n; i++) if (!seg[i].vis) poly(ctx, quad(INNER, e[1], e[2], i), K.inside, false);
    });

    // the near walls: one run of the sides that face the viewer, cut where the tone changes
    var s = -1,
        run = [];
    for (i = 0; i < n; i++) if (seg[i].vis && !seg[(i + n - 1) % n].vis) s = i;
    if (s < 0 && seg[0].vis) s = 0;
    if (s >= 0) for (i = s; seg[i % n].vis && run.length < n; i++) run.push(i % n);
    var groups = [];
    run.forEach(function (i) {
        var last = groups[groups.length - 1];
        if (last && last.face === seg[i].face) last.idx.push(i);
        else groups.push({ face: seg[i].face, idx: [i] });
    });
    var column = function (i) {
        return P.map(function (row) {
            return row[i];
        });
    };
    groups.forEach(function (gr) {
        var idx = gr.idx.concat([(gr.idx[gr.idx.length - 1] + 1) % n]),
            a = idx[0],
            e = idx[idx.length - 1];
        gr.pts = idx
            .map(function (i) {
                return P[rows][i];
            })
            .concat(column(e).reverse().slice(1))
            .concat(
                idx
                    .slice(0, -1)
                    .reverse()
                    .map(function (i) {
                        return P[0][i];
                    }),
            )
            .concat(column(a).slice(1, rows));
        poly(ctx, gr.pts, cols[gr.face], false);
        if (g.comic && gr.face !== "front") {
            var lo = 1e9,
                hi = -1e9,
                pitch = Math.max(4, g.s * 0.028);
            gr.pts.forEach(function (q) {
                lo = Math.min(lo, q[1]);
                hi = Math.max(hi, q[1]);
            });
            dots(ctx, gr.pts, gr.pts[0], pitch, pitch * 0.41, shade(cols[gr.face], 0.76), function (_x, y) {
                return clamp(((y - lo) / (hi - lo || 1) - 0.1) / 0.9, 0, 1);
            });
        }
    });
    if (run.length && !g.flat) {
        var edge = run.concat([(run[run.length - 1] + 1) % n]);
        // ribs along a band: fat knitted lumps side by side round it, on its fullest row
        if (ribs)
            seams = lumps(
                ctx,
                g,
                secs[Math.round(rows / 2)],
                seg,
                ys[0],
                ys[rows],
                function (z) {
                    return lifted ? liftAt(g, z, lifted[0]) : 0;
                },
                cols,
            );
        groups.slice(1).forEach(function (gr) {
            stroke(ctx, path(column(gr.idx[0])), g.ink * 0.8, C.ink);
        });
        [P[rows], P[0]].forEach(function (row) {
            stroke(
                ctx,
                path(
                    edge.map(function (i) {
                        return row[i];
                    }),
                ),
                g.ink * 1.3,
                C.ink,
            );
        });
        [edge[0], edge[edge.length - 1]].forEach(function (i) {
            stroke(ctx, path(column(i)), g.ink * 1.8, C.ink);
        });
    }
    // the open ends' rims: the wool's thickness, where the box does not hide it (a far side's lies behind his box
    // wherever the box's outline covers it: it would show over his face)
    [
        [top && end > 0, rows],
        [bot && end < 0, 0],
    ].forEach(function (e) {
        if (!e[0]) return;
        var sec = secs[e[1]],
            yr = Y(e[1], sec[0]),
            t = off(p, e[1] / rows),
            tm = off(p, 0.5);
        [true, false].forEach(function (near) {
            if (!near) {
                ctx.save();
                outsideBox(ctx, g);
            }
            for (i = 0; i < n; i++) {
                if (seg[i].vis !== near) continue;
                var j = (i + 1) % n,
                    y = Y(e[1], sec[i]),
                    y2 = Y(e[1], sec[j]);
                if (g.hidden([(sec[i].x + INNER[j].x) / 2, y, (sec[i].z + INNER[j].z) / 2])) continue;
                var o1 = g.L([sec[i].x, y, sec[i].z]),
                    o2 = g.L([sec[j].x, y2, sec[j].z]),
                    i1 = g.L([INNER[i].x, y, INNER[i].z]),
                    i2 = g.L([INNER[j].x, y2, INNER[j].z]);
                poly(ctx, [o1, o2, i2, i1], cols.rim, false);
                if (g.flat) continue;
                line(ctx, o1, o2, g.ink * 1.3, C.ink);
                line(ctx, i1, i2, g.ink * 0.8, C.ink);
            }
            // the ribs go on over the band's top, from its edge in to the box
            seams.forEach(function (q) {
                var o = [q.x - q.n[0] * (tm - t), q.z - q.n[1] * (tm - t)],
                    i = [q.x - q.n[0] * tm, q.z - q.n[1] * tm];
                if (g.up([q.n[0], 0, q.n[1]]) !== near || g.hidden([(o[0] + i[0]) / 2, yr, (o[1] + i[1]) / 2])) return;
                line(ctx, g.L([o[0], yr, o[1]]), g.L([i[0], yr, i[1]]), g.ink * 0.8, C.ink);
            });
            if (!near) ctx.restore();
        });
    });
}

// A band's ribs, the photo's: fat knitted lumps side by side round its visible walls, each a rounded block inked
// round, in the band's tones (dy: how far the swap lifts it at a depth). Returns where they meet, round the section
function lumps(ctx, g, sec, seg, ya, yb, dy, cols) {
    if (g.s < 40) return [];
    var n = sec.length,
        len = [0],
        i;
    for (i = 0; i < n; i++) len.push(len[i] + Math.hypot(sec[(i + 1) % n].x - sec[i].x, sec[(i + 1) % n].z - sec[i].z));
    var count = Math.max(8, Math.round(len[n] / 0.085)),
        step = len[n] / count,
        gap = (yb - ya) * 0.06;
    // a point of the section at a length round it, and its segment
    var at = function (u) {
        var k = 0;
        u = Math.min(u, len[n] - 1e-9);
        while (len[k + 1] < u) k++;
        var f = (u - len[k]) / (len[k + 1] - len[k] || 1),
            a = sec[k],
            b = sec[(k + 1) % n];
        return {
            x: lerp(a.x, b.x, f),
            z: lerp(a.z, b.z, f),
            n: [lerp(a.n[0], b.n[0], f), lerp(a.n[1], b.n[1], f)],
            k: k,
        };
    };
    var seams = [];
    for (var m = 0; m < count; m++) {
        seams.push(at(m * step));
        var p0 = at(m * step),
            p1 = at((m + 1) * step),
            pm = at((m + 0.5) * step);
        if (!seg[p0.k].vis || !seg[p1.k].vis) continue;
        var P = function (p, y) {
                return g.fast([p.x, y + dy(p.z), p.z]);
            },
            cs = [P(p0, yb - gap), P(p1, yb - gap), P(p1, ya + gap), P(p0, ya + gap)],
            pts = [];
        // a rounded block: each corner a curve from 0.32 along one side to 0.32 along the next
        cs.forEach(function (c, j) {
            var a = cs[(j + 3) % 4],
                b = cs[(j + 1) % 4];
            for (var k = 0; k <= 3; k++) {
                var t = k / 3,
                    from = [lerp(c[0], a[0], 0.32), lerp(c[1], a[1], 0.32)],
                    to = [lerp(c[0], b[0], 0.32), lerp(c[1], b[1], 0.32)],
                    w = 1 - t;
                pts.push([
                    w * w * from[0] + 2 * w * t * c[0] + t * t * to[0],
                    w * w * from[1] + 2 * w * t * c[1] + t * t * to[1],
                ]);
            }
        });
        poly(ctx, pts, cols[seg[pm.k].face], true, g.ink * 0.8);
    }
    return seams;
}

// The wool's flat parts, as maps from (u across, height above his bottom) to the canvas: the front, his sides and
// his back, each on the bulging wall, with how far across it stays flat and the depth at u (for the swap's lift)
function walls(g) {
    var out = [],
        flat = W / 2 - RND - 0.035;
    if (g.up([0, 0, 1]))
        out.push({
            id: "front",
            w: flat,
            at: function (u, y) {
                return [u, y, D / 2 + wool(y)];
            },
            z: function () {
                return D / 2;
            },
        });
    if (g.up([0, 0, -1]))
        out.push({
            id: "back",
            w: flat,
            at: function (u, y) {
                return [-u, y, -D / 2 - wool(y)];
            },
            z: function () {
                return -D / 2;
            },
        });
    [1, -1].forEach(function (sx) {
        if (g.up([sx, 0, 0]))
            out.push({
                id: "side",
                w: D / 2 - RND - 0.035,
                at: function (u, y) {
                    return [sx * (W / 2 + wool(y)), y, sx * u];
                },
                z: function (u) {
                    return sx * u;
                },
            });
    });
    return out;
}

// The knit: rows of small V stitches over the wool and what is knitted into it, a shade darker; none at a small
// size, where they would only blur
function knit(ctx, g, wl) {
    if (g.s < 90) return;
    var map = g.fast;
    ctx.save();
    ctx.globalAlpha = 0.17;
    wl.forEach(function (f) {
        stroke(
            ctx,
            function (c) {
                for (var y = WOOL[0] + 0.03; y < WOOL[1] - 0.025; y += 0.036)
                    for (var u = -f.w + 0.012; u <= f.w - 0.012; u += 0.034) {
                        if (g.lift && y < liftAt(g, f.z(u)) + 0.03) continue;
                        var a = map(f.at(u - 0.009, g.y + y + 0.008)),
                            b = map(f.at(u, g.y + y - 0.008)),
                            d = map(f.at(u + 0.009, g.y + y + 0.008));
                        c.moveTo(a[0], a[1]);
                        c.lineTo(b[0], b[1]);
                        c.lineTo(d[0], d[1]);
                    }
            },
            g.ink * 0.6,
            C.ink,
        );
    });
    ctx.restore();
}

// What is knitted into the wool: pale dots everywhere, the snowman (top hat, carrot, red scarf) and the twig on the
// front, a few folds where the wool bunches over the hem
function motif(ctx, g, wl) {
    wl.forEach(function (f) {
        var F = function (pts) {
            return pts.map(function (q) {
                return g.fast(f.at(q[0], g.y + q[1]));
            });
        };
        (f.id === "front" ? FRONT_DOTS : f.id === "back" ? BACK_DOTS : SIDE_DOTS).forEach(function (q) {
            if (g.lift && q[1] < liftAt(g, f.z(q[0])) + 0.03) return;
            poly(
                ctx,
                F(
                    DOT.map(function (p) {
                        return [q[0] + p[0], q[1] + p[1]];
                    }),
                ),
                K.dot,
                false,
            );
        });
        if (f.id === "front") {
            var x = -0.12;
            poly(ctx, F(circle(x, 0.1, 0.095)), K.snow, true, g.ink);
            poly(ctx, F(circle(x, 0.24, 0.066)), K.snow, true, g.ink);
            poly(ctx, F(rrect(x, 0.172, 0.145, 0.032, 0.013)), K.scarf, true, g.ink * 0.9);
            poly(
                ctx,
                F([
                    [x + 0.006, 0.172],
                    [x + 0.044, 0.172],
                    [x + 0.04, 0.07],
                    [x + 0.008, 0.076],
                ]),
                K.scarf,
                true,
                g.ink * 0.9,
            );
            poly(ctx, F(rrect(x, 0.304, 0.16, 0.022, 0.01)), C.ink, false);
            poly(ctx, F(rrect(x, 0.35, 0.1, 0.09, 0.013)), C.ink, false);
            poly(ctx, F(circle(x - 0.024, 0.252, 0.009)), C.ink, false);
            poly(ctx, F(circle(x + 0.02, 0.252, 0.009)), C.ink, false);
            poly(
                ctx,
                F([
                    [x - 0.002, 0.236],
                    [x - 0.002, 0.218],
                    [x - 0.062, 0.222],
                ]),
                K.carrot,
                true,
                g.ink * 0.7,
            );
            var tw = Math.max(1.4, g.s * 0.015);
            [
                [0.15, 0.03, 0.15, 0.175],
                [0.15, 0.105, 0.104, 0.16],
                [0.15, 0.115, 0.205, 0.162],
            ].forEach(function (b) {
                var q = F([
                    [b[0], b[1]],
                    [b[2], b[3]],
                ]);
                line(ctx, q[0], q[1], tw, K.twig);
            });
        }
        // folds where the wool bunches over the hem: shallow arcs just above it (lifted off his back: none there)
        if (g.lift && f.id !== "front") return;
        (f.id === "front" ? [-0.2, 0.03, 0.2] : f.id === "back" ? [-0.15, 0.1] : [0.02]).forEach(function (u, i) {
            var s = i % 2 ? 0.006 : -0.006,
                q = F([
                    [u - 0.04, 0.036 + s],
                    [u, 0.018],
                    [u + 0.04, 0.036 - s],
                ]);
            stroke(
                ctx,
                function (c) {
                    c.moveTo(q[0][0], q[0][1]);
                    c.quadraticCurveTo(q[1][0], q[1][1], q[2][0], q[2][1]);
                },
                g.ink * 0.8,
                C.ink,
            );
        });
    });
}

// Where a sleeve is set into the sweater: its armhole, a ring on his side round the arm's socket (y: his bottom plus
// how far up the sweater still is), as wide as the sleeve (w on the canvas, s the scale), on the canvas. Seen from the
// Where a sleeve is set into the sweater, PUFF up his side over the arm's socket (y: his bottom plus how far up the
// sweater still is): its armhole, a ring as wide as the sleeve (w on the canvas, s the scale), on the canvas. Seen
// from the side it is round, edge on a line along his side: the sleeve's shoulder (sleeve()) grows out of it at any
// Where a sleeve is set into the sweater: PUFF up his side over the arm's socket (y: his bottom plus how far up the
// Where a sleeve is set into the sweater: PUFF up his side over the arm's socket (y: his bottom plus how far up the
// sweater still is), on the wool, in his frame
function shoulderAt(sx, y) {
    return [sx * (W / 2 + wool(ARM_Y + PUFF)), y + ARM_Y + PUFF, 0];
}

// A sleeve along an arm, laid out once a drawing for sleeve(), which draws it a stretch at a time: the arm's points
// on the canvas (pts, from its socket) and in his frame (p3), cover how much of the sleeve his arm is in (whole: all
// of the arm, an empty sleeve). Its shoulder is the photo's puff: half a ball out of his side, round from any side
// and turning with him. Its cuff ends in a mouth, a ring round the arm across the way it goes, that opens toward the
// viewer (open: the hand comes out of it in front) or away (the sleeve's rounded end hides the wrist)
export function sleeveGeo(L, up, s, sx, y, pts, p3, aw, cover, whole) {
    var c3 = shoulderAt(sx, y),
        P = [L(c3)].concat(pts),
        Q = [c3].concat(p3),
        n = P.length,
        S = [0],
        w = aw * SLEEVE_W,
        R = w / 2 / s,
        ball = [],
        i,
        k;
    for (i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    var end = S[n - 1] * (whole ? 1 : SLEEVE) * (cover === undefined ? 1 : cover);
    // the sleeve at a length along it, in his frame: its middle and the way it goes there
    var at3 = function (len) {
        var j = 1;
        while (j < n - 1 && S[j] < len) j++;
        return [
            mix3(Q[j - 1], Q[j], clamp((len - S[j - 1]) / (S[j] - S[j - 1] || 1), 0, 1)),
            n3([Q[j][0] - Q[j - 1][0], Q[j][1] - Q[j - 1][1], Q[j][2] - Q[j - 1][2]]),
        ];
    };
    // a ring of the sleeve across the way it goes, m points (its radius by default)
    var ring = function (e3, d, m, rad) {
        var o = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0],
            u = n3([d[1] * o[2] - d[2] * o[1], d[2] * o[0] - d[0] * o[2], d[0] * o[1] - d[1] * o[0]]),
            v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]],
            out = [];
        for (var j = 0; j < m; j++) {
            var c = (rad || R) * Math.cos((2 * j * Math.PI) / m),
                si = (rad || R) * Math.sin((2 * j * Math.PI) / m);
            out.push([e3[0] + c * u[0] + si * v[0], e3[1] + c * u[1] + si * v[1], e3[2] + c * u[2] + si * v[2]]);
        }
        return out;
    };
    // out of the wool: what of the sleeve shows (inside it, nothing: from the front, the sleeve comes out of his side)
    var out = function (p) {
        var h = p[1] - y,
            t = wool(clamp(h, WOOL[0], WOOL[1])) - 0.005;
        return h < HEM[0] || h > COLLAR[1] || Math.abs(p[0]) > W / 2 + t || Math.abs(p[2]) > D / 2 + t;
    };
    // where the sleeve's stroke takes over from its shoulder: where the arm comes out of the wool, or a third of
    // its width past the socket when it goes on along the wool
    var s0 = S[1],
        far = S[1] + w * 0.35;
    while (s0 < far && !out(at3(s0)[0])) s0 += 2;
    s0 = Math.min(s0, far);
    // (found to a fraction of a pixel: the stripes are set from there, and would tick as the arm moves)
    if (out(at3(s0)[0]))
        for (var lo = Math.max(S[1], s0 - 2), b = 0; b < 6; b++)
            if (out(at3((lo + s0) / 2)[0])) s0 = (lo + s0) / 2;
            else lo = (lo + s0) / 2;
    s0 = Math.min(end, s0 + 1);
    // its shoulder: half a ball out of his side, the sleeve's rings from it to there where they are out of the
    // wool, and the whole ring there, which the stroke's cut end lies on
    for (i = 0; i <= 4; i++)
        for (k = 0; k < (i ? 12 : 1); k++) {
            var th = (i * Math.PI) / 8,
                ph = (k * Math.PI) / 6;
            ball.push(
                L([
                    c3[0] + sx * R * Math.cos(th),
                    c3[1] + R * Math.sin(th) * Math.cos(ph),
                    c3[2] + R * Math.sin(th) * Math.sin(ph),
                ]),
            );
        }
    for (i = 0; i <= 6; i++) {
        var q = at3((s0 * i) / 6);
        ring(q[0], q[1], 16).forEach(function (p) {
            if (i === 6 || out(p)) ball.push(L(p));
        });
    }
    // the cuff: where it starts, the sleeve's rim gathered into it there, its end and its mouth
    var cs = s0 + (end - s0) * BANDS[2],
        g = at3(cs),
        e = at3(end);
    return {
        sx: sx,
        P: P,
        S: S,
        Q: Q,
        cuff: e[0],
        arm: pts,
        w: w,
        aw: aw,
        end: end,
        s0: s0,
        cs: cs,
        ball: hull(ball),
        gather: ring(g[0], g[1], 16).map(L),
        // the gathered rim faces the viewer: the cuff is nearer than the sleeve there
        gopen: up(g[1]),
        mouth: ring(e[0], e[1], 16, R * CUFF).map(L),
        open: up(e[1]),
    };
}

// An empty sleeve hanging off the sweater's side while it is still up on his head (putOn): flop is its angle out
// from straight down, dangle how much of it hangs
function drape(ctx, g, sx) {
    var t = wool(ARM_Y),
        r = [sx * (W / 2 + t - 0.01), g.y + ARM_Y, 0],
        k = g.dangle,
        len = 0.26 * k,
        dir = [sx * Math.sin(g.flop), -Math.cos(g.flop), 0.08];
    var c = [r[0] + sx * 0.08 * k, r[1] - 0.01 * k, 0.03 * k],
        e = [c[0] + dir[0] * len, c[1] + dir[1] * len, c[2] + dir[2] * len],
        p3 = [];
    for (var j = 0; j <= 12; j++) {
        var u = j / 12,
            a = (1 - u) * (1 - u),
            b = 2 * u * (1 - u),
            d = u * u;
        p3.push([a * r[0] + b * c[0] + d * e[0], a * r[1] + b * c[1] + d * e[1], a * r[2] + b * c[2] + d * e[2]]);
    }
    var pts = p3.map(g.L);
    sleeve(ctx, sleeveGeo(g.L, g.up, g.s, sx, g.y, pts, p3, g.aw, 1, true), { root: true, end: true, pts: pts }, g.ink);
}

// The opening's outline in the front wool (y0 to y1 above his bottom, its top cut there), on the canvas; dz: how far

// The sweater folded small, a block of green wool, its red hem along the front and a striped sleeve folded across
// its top (takeOff: in his hands, then put away behind him); c its middle in his frame, k its size
function bundle(ctx, g, c, k) {
    var hx = 0.17 * k,
        hy = 0.055 * k,
        hz = 0.12 * k,
        P = function (x, y, z) {
            return g.L([c[0] + x, c[1] + y, c[2] + z]);
        },
        faces = [
            {
                n: [0, 1, 0],
                q: [
                    [-1, 1, -1],
                    [1, 1, -1],
                    [1, 1, 1],
                    [-1, 1, 1],
                ],
                col: K.front,
            },
            {
                n: [0, 0, 1],
                q: [
                    [-1, -1, 1],
                    [1, -1, 1],
                    [1, 1, 1],
                    [-1, 1, 1],
                ],
                col: K.red,
            },
            {
                n: [0, 0, -1],
                q: [
                    [-1, -1, -1],
                    [1, -1, -1],
                    [1, 1, -1],
                    [-1, 1, -1],
                ],
                col: K.side,
            },
            {
                n: [1, 0, 0],
                q: [
                    [1, -1, -1],
                    [1, -1, 1],
                    [1, 1, 1],
                    [1, 1, -1],
                ],
                col: K.side,
            },
            {
                n: [-1, 0, 0],
                q: [
                    [-1, -1, -1],
                    [-1, -1, 1],
                    [-1, 1, 1],
                    [-1, 1, -1],
                ],
                col: K.side,
            },
        ];
    faces.forEach(function (f) {
        if (!g.up(f.n)) return;
        poly(
            ctx,
            f.q.map(function (v) {
                return P(v[0] * hx, v[1] * hy, v[2] * hz);
            }),
            f.col,
            !g.flat,
            g.ink * 1.3,
        );
    });
    if (g.flat || !g.up([0, 1, 0])) return;
    // the folded sleeve across the top, its stripes
    [-0.5, -0.2, 0.1].forEach(function (u, i) {
        poly(
            ctx,
            [P(u * hx, hy, -hz), P((u + 0.3) * hx, hy, -hz), P((u + 0.3) * hx, hy, hz), P(u * hx, hy, hz)],
            i % 2 ? K.stripe : K.red,
            true,
            g.ink * 0.8,
        );
    });
}

// The sweater over the box (body.mjs calls it after the box's faces, before what comes in front of him; behind
// him, before the box). g: L (his frame to the canvas), up (a direction of his frame faces the viewer), hidden (the
// box hides a point), y (his bottom, plus how far up his body the sweater still is), lo and hi (the box's bottom and
// top), s, ink, aw (an arm's width), comic, flat (a colour plate: the shapes alone), dangle and flop (its empty
// sleeves, in the scenes), lift (its back off the hatch, in the swap), k, c and to (k times smaller about c, its
// middle, moved to to, as he folds it) or bundle and size (folded: its middle)
export function drawSweater(ctx, g) {
    if (g.k !== undefined && g.k !== 1) {
        var L0 = g.L,
            c = g.c,
            to = g.to || g.c,
            k = g.k;
        g.L = function (q) {
            return L0([to[0] + (q[0] - c[0]) * k, to[1] + (q[1] - c[1]) * k, to[2] + (q[2] - c[2]) * k]);
        };
        g.hidden = function () {
            return false;
        };
        g.s *= k;
    }
    if (g.bundle) {
        bundle(ctx, g, g.bundle, g.size || 1);
        return;
    }
    var near = g.up([1, 0, 0]) ? 1 : -1,
        o = g.L([0, 0, 0]),
        ex = g.L([1, 0, 0]),
        ey = g.L([0, 1, 0]),
        ez = g.L([0, 0, 1]);
    // a quick map for the small marks (the view and his frame are affine): no line boil, which they do not need
    g.fast = function (q) {
        return [
            o[0] + q[0] * (ex[0] - o[0]) + q[1] * (ey[0] - o[0]) + q[2] * (ez[0] - o[0]),
            o[1] + q[0] * (ex[1] - o[1]) + q[1] * (ey[1] - o[1]) + q[2] * (ez[1] - o[1]),
        ];
    };
    if (g.dangle > 0) drape(ctx, g, -near);
    ring(ctx, g, WOOL, GREEN, false, 0, [LIFT, CLIFT]);
    if (!g.flat) {
        var wl = walls(g);
        motif(ctx, g, wl);
        knit(ctx, g, wl);
    }
    ring(ctx, g, HEM, RED, true, -1, [LIFT, LIFT]);
    ring(ctx, g, COLLAR, RED, true, 1, [CLIFT, CLIFT]);
    if (g.dangle > 0) drape(ctx, g, near);
}

// How far along a sleeve (sleeveGeo()) an arm's stretch r goes, from and to. Its points are the arm's (one on in the
// sleeve's), but for a cut on the curve where it meets the stretch before or after: that one lies between the arm's
// point next to it in the stretch and the one before (at its start) or after it (at its end)
function span(sl, r) {
    var P = sl.P,
        S = sl.S,
        n = P.length,
        rp = r.pts,
        m = rp.length;
    var along = function (p, nb, start) {
        var j = sl.arm.indexOf(p);
        if (j >= 0) return S[j + 1];
        var k = sl.arm.indexOf(nb) + 1;
        if (k < 1) return start ? 0 : S[n - 1];
        var i0 = start ? Math.max(0, k - 1) : k,
            i1 = Math.min(n - 1, i0 + 1),
            dx = P[i1][0] - P[i0][0],
            dy = P[i1][1] - P[i0][1],
            l2 = dx * dx + dy * dy || 1;
        return S[i0] + (S[i1] - S[i0]) * clamp(((p[0] - P[i0][0]) * dx + (p[1] - P[i0][1]) * dy) / l2, 0, 1);
    };
    return [
        r.root ? 0 : along(rp[0], rp[Math.min(1, m - 1)], true),
        r.end ? S[n - 1] : along(rp[m - 1], rp[Math.max(0, m - 2)], false),
    ];
}

// The arm out of a sleeve's cuff on its stretch r, on the canvas, for body.mjs to draw it and the hand: before the
// sleeve when the cuff's mouth opens away (its rounded end hides the wrist), after it when toward the viewer (the
// arm comes out of the mouth); none when the stretch is all in the sleeve
export function wrist(sl, r) {
    var sp = span(sl, r),
        a = Math.max(sp[0], sl.end);
    if (sp[1] <= a + 0.5) return null;
    var P = sl.P,
        S = sl.S,
        q = [];
    for (var k = 0; k < P.length; k++) {
        if (S[k] > a && S[k] < sp[1]) q.push(P[k]);
    }
    var at = function (u) {
        var k = 1;
        while (k < P.length - 1 && S[k] < u) k++;
        var f = clamp((u - S[k - 1]) / (S[k] - S[k - 1] || 1), 0, 1);
        return [lerp(P[k - 1][0], P[k][0], f), lerp(P[k - 1][1], P[k][1], f)];
    };
    return [at(a)].concat(q, [at(sp[1])]);
}

// What may go wrong with a sleeve on a drawing (sleeveGeo(); runs: its arm's stretches; L, up and s as in body.mjs;
// lo, hi: his box's bottom and top), for the sweeps (test/render/sweater-sweep.ts). cut: how deep inside his box's
// outline (in sleeve widths) a cut end of a stretch drawn over him lies, or its shoulder while the side it is set in
// faces away: a sleeve glued onto his front (0 none; a cut where the arm goes behind his edge lies on it, or about half
// a width in when it crosses the edge aslant). bare: the same for the bare arm, in arm widths (where it is cut too,
// the arm's own stretches are wrong, not the sleeve). hand: the hand hidden under its cuff while the arm is seen from
// the side, a mitten, not a cuff round the wrist with the hand coming out of it. s0, end: where the sleeve's stroke
// starts and ends along the arm, in body heights (they must not jump)
export function sleeveFaults(sl, runs, L, up, s, lo, hi) {
    var P = sl.P,
        S = sl.S,
        n = P.length,
        box = [];
    [-1, 1].forEach(function (cx) {
        [-1, 1].forEach(function (cz) {
            box.push(L([(cx * W) / 2, lo, (cz * D) / 2]), L([(cx * W) / 2, hi, (cz * D) / 2]));
        });
    });
    var edge = hull(box),
        // how deep a point lies inside the outline (below 0: outside)
        inside = function (p) {
            var d = 1e9,
                sg = 0;
            for (var i = 0; i < edge.length; i++) {
                var a = edge[i],
                    b = edge[(i + 1) % edge.length],
                    l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
                    c = ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l;
                if (!sg && Math.abs(c) > 1e-9) sg = c > 0 ? 1 : -1;
                d = Math.min(d, c * sg);
            }
            return d;
        },
        // a cut end of a stroke w wide at a length along the sleeve: the deeper of its two corners, in widths
        end = function (u, w) {
            var k = 1;
            while (k < n - 1 && S[k] < u) k++;
            var f = clamp((u - S[k - 1]) / (S[k] - S[k - 1] || 1), 0, 1),
                dx = P[k][0] - P[k - 1][0],
                dy = P[k][1] - P[k - 1][1],
                l = Math.hypot(dx, dy) || 1,
                x = lerp(P[k - 1][0], P[k][0], f) - (dy / l) * (w / 2),
                y = lerp(P[k - 1][1], P[k][1], f) + (dx / l) * (w / 2);
            return Math.max(inside([x, y]), inside([x + (dy / l) * w, y - (dx / l) * w])) / w;
        },
        cut = 0,
        bare = 0,
        // the deeper cut, and the bare arm's there
        deeper = function (v, b) {
            if (v > cut) {
                cut = v;
                bare = b;
            }
        };
    runs.forEach(function (r) {
        var sp = span(sl, r);
        if (r.lab !== 2 || Math.min(sp[1], sl.end) <= sp[0] + 0.5) return;
        if (r.root) {
            if (!up([sl.sx, 0, 0]))
                sl.ball.forEach(function (p) {
                    deeper(inside(p) / sl.w, inside(P[1]) / sl.aw);
                });
        } else deeper(end(sp[0], sl.w), end(sp[0], sl.aw));
        if (!r.end && sp[1] < sl.end) deeper(end(sp[1], sl.w), end(sp[1], sl.aw));
    });
    // the hand: from the cuff's middle to the wrist, how much of it the arm's turn from the screen shows, and how far
    // the cuff's mouth reaches its way
    var a = L(sl.Q[n - 1]),
        c = L(sl.cuff),
        v = [sl.Q[n - 1][0] - sl.cuff[0], sl.Q[n - 1][1] - sl.cuff[1], sl.Q[n - 1][2] - sl.cuff[2]],
        d = Math.hypot(a[0] - c[0], a[1] - c[1]),
        flat = d / (Math.hypot(v[0], v[1], v[2]) * s || 1),
        rim = Math.max.apply(
            null,
            sl.mouth.map(function (p) {
                return ((p[0] - c[0]) * (a[0] - c[0]) + (p[1] - c[1]) * (a[1] - c[1])) / (d || 1);
            }),
        );
    return {
        cut: Math.round(cut * 1000) / 1000,
        bare: Math.round(bare * 1000) / 1000,
        // (only a cuff there, drawn over the hand, outside his box or in front of it; seen from its end, a cuff
        // pointing away hides the hand as it should)
        hand:
            sl.end > sl.cs + 0.5 &&
            sl.end < S[n - 1] &&
            !sl.open &&
            flat > 0.5 &&
            d + 0.55 * sl.aw < rim &&
            (inside(c) < 0 ||
                runs.some(function (r) {
                    return r.end && r.lab === 2;
                })),
        s0: Math.round((sl.s0 / s) * 1e5) / 1e5,
        end: Math.round((sl.end / s) * 1e5) / 1e5,
    };
}

// A stretch of a sleeve's stroke along pts: cut square at both ends, its joins mitred (a round join between two
// stretches that turn a hair the other way, Qt strokes as a whole disc as wide as the stroke)
function tube(ctx, pts, width, color) {
    ctx.lineCap = "butt";
    ctx.lineJoin = "miter";
    ctx.lineWidth = width;
    ctx.strokeStyle = MONO || color;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
}

// One stretch of a sleeve laid out by sleeveGeo(): the part over the arm's stretch r (body.mjs sorts an arm in
// stretches before and after the box, each with its points on the canvas: the arm's own, and a cut on the curve
// where one ends), its root's shoulder with the stretch at the socket. Red and dark green stripes, a ribbed red
// cuff, creases inside a bend, the cuff's mouth
export function sleeve(ctx, sl, r, ink) {
    var P = sl.P,
        S = sl.S,
        n = P.length,
        w = sl.w,
        end = sl.end;
    var at = function (u) {
        var k = 1;
        while (k < n - 1 && S[k] < u) k++;
        var f = clamp((u - S[k - 1]) / (S[k] - S[k - 1] || 1), 0, 1);
        return [lerp(P[k - 1][0], P[k][0], f), lerp(P[k - 1][1], P[k][1], f)];
    };
    // the points between two lengths along the sleeve
    var cut = function (u0, u1) {
        var q = [at(u0)];
        for (var k = 1; k < n - 1; k++) if (S[k] > u0 && S[k] < u1) q.push(P[k]);
        q.push(at(u1));
        return q;
    };
    // the way along the sleeve at a length
    var way = function (u) {
        var p = at(Math.max(0, u - 2)),
            q = at(Math.min(S[n - 1], u + 2)),
            l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        return [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    };
    var sp = span(sl, r),
        a = sp[0],
        bRun = sp[1],
        b = Math.min(bRun, end),
        cuffHere = end >= a && end <= bRun + 1e-6,
        s0 = sl.s0,
        root = null;
    if (b > a + 0.5) {
        // its shoulder: the ball out of his side, on to the sleeve a little way along the arm, one round shape that
        // turns with him (the sleeve starts inside it, so its cut end never shows)
        if (r.root) {
            a = Math.min(b, Math.max(a, s0));
            root = sl.ball;
        }
        var shut = cuffHere && !sl.open,
            cs = sl.cs,
            wc = w * CUFF;
        // the sleeve down to its cuff: all the outlines before all the fills, so the shoulder, the sleeve and its rim
        // gathered into the cuff read as one piece
        var wide = function () {
            var b1 = Math.min(b, cs),
                rim = a <= cs && b >= cs;
            if (b1 <= a && !root) return;
            if (root) poly(ctx, root, C.ink, true, 2 * ink);
            if (b1 > a) tube(ctx, cut(a, b1), w + 2 * ink, C.ink);
            if (rim) poly(ctx, sl.gather, C.ink, true, 2 * ink);
            if (root) poly(ctx, root, K.red, false);
            var from = 0;
            [0].concat(BANDS.slice(0, 3)).forEach(function (f, k) {
                var lo = Math.max(a, k ? band(from) : 0),
                    hi = Math.min(b1, k ? band(f) : s0);
                from = f;
                if (hi > lo) tube(ctx, cut(lo, hi), w, k % 2 ? K.stripe : K.red);
            });
            if (rim) poly(ctx, sl.gather, K.stripe, false);
            if (!MONO) creases(a, b1);
        };
        // the cuff, a red ribbed ring round his wrist: its end a cap while it points away
        var cuff = function () {
            var a1 = Math.max(a, cs);
            if (b <= a1) return;
            tube(ctx, cut(a1, b), wc + 2 * ink, C.ink);
            if (shut) poly(ctx, sl.mouth, C.ink, true, 2 * ink);
            tube(ctx, cut(a1, b), wc, K.red);
            if (shut) poly(ctx, sl.mouth, K.red, false);
            if (!MONO) ribs(a1, b);
        };
        // the nearer of the two over the other (by the way the gathered rim faces: it turns edge on as they swap)
        if (!sl.gopen) {
            cuff();
            wide();
        } else {
            wide();
            cuff();
        }
        // the mouth toward the viewer: a ribbed ring, dark inside, the arm coming out of it
        if (cuffHere && sl.open) {
            var mid = [0, 0];
            sl.mouth.forEach(function (p) {
                mid[0] += p[0] / 16;
                mid[1] += p[1] / 16;
            });
            var inner = sl.mouth.map(function (p) {
                return [mid[0] + (p[0] - mid[0]) * 0.62, mid[1] + (p[1] - mid[1]) * 0.62];
            });
            poly(ctx, sl.mouth, K.red, true, ink);
            if (!MONO) for (var i = 0; i < 16; i += 2) line(ctx, sl.mouth[i], inner[i], ink * 0.6, C.ink);
            poly(ctx, inner, K.inside, true, ink * 0.7);
        }
    }

    // where each stripe ends along the sleeve, from its shoulder to its cuff
    function band(f) {
        return s0 + (end - s0) * f;
    }
    // the cuff's ribs along the arm
    function ribs(a, b) {
        var c0 = Math.max(a, sl.cs + 1),
            c1 = Math.min(b, end - 1);
        if (c1 > c0)
            [-0.3, 0, 0.3].forEach(function (k) {
                var p = at(c0),
                    q = at(c1),
                    d = way((c0 + c1) / 2),
                    o = [-d[1] * w * CUFF * k, d[0] * w * CUFF * k];
                line(ctx, [p[0] + o[0], p[1] + o[1]], [q[0] + o[0], q[1] + o[1]], ink * 0.6, C.ink);
            });
    }
    // creases inside the sharpest bend
    function creases(a, b) {
        var best = 0,
            bu = 0;
        for (var u = Math.max(a, w * 0.6); u < Math.min(b, band(BANDS[2])) - w * 0.4; u += w * 0.25) {
            var d1 = way(u - w * 0.5),
                d2 = way(u + w * 0.5),
                turn = Math.atan2(d1[0] * d2[1] - d1[1] * d2[0], d1[0] * d2[0] + d1[1] * d2[1]);
            if (Math.abs(turn) > Math.abs(best)) {
                best = turn;
                bu = u;
            }
        }
        // they grow with the bend, so they never pop in or out
        var deep = clamp((Math.abs(best) - 0.2) / 0.4, 0, 1);
        if (deep > 0) {
            var sg = best > 0 ? 1 : -1;
            [-0.35, 0.35].forEach(function (k) {
                var p = at(bu + w * k),
                    d = way(bu + w * k),
                    nn = [-d[1] * sg, d[0] * sg],
                    e0 = [p[0] + nn[0] * w * 0.48, p[1] + nn[1] * w * 0.48],
                    e1 = [
                        e0[0] + (nn[0] * w * (0.05 - 0.48) - d[0] * w * k * 0.4) * deep,
                        e0[1] + (nn[1] * w * (0.05 - 0.48) - d[1] * w * k * 0.4) * deep,
                    ];
                line(ctx, e0, e1, ink * 0.8, C.ink);
            });
        }
    }
}

// The scene where he puts it on, ax seconds in (his moves: moves.mjs's "sweater" keys). Cold, he shivers, teeth
// chattering; it drops on his head and sticks over his screen; he wriggles, its empty sleeves flapping; he grabs its
// hem and pulls it down, his eyes peeking over the collar; one last tug and it pops into place, sleeves on.
// o.sweater: false (not on yet), else d (how far up his body it still is), cover (his sleeves on), dangle and flop
export function putOn(o, ax) {
    var u, d;
    if (ax < 0.5) {
        var e = clamp(Math.min(ax / 0.15, (0.5 - ax) / 0.1), 0, 1);
        o.roll = (o.roll || 0) + 0.025 * e * Math.sin(2 * Math.PI * 11 * ax);
        Object.assign(o.screen, { eyes: "half", mouth: Math.floor(ax * 16) % 2 ? "wide" : "closed" });
        o.sweater = false;
        return;
    }
    if (ax < 0.74) {
        u = (ax - 0.5) / 0.24;
        Object.assign(o.screen, { eyes: "wide", mouth: "o", look: [0, 0.03] });
        o.sweater = { d: 0.47 + 1.7 * (1 - u * u), cover: 0, dangle: 1, flop: 2.7 };
        return;
    }
    if (ax < 1.2) {
        // the sleeves flop down as it lands, then flap with his wriggle
        var land = Math.min(1, (ax - 0.74) / 0.1);
        o.sweater = {
            d: 0.47 - 0.012 * Math.abs(Math.sin(2 * Math.PI * 3 * ax)),
            cover: 0,
            dangle: 1,
            flop: lerp(2.7, 0.55 + 0.45 * Math.sin(2 * Math.PI * 2.6 * (ax - 0.74)), land),
        };
        return;
    }
    if (ax < 1.8) {
        d = lerp(0.47, 0.2, smooth(clamp((ax - 1.35) / 0.45, 0, 1)));
        hands(o, d, smooth(clamp((ax - 1.2) / 0.15, 0, 1)));
        Object.assign(o.screen, { eyes: "wide", mouth: "o" });
        o.sweater = { d: d, cover: 0, dangle: 1, flop: 0.9 + 0.12 * Math.sin(2 * Math.PI * 4 * ax) };
        return;
    }
    if (ax < 1.92) {
        // the last tug: it pops down a little past its place and his arms slide into the sleeves
        u = (ax - 1.8) / 0.12;
        d = lerp(0.2, -0.03, u * u);
        hands(o, d, 1 - u);
        if (ax < 1.88) Object.assign(o.screen, { eyes: "wide", mouth: "o" });
        o.sweater = { d: d, cover: u, dangle: 1 - u, flop: 0.9 };
        return;
    }
    o.sweater = { d: -0.03 * (1 - smooth(clamp((ax - 1.92) / 0.12, 0, 1))) };
}
// his hands on the hem's front corners, pulling it: k blends them from the keys' arms
function hands(o, d, k) {
    [-1, 1].forEach(function (sx) {
        var key = (sx > 0 ? o.armR : o.armL) || {},
            from = idleArm(sx, key.a === undefined ? 0.45 : key.a, key.bend),
            arm = {
                wr: mix3(from.p, [sx * (W / 2 - 0.02), LEG + d - 0.02, D / 2 + 0.09], k),
                hd: mix3(from.hd, [-sx * 0.15, -1, 0.3], k),
            };
        if (sx > 0) o.armR = arm;
        else o.armL = arm;
    });
}

// The scene where he takes it off, the first time he shows after February, ax seconds in (his moves: moves.mjs's
// "sweaterOff" keys): he grabs its hem and pulls it up over his screen, it sticks on his head and he wriggles, it pops
// off into the air and drops into his hands folded, and he puts it away behind his back, till next winter.
// o.sweater as in putOn, with k and to (smaller, its middle moved there) or bundle (folded, its middle) and behind
export function takeOff(o, ax) {
    var u, k;
    if (ax < 0.3) {
        hands(o, 0, smooth(ax / 0.3));
        Object.assign(o.screen, { look: [0, -0.05] });
        o.sweater = {};
        return;
    }
    if (ax < 0.85) {
        // up over his screen, his arms slipping out of the sleeves
        var d = 0.5 * smooth((ax - 0.3) / 0.55),
            out = clamp((ax - 0.3) / 0.3, 0, 1);
        hands(o, d, 1);
        Object.assign(o.screen, { eyes: "closed", mouth: "flat" });
        o.sweater = { d: d, cover: 1 - out, dangle: out, flop: 0.9 };
        return;
    }
    if (ax < 1.3) {
        // stuck on his head: he lets go and wriggles, the sleeves flapping
        hands(o, 0.5, 1 - smooth(clamp((ax - 0.85) / 0.12, 0, 1)));
        o.sweater = {
            d: 0.5 - 0.012 * Math.abs(Math.sin(2 * Math.PI * 3 * ax)),
            cover: 0,
            dangle: 1,
            flop: 0.55 + 0.45 * Math.sin(2 * Math.PI * 2.6 * (ax - 0.85)),
        };
        return;
    }
    if (ax < 1.55) {
        // pop: it flies off up
        u = (ax - 1.3) / 0.25;
        Object.assign(o.screen, { eyes: "wide", mouth: "o", look: [0, 0.04] });
        o.sweater = { d: 0.5 + (1 - (1 - u) * (1 - u)), cover: 0, dangle: 1, flop: lerp(0.9, 2.6, u) };
        return;
    }
    if (ax < 1.78) {
        // it drops into his hands, folding as it comes
        u = smooth((ax - 1.55) / 0.23);
        k = lerp(1, 0.32, u);
        holdAt(o, HELD, u, u);
        Object.assign(o.screen, { eyes: "wide", mouth: "o", look: [0, lerp(0.04, -0.05, u)] });
        o.sweater = { d: 1.5, cover: 0, dangle: 1 - u, flop: 2.6, k: k, to: mix3([0, LEG + 2, 0], HELD, u) };
        return;
    }
    if (ax < 2.25) {
        // folded in his hands: a little squash as it lands, a look at it
        u = clamp((ax - 1.78) / 0.12, 0, 1);
        holdAt(o, HELD, 1, 1);
        Object.assign(o.screen, { look: [0, -0.05] });
        o.sweater = { bundle: HELD, size: 1 + 0.25 * Math.sin(Math.PI * u) * (1 - u) };
        return;
    }
    if (ax < 2.7) {
        // round his side and behind his back
        u = smooth((ax - 2.25) / 0.45);
        var c = [0.52 * Math.sin(Math.PI * u), HELD[1] + 0.12 * Math.sin(Math.PI * u), lerp(HELD[2], -D / 2 - 0.16, u)];
        holdAt(o, c, 1 - u, 1);
        o.sweater = { bundle: c, behind: c[2] < -0.05 && Math.abs(c[0]) < W / 2 + 0.12 };
        return;
    }
    if (ax < 3) {
        // put away: his hand comes back empty
        holdAt(o, AWAY, 0, 1 - smooth((ax - 2.7) / 0.3));
        o.sweater = { bundle: AWAY, behind: true };
        return;
    }
    o.sweater = false;
}
// Where he holds it folded: in front of his middle
var HELD = [0, LEG + 0.42, D / 2 + 0.2],
    AWAY = [0, LEG + 0.42, -D / 2 - 0.16];
// his hands on the folded sweater's sides at c, blended from the keys' arms by kL and kR (his right hand alone
// carries it round his side)
function holdAt(o, c, kL, kR) {
    [-1, 1].forEach(function (sx) {
        var key = (sx > 0 ? o.armR : o.armL) || {},
            from = idleArm(sx, key.a === undefined ? 0.45 : key.a, key.bend),
            w = sx > 0 ? kR : kL,
            arm = {
                wr: mix3(from.p, [c[0] + sx * 0.2, c[1] + 0.01, c[2]], w),
                hd: mix3(from.hd, [-sx, -0.2, 0], w),
            };
        if (sx > 0) o.armR = arm;
        else o.armL = arm;
    });
}

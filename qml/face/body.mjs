// BMO drawn like the show, in 2D: flat fills, black ink, round caps.
// draw(ctx, o) takes a pose: ox, oy, s (canvas origin and pixels per unit), yaw, pitch
// (camera); pos, turn, lean, roll, pv, shift, sq, sz, bob (body); armL/armR, footL/footR;
// screen; hatch; slots; props; fx; shadow; boil and seed. The box is a real rounded box
// seen in orthographic projection, so it turns in volume, never like a card.
import { drawBoard } from "./board.mjs";
import { ARM_Y, D, H, KEY_RAISE, LEG, RND, SLOTS, W } from "./dimensions.mjs";
import { fxDraw } from "./effects.mjs";
import {
    a3,
    add,
    circle,
    clamp,
    dist3,
    ellipse,
    hash3,
    hull,
    m3,
    mix3,
    mul,
    n3,
    norm,
    rot,
    rrect,
    s3,
    shade,
    sstep,
    sub,
} from "./geometry.mjs";
import { HEY, HEY_INK, HEY_W } from "./hey-face.mjs";
import { C, CA_C, CA_R, dots, limbTone, line, MONO, poly, ribbon, setMono, stroke } from "./ink.mjs";
import { legK } from "./motion.mjs";
import { drawLips } from "./mouth.mjs";
import { bodyXf, view } from "./projection.mjs";
import { drawSweater, sleeve, sleeveFaults, sleeveGeo, wrist } from "./sweater.mjs";

// A face has turned to us once its normal leans this much our way (about 5 degrees): the box's faces and the
// buttons come in from their edge over that much
var SEEN = 0.09;

// Where the last full drawing put him on the canvas, for the mouse: the box's outline and
// the buttons (empty while his front faces away)
var TOUCH = { body: [], buttons: [] };

// The hand, as the user drew it: the arm keeps its width to the end and its tip
// splits into three round lobes, the middle one a little higher, with short lines
// down from the notches. Its base sits on the arm's flat end at w, along dir; show: how much of its
// length shows (1: seen from the side).
function hand(ctx, phase, w, dir, aw, ink, show) {
    var n = [-dir[1], dir[0]],
        hw = aw / 2,
        r = aw / 6,
        us = aw * 0.3,
        i,
        k;
    var at = function (u, v) {
        return add(add(w, mul(dir, u * show)), mul(n, v));
    };
    // the base starts a little inside the arm, so no seam shows where they meet
    var pts = [at(-aw * 0.15, -hw), at(us, -hw)];
    for (i = -1; i <= 1; i++) {
        var cu = us + (i === 0 ? aw * 0.08 : 0),
            cv = (i * aw) / 3;
        for (k = 0; k <= 8; k++) {
            var t = Math.PI * (1 - k / 8);
            pts.push(at(cu + r * Math.sin(t), cv + r * Math.cos(t)));
        }
    }
    pts.push(at(us, hw), at(-aw * 0.15, hw));
    if (phase === "ink") {
        poly(ctx, pts, null, true, 2 * ink);
        return;
    }
    poly(ctx, pts, C.limb, false);
    [-1, 1].forEach(function (s) {
        line(ctx, at(us + aw * 0.02, (s * aw) / 6), at(us - aw * 0.25, (s * aw) / 6), ink * 0.8, C.ink);
    });
}

// An AA battery, like the episode's: dark body, copper cap at the + end, silver nub
function battery(ctx, v, s, ink, p, ax) {
    var len = 0.26,
        d = 0.075,
        dp = d * s;
    var A = s3(p, m3(ax, len / 2)),
        Bp = a3(p, m3(ax, len / 2));
    var a = v.p(A),
        b = v.p(Bp),
        ab = sub(b, a),
        e = norm(ab);
    var toward = (v.depth(Bp) - v.depth(A)) / len; // > 0: the + end is nearer
    var ra = (Math.max(0.12, Math.abs(toward)) * dp) / 2,
        rb = dp / 2;
    var cut = add(a, mul(ab, 0.7)),
        nubTip = add(b, mul(e, dp * 0.22 * (1 - Math.abs(toward))));
    var nub = function () {
        line(ctx, b, nubTip, dp * 0.34 + 2 * ink, C.ink, "butt");
        line(ctx, b, nubTip, dp * 0.34, C.silver, "butt");
    };
    var cap = function (c, col) {
        poly(ctx, ellipse(c, e, ra, rb), col, true, ink);
    };
    if (toward > 0) cap(a, C.silver);
    else {
        nub();
        cap(b, C.copper);
    }
    line(ctx, a, b, dp + 2 * ink, C.ink, "butt");
    line(ctx, a, cut, dp, C.batt, "butt");
    line(ctx, cut, b, dp, C.copper, "butt");
    if (Math.hypot(ab[0], ab[1]) > dp * 1.6) {
        // the + on the copper
        var m = add(cut, mul(sub(b, cut), 0.5)),
            n = [-e[1], e[0]],
            k = dp * 0.2;
        line(ctx, sub(m, mul(e, k)), add(m, mul(e, k)), ink, C.ink);
        line(ctx, sub(m, mul(n, k)), add(m, mul(n, k)), ink, C.ink);
    }
    if (toward > 0) {
        cap(b, C.copper);
        nub();
    } else cap(a, C.silver);
}

function draw(ctx, o) {
    var v = view(o),
        xf = bodyXf(o),
        s = o.s,
        ink = Math.max(1.6, s * 0.006),
        aw = s * 0.036;
    var B = LEG + (o.bob || 0),
        x0 = -W / 2,
        x1 = W / 2,
        z0 = -D / 2,
        z1 = D / 2,
        yc = B + H / 2;
    // the boil names a point by its place on the box, without the breath's bob, so it holds while he moves
    // (as: the place that names it, for a point that moves on the box)
    var named = function (q, as) {
        return v.p(xf.pt(q), [as[0], as[1] - (o.bob || 0), as[2]]);
    };
    var L = function (q) {
        return named(q, q);
    };
    var up = function (n) {
        return v.facing(xf.dir(n));
    };
    // how much a face has turned to us: 0 seen by its edge or from behind, 1 from a few degrees on
    var seen = function (n) {
        return sstep(v.depth(xf.dir(n)) / SEEN);
    };
    var bodyDepth = v.depth(xf.pt([0, yc, 0]));
    var sc = o.screen || {},
        hatch = o.hatch || 0,
        slots = o.slots || [],
        arms = {},
        legs = {};
    // his face alone on a flat screen (BMO in the bar and the Island): o.flat maps the screen's points to the canvas
    if (o.flat) return screenFace(o.flat);
    // comic: flat while a colour plate is drawn (the outline and the limbs alone), else the halftone
    var flat = !!MONO,
        comic = !!o.comic && !flat;
    // the way to the viewer and away from him, in the box's own frame
    var dq = xf.invDir(v.toward),
        nq = m3(dq, -1);
    // true when the box lies on the ray from q along d
    function hitsBox(q, d) {
        var lo = [x0, B, z0],
            hi = [x1, B + H, z1],
            t0 = 1e-4,
            t1 = 1e9;
        for (var i = 0; i < 3; i++) {
            if (Math.abs(d[i]) < 1e-9) {
                if (q[i] < lo[i] || q[i] > hi[i]) return false;
                continue;
            }
            var a = (lo[i] - q[i]) / d[i],
                b = (hi[i] - q[i]) / d[i];
            if (a > b) {
                var c = a;
                a = b;
                b = c;
            }
            if (a > t0) t0 = a;
            if (b < t1) t1 = b;
            if (t0 > t1) return false;
        }
        return true;
    }
    // 1: the box hides it, 2: it lies over the box, 0: beside the box
    function layer(q) {
        // a hand in the open compartment shows through the opening
        if (
            hatch > 0.5 &&
            Math.abs(q[0]) < 0.16 &&
            q[1] > B + 0.3 &&
            q[1] < B + 0.62 &&
            q[2] > z0 - 0.05 &&
            q[2] < z0 + 0.1
        )
            return up([0, 0, -1]) ? 2 : 1;
        return hitsBox(q, dq) ? 1 : hitsBox(q, nq) ? 2 : 0;
    }
    // How far inside the box each of its faces a point is (below 0: outside that face)
    function inBox(q) {
        return [q[0] - x0, x1 - q[0], q[1] - B, B + H - q[1], q[2] - z0, z1 - q[2]];
    }
    // An arm's point. In the box within half the arm's width of a face that shows, half the arm still shows
    // out of that face: it lies on it, over it (an arm pulled round an edge dips a hair into the box, and painted
    // under it the arm would be cut in two). Deeper, or under a face turned away, the box hides it
    var shows = [up([-1, 0, 0]), up([1, 0, 0]), up([0, -1, 0]), up([0, 1, 0]), up([0, 0, -1]), up([0, 0, 1])];
    function armLayer(q) {
        var d = inBox(q);
        if (Math.min.apply(null, d) > -0.002) for (var i = 0; i < 6; i++) if (shows[i] && d[i] < aw / 2 / s) return 2;
        return layer(q);
    }
    // A limb's middle beside the box, the limb r thick: 2 when one of its sides lies over the box, 1 when the box
    // hides one, else 0 (a leg out in front along the box's bottom edge lies over that edge)
    var sideA = Math.abs(dq[1]) < 0.9 * Math.hypot(dq[0], dq[1], dq[2]) ? [0, 1, 0] : [1, 0, 0],
        side1 = n3([
            dq[1] * sideA[2] - dq[2] * sideA[1],
            dq[2] * sideA[0] - dq[0] * sideA[2],
            dq[0] * sideA[1] - dq[1] * sideA[0],
        ]),
        side2 = n3([
            dq[1] * side1[2] - dq[2] * side1[1],
            dq[2] * side1[0] - dq[0] * side1[2],
            dq[0] * side1[1] - dq[1] * side1[0],
        ]);
    function beside(q, r) {
        return Math.max(
            layer(a3(q, m3(side1, r))),
            layer(s3(q, m3(side1, r))),
            layer(a3(q, m3(side2, r))),
            layer(s3(q, m3(side2, r))),
        );
    }
    // A limb leaves the box through its socket's face (f, as in shows: 0 and 1 the sides, 2 the bottom). Its
    // stem is the stretch still abreast of that face: out of the box through it, and half its width (r) or more
    // inside the face's four edges. No part of the stem is in front of the faces next to its own, yet on the sheet
    // a limb is as wide as ever when its face is seen edge on, and half of it would lie on the face beside it:
    // the arm would grow out of the front of the box
    function abreast(q, f, r) {
        var d = inBox(q);
        for (var i = 0; i < 6; i++) if (i === f ? d[i] > 0.002 : i >> 1 !== f >> 1 && d[i] < r) return false;
        return true;
    }
    // The edges the socket's face shares with the faces that show, on the canvas: [a, b, n], from a to b, n the
    // way across the edge that leads away from the face beside. The stem is painted on that side only. (None for
    // a socket's face turned away: its stem is behind the box, and painted before it)
    function socketEdges(f) {
        if (!shows[f]) return [];
        var a = f >> 1,
            lo = [x0, B, z0],
            hi = [x1, B + H, z1],
            out = [];
        [0, 1, 2].forEach(function (u) {
            if (u === a) return;
            var w = 3 - a - u;
            [0, 1].forEach(function (side) {
                if (!shows[2 * u + side]) return;
                var p = [0, yc, 0],
                    c = [0, yc, 0];
                p[a] = f & 1 ? hi[a] : lo[a];
                p[u] = c[u] = side ? hi[u] : lo[u];
                var q = p.slice();
                p[w] = lo[w];
                q[w] = hi[w];
                var A = L(p),
                    e = norm(sub(L(q), A)),
                    n = [-e[1], e[0]],
                    cA = sub(L(c), A),
                    k = cA[0] * n[0] + cA[1] * n[1];
                // a face beside seen edge on has no side of the edge to itself
                if (Math.abs(k) > 1e-3 * s) out.push([A, L(q), k > 0 ? [-n[0], -n[1]] : n]);
            });
        });
        return out;
    }
    // Paints a stretch (r, of a limb lw wide whose socket's edges are g.edges) with paint(points, first, dots). A
    // stem that comes within its own width of an edge is painted apart, cut along that edge
    function stemmed(r, g, lw, paint) {
        var cut = g.edges.filter(function (e) {
            return r.pts.slice(0, r.stem).some(function (p) {
                return (p[0] - e[0][0]) * e[2][0] + (p[1] - e[0][1]) * e[2][1] < lw / 2 + ink + 1;
            });
        });
        if (!cut.length) return paint(r.pts, true, r.pts);
        ctx.save();
        cut.forEach(function (e) {
            var t = mul(norm(sub(e[1], e[0])), 1e4),
                n = mul(e[2], 1e4);
            ctx.beginPath();
            ctx.moveTo(e[0][0] - t[0], e[0][1] - t[1]);
            ctx.lineTo(e[1][0] + t[0], e[1][1] + t[1]);
            ctx.lineTo(e[1][0] + t[0] + n[0], e[1][1] + t[1] + n[1]);
            ctx.lineTo(e[0][0] - t[0] + n[0], e[0][1] - t[1] + n[1]);
            ctx.closePath();
            ctx.clip();
        });
        // (the two parts share a piece, so no seam shows where they meet; dots: the part without that piece)
        paint(r.pts.slice(0, r.stem + 2), true, r.pts.slice(0, r.stem + 1));
        ctx.restore();
        if (r.stem + 1 < r.pts.length) paint(r.pts.slice(r.stem), false, r.pts.slice(r.stem));
    }

    function bez(Q, h, u) {
        var w = 1 - u,
            a = w * w * w,
            b = 3 * w * w * u,
            c = 3 * w * u * u,
            d = u * u * u;
        return Q[h].map(function (x, i) {
            return a * x + b * Q[h + 1][i] + c * Q[h + 2][i] + d * Q[h + 3][i];
        });
    }
    // a cubic cut in two at its middle: 8 control points
    function split(Q) {
        var m = function (a, b) {
            return a.map(function (x, i) {
                return (x + b[i]) / 2;
            });
        };
        var ab = m(Q[0], Q[1]),
            bc = m(Q[1], Q[2]),
            cd = m(Q[2], Q[3]),
            abc = m(ab, bc),
            bcd = m(bc, cd),
            mid = m(abc, bcd);
        return [Q[0], ab, abc, mid, mid, bcd, cd, Q[3]];
    }
    // A limb's points cut into the stretches each pass draws. lab: the pass of each point; raw: what the box does to
    // it (look). Where that changes between two points, the cut is found on the curve itself (at(x): the point x
    // points along, in the box's frame and on the canvas), so a stretch ends on the box and not at the nearest
    // point, which jumps from one to the next as the limb moves. lap: a stretch starts on the last point of the
    // one before (a leg's round ends cover the join). stem: how many of the limb's first points are its stem
    function stretches(pts, lab, raw, at, look, lap, stem) {
        var runs = [],
            cuts = [],
            n = pts.length,
            i0 = 0,
            head = null;
        for (var j = 1; j <= n; j++)
            if (j === n || lab[j] !== lab[i0]) {
                var tail = null;
                if (j < n && raw[j - 1] !== raw[j]) {
                    var x0 = j - 1,
                        x1 = j;
                    for (var k = 0; k < 6; k++) {
                        var xm = (x0 + x1) / 2;
                        if (look(at(xm)[0]) === raw[j - 1]) x0 = xm;
                        else x1 = xm;
                    }
                    cuts.push((x0 + x1) / 2);
                    tail = at((x0 + x1) / 2)[1];
                }
                // an arm's stretch behind the box, with no cut to end on, runs one point into its neighbours: under
                // them, it closes the hairline that two flat ends leave where they meet
                var under = !lap && lab[i0] === 1 ? 1 : 0,
                    from = head ? i0 : Math.max(0, i0 - lap - under),
                    p = pts.slice(from, tail || j === n ? j : j + 1 + under);
                if (head) p.unshift(head);
                if (tail) p.push(tail);
                // stem: how many of its points, from its first, are of the limb's stem (the first stem points of it)
                runs.push({
                    lab: lab[i0],
                    pts: p,
                    root: i0 === 0,
                    end: j === n,
                    // an arm's stretch over the box that such a stretch runs on under, at its head, at its tail
                    lapH: !lap && !head && i0 > 0,
                    lapT: !lap && !tail && j < n,
                    stem: from <= stem ? Math.min(p.length, stem - from + (head ? 1 : 0)) : 0,
                });
                head = tail;
                i0 = j;
            }
        return { runs: runs, cuts: cuts };
    }
    // An arm: a hose from the middle of its O to the wrist. The pose gives the wrist in
    // one of three forms: a, bend, tilt (swing in the side plane, for the idle); wr and hd
    // (wrist and hand direction in the body's frame); w and hd (the same in the world).
    // When the wrist is in front of the box or behind it, the hose is pulled round the
    // box's upright edge like a string, so it never crosses the box; then each stretch
    // is sorted: hidden by the box, over it, or beside it.
    function armGeo(sx) {
        var q = (sx > 0 ? o.armR : o.armL) || {},
            S = [(sx * W) / 2, B + ARM_Y, 0],
            T,
            c2;
        var c1 = [S[0] + sx * 0.08, S[1] + 0.01, 0.03];
        if (q.w) {
            // a long reach bows more, so a stretched arm stays a curve
            T = xf.inv(q.w);
            var far = Math.max(0, dist3(S, T) - 0.3);
            c1[0] += sx * 0.12 * far;
            c2 = xf.inv(s3(q.w, m3(n3(q.hd), 0.15 + 0.2 * far)));
        } else if (q.wr) {
            T = q.wr;
            c2 = s3(q.wr, m3(n3(q.hd), 0.15));
        } else {
            var a = q.a === undefined ? 0.45 : q.a,
                b2 = a + (q.bend || 0);
            // a raised arm stretches like a rubber hose and swings out to the side, clear of the box
            var reach = 0.27 + 0.14 * Math.max(0, Math.sin(a / 2) - Math.sin(0.225)),
                lift = Math.max(0, -Math.cos(a));
            T = [S[0] + sx * Math.sin(a) * reach, S[1] - Math.cos(a) * reach, 0.1 - 0.16 * lift];
            c2 = [T[0] - sx * Math.sin(b2) * 0.15, T[1] + Math.cos(b2) * 0.15, T[2]];
        }
        var direct = [S, c1, c2, T],
            d2 = direct.map(L);
        // tilt turns the forearm's last stretch, so the hand follows the curve with no joint
        if (q.tilt) d2[2] = add(d2[3], rot(sub(d2[2], d2[3]), q.tilt * sx));
        var Q3 = split(direct),
            Q2 = split(d2);
        var m = 0.04,
            zf = T[2] > z1 ? z1 : T[2] < z0 + 0.09 ? z0 : 0;
        if (zf) {
            // where the straight line from the socket to the wrist crosses the face's plane
            var zp = zf > 0 ? zf + m : zf - m,
                lam = Math.min(1, zf / T[2]),
                pen = lam * (W / 2 + m - sx * T[0]),
                ye = S[1] + lam * (T[1] - S[1]);
            // past: how far the wrist is beyond where the pull starts, so the pull comes in as it crosses, never at once
            var past = zf > 0 ? T[2] - z1 : z0 + 0.09 - T[2],
                wgt = sstep(pen / 0.08) * sstep(Math.min(ye - B + m, B + H + m - ye) / 0.08) * sstep(past / m);
            if (wgt > 0) {
                var E = [sx * (W / 2 + m), clamp(ye, B + 0.04, B + H - 0.04), zp];
                var tE = n3(a3(n3(s3(E, S)), n3(s3(T, E)))),
                    l1 = dist3(S, E),
                    l2 = dist3(E, T);
                var A = [
                    S,
                    [S[0] + sx * 0.07, S[1] + (E[1] - S[1]) * 0.3, zp * 0.45],
                    s3(E, m3(tE, l1 * 0.33)),
                    E,
                    E,
                    a3(E, m3(tE, l2 * 0.33)),
                    // a hand that points away from the box would pull the forearm back into it
                    [c2[0], c2[1], zf > 0 ? Math.max(c2[2], zp) : Math.min(c2[2], zp)],
                    T,
                ];
                Q3 = Q3.map(function (p, i) {
                    return mix3(p, A[i], wgt);
                });
                Q2 = Q2.map(function (p, i) {
                    return mix3(p, L(A[i]), wgt);
                });
            }
        }
        var N = 12,
            pts = [],
            p3 = [],
            lab = [],
            face = sx > 0 ? 1 : 0,
            stem = 0,
            j;
        var at = function (x) {
            var h = x <= N ? 0 : 4,
                u = x <= N ? x / N : (x - N) / N;
            return [bez(Q3, h, u), bez(Q2, h, u)];
        };
        for (j = 0; j <= 2 * N; j++) {
            var q3 = at(j);
            pts.push(q3[1]);
            p3.push(q3[0]);
            lab.push(armLayer(j ? q3[0] : [q3[0][0] + sx * 0.012, q3[0][1], q3[0][2]]));
            if (stem === j && abreast(q3[0], face, aw / 2 / s)) stem++;
        }
        // a stretch beside the box goes with the nearest stretch that is not
        var near = function (from, step) {
            var out = [],
                last = 0,
                d = 99;
            for (var i = from; i >= 0 && i <= 2 * N; i += step) {
                if (lab[i]) {
                    last = lab[i];
                    d = 0;
                } else d++;
                out[i] = [last, d];
            }
            return out;
        };
        var nl = near(0, 1),
            nr = near(2 * N, -1),
            fallback = v.depth(xf.pt(T)) >= bodyDepth ? 2 : 1,
            raw = lab;
        lab = lab.map(function (l, i) {
            return l || (nl[i][0] && nl[i][1] <= nr[i][1] ? nl[i][0] : nr[i][0]) || nl[i][0] || fallback;
        });
        // abreast of a face turned away, the arm is behind the box: nothing of its stem goes over it, however
        // thin the face (a point beside the box would go with the stretch in front, half its width on the box)
        if (!shows[face]) for (j = 0; j < stem; j++) lab[j] = 1;
        var cut = stretches(pts, lab, raw, at, armLayer, 0, stem);
        // short: how much of the hand's length shows, 1 seen from the side. A hand that points at the viewer
        // closes into a fist, so the way it points on the sheet, which turns over there, hardly shows
        var hd2 = sub(Q2[7], Q2[6]),
            short = Math.hypot(hd2[0], hd2[1]) / (s * dist3(xf.pt(Q3[6]), xf.pt(Q3[7])) || 1);
        return {
            pts: pts,
            p3: p3,
            runs: cut.runs,
            cuts: cut.cuts,
            stem: stem,
            edges: socketEdges(face),
            lab: lab,
            raw: raw,
            given: [T, c2, q.tilt || 0],
            tip: Q2[7],
            dir: norm(hd2),
            short: clamp(short / 0.5, 0.15, 1),
            tipW: xf.pt(T),
        };
    }
    function drawProp(pr) {
        // comic: its colour plates, further apart the further it is out of focus
        if (comic && (o.ab || pr.far))
            [
                [CA_C, 1],
                [CA_R, -1],
            ].forEach(function (c) {
                var far = (pr.far || 0) * s * 0.5,
                    ax = o.ab ? o.ab[0] : 0;
                setMono(c[0]);
                ctx.save();
                ctx.globalAlpha = o.abA || 1;
                ctx.translate(c[1] * (ax + far), c[1] * (ax + far) * 0.35);
                battery(ctx, v, s, ink, pr.p, pr.ax);
                ctx.restore();
                setMono(null);
            });
        battery(ctx, v, s, ink, pr.p, pr.ax);
    }
    // The winter sweater (sweater.mjs): where it is and what the scenes do to it
    function wear() {
        var d = o.sweater.d || 0;
        drawSweater(ctx, {
            L: L,
            up: up,
            hidden: function (q) {
                return hitsBox(q, dq);
            },
            y: B + d,
            lo: B,
            hi: B + H,
            s: s,
            ink: ink,
            aw: aw,
            comic: comic,
            flat: flat,
            dangle: o.sweater.dangle || 0,
            flop: o.sweater.flop || 0,
            lift: o.sweater.lift || 0,
            k: o.sweater.k,
            c: [0, B + d + 0.5, 0],
            to: o.sweater.to,
            bundle: o.sweater.bundle,
            size: o.sweater.size,
        });
    }
    // The winter sweater's sleeve along an arm, when he wears it (sweater.mjs)
    function dress(sx) {
        if (o.sweater && !o.sweater.bundle && o.sweater.cover !== 0)
            arms[sx].sl = sleeveGeo(
                L,
                up,
                s,
                sx,
                B + (o.sweater.d || 0),
                arms[sx].pts,
                arms[sx].p3,
                aw,
                o.sweater.cover,
            );
    }
    // An arm's points out of a sleeve (wr) on its stretch r, and its hand at the end, one shape
    function bare(g, r, wr) {
        if (!wr) return;
        var f = function (c) {
            c.moveTo(wr[0][0], wr[0][1]);
            for (var k = 1; k < wr.length; k++) c.lineTo(wr[k][0], wr[k][1]);
        };
        stroke(ctx, f, aw + 2 * ink, C.ink, "butt");
        if (r.end) hand(ctx, "ink", g.tip, g.dir, aw, ink, g.short);
        stroke(ctx, f, aw, C.limb, "butt");
        if (r.end) hand(ctx, "fill", g.tip, g.dir, aw, ink, g.short);
        if (comic) limbTone(ctx, wr, aw);
    }
    // The stretches of an arm that belong to a pass (1 before the box, 2 after it)
    function drawArm(sx, pass) {
        var g = arms[sx],
            root = g.pts[0];
        g.runs.forEach(function (r) {
            // in the winter sweater, the stretch from the shoulder goes over it whenever the side it is sewn on faces
            // the viewer (the arm's own sorting turns it a hair later, and the shoulder would pop over the wool)
            if ((g.sl && r.root && up([sx, 0, 0]) ? 2 : r.lab) !== pass) return;
            var f = function (pts) {
                return function (c) {
                    c.moveTo(pts[0][0], pts[0][1]);
                    for (var k = 1; k < pts.length; k++) c.lineTo(pts[k][0], pts[k][1]);
                };
            };
            // over the box, the stem keeps to its own side of its face's edges
            var part = function (paint, run) {
                run = run || r;
                if (pass === 2 && run.stem) stemmed(run, g, aw, paint);
                else paint(run.pts, true, run.pts);
            };
            // where a stretch behind the box runs on under this one, the fill goes a little further than the
            // ink: it covers the grey line that the ink's flat end leaves on the stretch below
            var n = r.pts.length,
                more = function (a, c) {
                    var d = norm(sub(a, c));
                    return [a[0] + d[0] * 1.5, a[1] + d[1] * 1.5];
                },
                fr = r;
            if (pass === 2 && n > 1 && (r.lapH || r.lapT))
                fr = {
                    pts: (r.lapH ? [more(r.pts[0], r.pts[1])] : []).concat(
                        r.pts,
                        r.lapT ? [more(r.pts[n - 1], r.pts[n - 2])] : [],
                    ),
                    stem: r.stem && r.stem + (r.lapH ? 1 : 0),
                };
            // what the hand holds goes under the hand
            if (r.end && !flat && !o.armOnly)
                (o.props || []).forEach(function (pr) {
                    if (pr.hand === sx && pr.p) drawProp(pr);
                });
            if (r.end && comic && o.smear && o.smear[sx]) ribbon(ctx, o.smear[sx].map(v.p).concat([g.tip]), aw, ink);
            // in the winter sweater, only the arm out of its cuff shows, and the sleeve over the rest (sweater.mjs)
            if (g.sl) {
                var wr = wrist(g.sl, r);
                if (!g.sl.open) bare(g, r, wr);
                sleeve(ctx, g.sl, r, ink);
                if (g.sl.open) bare(g, r, wr);
                return;
            }
            // both outlines before both fills, so the hand and the arm read as one shape;
            // a flat end on the arm, a round root in the O
            part(function (pts, first) {
                if (r.root && first) poly(ctx, circle(root[0], root[1], aw / 2 + ink), C.ink, false);
                stroke(ctx, f(pts), aw + 2 * ink, C.ink, "butt");
            });
            if (r.end) hand(ctx, "ink", g.tip, g.dir, aw, ink, g.short);
            part(function (pts, first) {
                if (r.root && first) poly(ctx, circle(root[0], root[1], aw / 2), C.limb, false);
                stroke(ctx, f(pts), aw, C.limb, "butt");
            }, fr);
            if (r.end) hand(ctx, "fill", g.tip, g.dir, aw, ink, g.short);
            if (comic)
                part(function (_pts, _first, pts) {
                    limbTone(ctx, pts, aw);
                });
        });
    }
    // A leg like the show's: a hose from the hip that bends into an L-shaped foot of its
    // own thickness, round at the toe. The foot is given in the world (p under the ankle,
    // f toward the toe, u up through the ankle), so a planted foot stays where it is
    // while the box moves; without one it stands under its hip. Its points are sampled in the world and
    // sorted like an arm's: the stretches the box hides go before it, the ones in front of it after
    function legGeo(sx) {
        // legs (0 to 1): the legs swing out straight in front, toes up, as when he sits on the ground
        var kl = legK(o, sx);
        var q = (sx > 0 ? o.footR : o.footL) || {
            p: xf.pt([(sx * W) / 4, kl * B, kl * (D / 2 + LEG * 1.2)]),
            f: xf.dir(n3([0, kl, 1 - kl])),
            u: xf.dir(n3([0, 1 - kl, -kl])),
        };
        // the hip is a little inside the box, which hides it; sitting, the hips move to the front edge so the
        // legs clear the box
        var lw = aw * 1.05,
            r = lw / 2 / s,
            Hw = xf.pt([(sx * W) / 4, B + 0.05 * (1 - kl), kl * (D / 2 - 0.04)]);
        var A = a3(q.p, m3(q.u, r)),
            toe = a3(A, m3(q.f, r * 4.2));
        // down: the way the leg leaves the hip (forward when the legs are out); fw: the way the knee bends
        var len = dist3(Hw, A),
            down = xf.dir(n3([0, -(1 - kl), kl])),
            fw = xf.dir(n3([0, kl, 1 - kl]));
        // a leg shorter than its rest length bends at the knee, forward
        var slack = Math.max(0, LEG + 0.01 - len);
        var k1 = a3(a3(Hw, m3(down, len * 0.5)), m3(fw, slack * 1.5 - 0.025));
        var k2 = a3(a3(A, m3(q.u, len * 0.22)), m3(fw, slack * 0.8));
        if (q.knee) {
            // a knee lifted (q.knee, 0 to 1): two bones of a fixed length, the knee forward, and out to the side
            // by q.out (a knee seen from the front). What bends the knee is the part of forward that lies across
            // the leg (kp). It shrinks to nothing when the leg points along forward and comes back on the other
            // side, and a knee at its full bend whichever side would turn over there at once (the dance, as the
            // hips come forward over a planted foot): under 0.4 the bend shrinks with it, so the leg goes
            // straight through the line and bends again beyond
            var ax = n3(s3(A, Hw)),
                kw = a3(fw, m3(xf.dir([sx, 0, 0]), q.out || 0)),
                kp = s3(kw, m3(ax, kw[0] * ax[0] + kw[1] * ax[1] + kw[2] * ax[2])),
                kn = m3(kp, 1 / Math.max(Math.hypot(kp[0], kp[1], kp[2]), 0.4)),
                bone = 0.14,
                bulge = Math.sqrt(Math.max(0, bone * bone - (len * len) / 4)),
                Kd = a3(mix3(Hw, A, 0.5), m3(kn, bulge)),
                Kc = m3(s3(Kd, m3(a3(Hw, A), 0.125)), 1 / 0.75);
            k1 = mix3(k1, Kc, q.knee);
            k2 = mix3(k2, Kc, q.knee);
        }
        var Q = [Hw, k1, k2, A],
            N = 14,
            pts = [],
            raw = [],
            j;
        var at = function (x) {
            var w = x <= N ? bez(Q, 0, x / N) : mix3(A, toe, (x - N) / 2);
            return [xf.inv(w), v.p(w)];
        };
        // the hip is in the box, which hides it whichever way he turns: the leg shows from the box's surface on
        // (a hip on the bottom's own plane, as when he sits, counts as in)
        var look = function (wq) {
            return Math.min.apply(null, inBox(wq)) > -0.002 ? 1 : layer(wq) || beside(wq, r);
        };
        // its stem: in the box, then abreast of the bottom
        var stem = 0;
        for (j = 0; j <= N + 2; j++) {
            var w = at(j);
            pts.push(w[1]);
            raw.push(look(w[0]));
            if (stem === j && (Math.min.apply(null, inBox(w[0])) > -0.002 || abreast(w[0], 2, r))) stem++;
        }
        // a stretch clear of the box goes with its neighbours
        var lab = raw.slice(),
            last = 0;
        for (j = 0; j < lab.length; j++) last = lab[j] = lab[j] || last;
        for (j = lab.length - 1; j >= 0; j--) last = lab[j] = lab[j] || last;
        // clear of the box all along: before it, as when he stands
        if (!last) lab.fill(1);
        // under a bottom turned away, the leg is behind the box
        if (!shows[2]) for (j = 0; j < stem; j++) lab[j] = 1;
        var cut = stretches(pts, lab, raw, at, look, 1, stem);
        return {
            pts: pts,
            runs: cut.runs,
            cuts: cut.cuts,
            stem: stem,
            edges: socketEdges(2),
            lab: lab,
            raw: raw,
            given: [xf.inv(A), xf.inv(toe), kl, q.knee || 0, q.out || 0],
            lw: lw,
        };
    }
    // The stretches of a leg that belong to a pass (1 before the box, 2 after it)
    function drawLeg(sx, pass) {
        var g = legs[sx];
        g.runs.forEach(function (r) {
            if (r.lab !== pass) return;
            var f = function (pts) {
                return function (c) {
                    c.moveTo(pts[0][0], pts[0][1]);
                    for (var k = 1; k < pts.length; k++) c.lineTo(pts[k][0], pts[k][1]);
                };
            };
            var part = function (paint) {
                if (pass === 2 && r.stem) stemmed(r, g, g.lw, paint);
                else paint(r.pts, true, r.pts);
            };
            part(function (pts) {
                stroke(ctx, f(pts), g.lw + 2 * ink, C.ink);
            });
            part(function (pts) {
                stroke(ctx, f(pts), g.lw, C.limb);
            });
            if (comic)
                part(function (_pts, _first, pts) {
                    limbTone(ctx, pts, g.lw);
                });
        });
    }

    // comic: only where the hands are, for the smears
    if (o.probe) return { 1: armGeo(1).tipW, "-1": armGeo(-1).tipW };
    // the limbs alone, not painted, for the continuity sweep (test/render/sweep-limbs.ts): each one's points on
    // the canvas, the pass that draws each (lab), what the box does to each (raw), and what the pose gave it
    // (given: the wrist and the forearm's control point, the ankle and the toe, in the box's frame)
    if (o.trace) {
        var tr = {
            near: up([1, 0, 0]) ? 1 : -1,
            shows: shows,
            arms: { 1: armGeo(1), "-1": armGeo(-1) },
            legs: { 1: legGeo(1), "-1": legGeo(-1) },
        };
        // the winter sweater's sleeves: what may go wrong with them (test/render/sweater-sweep.ts)
        if (o.sweater)
            tr.sleeves = [-1, 1].map(function (sx) {
                arms[sx] = tr.arms[sx];
                dress(sx);
                var sl = arms[sx].sl;
                return sl ? sleeveFaults(sl, arms[sx].runs, L, up, s, B, B + H) : null;
            });
        return tr;
    }
    // comic: one arm alone, a ghost copy behind a fast hand
    if (o.armOnly) {
        arms[o.armOnly] = armGeo(o.armOnly);
        dress(o.armOnly);
        drawArm(o.armOnly, 1);
        drawArm(o.armOnly, 2);
        return;
    }

    // His shadow on the ground, smaller as he leaves it
    if (o.shadow && !flat) {
        var ex = xf.dir([1, 0, 0]),
            eh = n3([ex[0], 0, ex[2]]),
            eg = [-eh[2], 0, eh[0]];
        var lo = [1e9, 1e9, 1e9],
            hi = [-1e9, -1e9, -1e9];
        [x0, x1].forEach(function (cx) {
            [B, B + H].forEach(function (cy) {
                [z0, z1].forEach(function (cz) {
                    var w = xf.pt([cx, cy, cz]),
                        e = [w[0] * eh[0] + w[2] * eh[2], w[0] * eg[0] + w[2] * eg[2], w[1]];
                    for (var i = 0; i < 3; i++) {
                        lo[i] = Math.min(lo[i], e[i]);
                        hi[i] = Math.max(hi[i], e[i]);
                    }
                });
            });
        });
        var kk = 1 / (1 + 1.4 * Math.max(0, lo[2] - LEG)),
            ca = (lo[0] + hi[0]) / 2,
            cb = (lo[1] + hi[1]) / 2;
        var ra = ((hi[0] - lo[0]) / 2) * 1.05 * kk,
            rb = ((hi[1] - lo[1]) / 2) * 1.05 * kk,
            sh = [];
        for (var si = 0; si < 28; si++) {
            var st = (si / 28) * 2 * Math.PI,
                pa = ca + ra * Math.cos(st),
                pb = cb + rb * Math.sin(st);
            // (the boil names its points by their number, the same at both ends of a diameter: lying on his
            // side, the way its long axis points is taken either way)
            sh.push(v.p([pa * eh[0] + pb * eg[0], 0, pa * eh[2] + pb * eg[2]], [si % 14, 0, 0]));
        }
        if (comic) {
            // the shadow in dots, bigger toward its middle
            var shC = v.p([ca * eh[0] + cb * eg[0], 0, ca * eh[2] + cb * eg[2]]),
                shX = 1,
                shY = 1,
                shP = Math.max(4, s * 0.028);
            sh.forEach(function (p) {
                shX = Math.max(shX, Math.abs(p[0] - shC[0]));
                shY = Math.max(shY, Math.abs(p[1] - shC[1]));
            });
            ctx.globalAlpha = Math.min(1, 0.5 * o.shadow * kk);
            dots(ctx, sh, shC, shP, shP * 0.47, "#000000", function (x, y) {
                var dx = (x - shC[0]) / shX,
                    dy = (y - shC[1]) / shY;
                return clamp(1.2 - 0.8 * (dx * dx + dy * dy), 0, 1);
            });
        } else {
            ctx.globalAlpha = 0.22 * o.shadow * kk;
            poly(ctx, sh, "#000000", false);
        }
        ctx.globalAlpha = 1;
    }

    // The skateboard: under him (before his legs, which stand on it), or over him when it lies in front
    var board = flat ? null : o.board,
        boardOver = false;
    if (board) {
        var bl = layer(xf.inv(board.p));
        boardOver = bl ? bl === 2 : v.depth(board.p) >= bodyDepth;
        if (!boardOver) drawBoard(ctx, v, s, ink, board);
    }

    // Loose things: the box hides them, or they lie in front of it
    var loose = flat
        ? []
        : (o.props || []).filter(function (pr) {
              return pr.p && !pr.hand;
          });
    loose.forEach(function (pr) {
        var l = layer(xf.inv(pr.p));
        pr.over = l ? l === 2 : v.depth(pr.p) >= bodyDepth;
    });
    loose.forEach(function (pr) {
        if (!pr.over) drawProp(pr);
    });
    // dust behind the box goes under it
    var fx = flat ? [] : o.fx || [];
    fx.forEach(function (f) {
        f.under = layer(xf.inv(f.p)) === 1;
        if (f.under) fxDraw(ctx, v, s, ink, f);
    });

    // Far limbs first; the box hides the root of an arm whose O faces away
    var nearSide = up([1, 0, 0]) ? 1 : -1;
    arms[1] = armGeo(1);
    arms[-1] = armGeo(-1);
    dress(1);
    dress(-1);
    legs[1] = legGeo(1);
    legs[-1] = legGeo(-1);
    drawArm(-nearSide, 1);
    drawArm(nearSide, 1);
    drawLeg(-nearSide, 1);
    drawLeg(nearSide, 1);

    // the winter sweater folded, put away behind him: the box hides it
    if (o.sweater && o.sweater.behind) wear();
    // The box: a rounded box, each visible face with its own flat tone
    var faces = [
        { id: "front", n: [0, 0, 1], c: [0, yc, z1], u: [1, 0, 0], w: [0, 1, 0], hu: W / 2, hv: H / 2, col: C.front },
        { id: "back", n: [0, 0, -1], c: [0, yc, z0], u: [-1, 0, 0], w: [0, 1, 0], hu: W / 2, hv: H / 2, col: C.back },
        { id: "right", n: [1, 0, 0], c: [x1, yc, 0], u: [0, 0, -1], w: [0, 1, 0], hu: D / 2, hv: H / 2, col: C.side },
        { id: "left", n: [-1, 0, 0], c: [x0, yc, 0], u: [0, 0, 1], w: [0, 1, 0], hu: D / 2, hv: H / 2, col: C.side },
        { id: "top", n: [0, 1, 0], c: [0, B + H, 0], u: [1, 0, 0], w: [0, 0, -1], hu: W / 2, hv: D / 2, col: C.top },
        { id: "bottom", n: [0, -1, 0], c: [0, B, 0], u: [1, 0, 0], w: [0, 0, 1], hu: W / 2, hv: D / 2, col: C.side },
    ];
    var onFace = function (f, a, b, dz) {
        dz = dz || 0;
        return [
            f.c[0] + f.u[0] * a + f.w[0] * b + f.n[0] * dz,
            f.c[1] + f.u[1] * a + f.w[1] * b + f.n[1] * dz,
            f.c[2] + f.u[2] * a + f.w[2] * b + f.n[2] * dz,
        ];
    };
    var vis = faces.filter(function (f) {
            return up(f.n);
        }),
        all = [];
    // the silhouette is the whole box's, the faces turned away too, so no face pops into the outline. A face
    // seen by its edge is smaller by its corners' rounding and grows to its size as it turns to us: at full
    // size its ends would stand past its neighbours' round corners and square them (his bottom, from the front)
    faces.forEach(function (f) {
        var e = 2 * RND * (1 - seen(f.n)),
            full = rrect(0, 0, 2 * f.hu, 2 * f.hv, RND);
        f.pts = rrect(0, 0, 2 * f.hu - e, 2 * f.hv - e, RND).map(function (q, i) {
            return named(onFace(f, q[0], q[1]), onFace(f, full[i][0], full[i][1]));
        });
        all = all.concat(f.pts);
    });
    // the hatch hangs out of his back when it is open: with his back turned away it is drawn first, under the
    // box, and leaves its outline as slowly as it came into it
    if (!flat && !up(faces[1].n)) back(true);
    // the silhouette first, so the gaps the rounded corners leave are filled and inked
    poly(ctx, hull(all), C.side, true, ink * 2.3);
    if (!flat) {
        TOUCH.body = hull(all);
        TOUCH.buttons = [];
        TOUCH.screen = [];
        TOUCH.screenQuad = null;
    }
    // comic: dots in a face in the shade, bigger toward its bottom
    var tone = function (f) {
        var top = L(onFace(f, 0, f.hv)),
            ax = sub(L(onFace(f, 0, -f.hv)), top),
            l2 = ax[0] * ax[0] + ax[1] * ax[1] || 1;
        var k0 = f.id === "back" ? 0.45 : f.id === "bottom" ? -1 : 0.1,
            pitch = Math.max(4, s * 0.028);
        dots(ctx, f.pts, L(f.c), pitch, pitch * 0.41, shade(f.col, 0.76), function (x, y) {
            return clamp((((x - top[0]) * ax[0] + (y - top[1]) * ax[1]) / l2 - k0) / (1 - k0), 0, 1);
        });
    };
    // comic: an outline's two plates, out of register under the ink
    var fringe = function (fn) {
        if (!comic || !o.ab) return;
        [
            [CA_C, 1],
            [CA_R, -1],
        ].forEach(function (c) {
            setMono(c[0]);
            ctx.save();
            ctx.globalAlpha = o.abA || 1;
            ctx.translate(c[1] * o.ab[0], c[1] * o.ab[1]);
            fn();
            ctx.restore();
            setMono(null);
        });
    };
    vis.forEach(function (f) {
        if (flat) {
            // a plate: the silhouette is enough, and the hatch when it hangs out of it
            if (f.id === "back" && hatch > 0.02) back();
            return;
        }
        if (comic && f.id !== "front" && f.id !== "top") {
            poly(ctx, f.pts, f.col, false);
            tone(f);
        } else poly(ctx, f.pts, f.col, !comic, ink * 1.15);
        if (comic) {
            fringe(function () {
                poly(ctx, f.pts, null, true, ink * 1.15);
            });
            poly(ctx, f.pts, null, true, ink * 1.15);
        }
        if (f.id === "front") front(f);
        else if (f.id === "back") back();
        else if (f.id === "right" || f.id === "left") side(f.id === "right" ? 1 : -1);
    });

    function front(f) {
        // as: the height that names the points for the boil, when theirs changes
        var F = function (pts, dz, as) {
            return pts.map(function (q) {
                return named(onFace(f, q[0], q[1] + 0, dz), onFace(f, q[0], q[1] + 0, as === undefined ? dz : as));
            });
        };
        // a button stands a little proud of the face: its side wall in a darker tone
        // pressed (o.press is its id), it sinks almost flush with the face
        // in profile it would show past his edge, and vanish at once as his front turns away: it sinks flush
        // as his front comes to its edge
        var raised = function (pts, col, id) {
            var n = 4,
                k,
                rz = id === o.press ? KEY_RAISE * 0.15 : KEY_RAISE,
                kz = seen(f.n);
            // each ring projected once: the outlines, the wall and the top share them
            var ring = [],
                wall = shade(col, 0.6);
            for (k = 0; k <= n; k++) ring.push(F(pts, (kz * rz * k) / n, (rz * k) / n));
            for (k = 0; k <= n; k++) poly(ctx, ring[k], null, true, ink * 1.6);
            for (k = 0; k < n; k++) poly(ctx, ring[k], wall, false);
            poly(ctx, ring[n], id === o.press ? shade(col, 0.8) : col, true, ink * 0.8);
            TOUCH.buttons.push({ id: id, pts: ring[n] });
        };
        fringe(function () {
            poly(ctx, F(rrect(0, 0.24, 0.46, 0.38, 0.05)), null, true, ink);
        });
        var tube = sc.tube;
        poly(
            ctx,
            F(rrect(0, 0.24, 0.46, 0.38, 0.05)),
            sc.flash ? C.noise : sc.off || tube ? C.screenOff : C.screen,
            true,
            ink,
        );
        if (tube) tubeDraw(F, tube);
        else if (sc.static) {
            for (var i = 0; i < 9; i++) {
                var h = hash3(i, o.seed || 0, 3.1, 7.7),
                    y = 0.07 + 0.34 * h[0],
                    xa = -0.23 + 0.3 * h[1];
                stroke(
                    ctx,
                    function (g) {
                        var q = F([
                            [xa, y],
                            [Math.min(0.19, xa + 0.06 + 0.2 * h[0] * h[1]), y],
                        ]);
                        g.moveTo(q[0][0], q[0][1]);
                        g.lineTo(q[1][0], q[1][1]);
                    },
                    ink * 1.2,
                    C.noise,
                );
            }
        } else if (!sc.off && !sc.flash) {
            var faceOn = !sc.art || sc.art.k < 1;
            if (faceOn) {
                fringe(function () {
                    screenFace(F);
                });
                screenFace(F);
            }
            // a picture the canvas refuses: his face rather than nothing
            if (sc.art && !flat && !screenArt(F, sc.art) && !faceOn) {
                fringe(function () {
                    screenFace(F);
                });
                screenFace(F);
            }
        }
        if (!flat) {
            TOUCH.screen = F(rrect(0, 0.24, 0.46, 0.38, 0.05));
            // its top left, top right and bottom left corners, to tell where on it a click lands
            TOUCH.screenQuad = F([
                [-0.23, 0.43],
                [0.23, 0.43],
                [-0.23, 0.05],
            ]);
        }
        poly(ctx, F(rrect(-0.12, -0.04, 0.3, 0.025, 0.004)), C.slot, true, ink * 0.8);
        raised(circle(0.22, -0.04, 0.018), C.blue, "blue");
        var cx0 = -0.17,
            cy0 = -0.16,
            a1 = 0.065,
            b1 = 0.022;
        raised(
            [
                [cx0 - b1, cy0 + a1],
                [cx0 + b1, cy0 + a1],
                [cx0 + b1, cy0 + b1],
                [cx0 + a1, cy0 + b1],
                [cx0 + a1, cy0 - b1],
                [cx0 + b1, cy0 - b1],
                [cx0 + b1, cy0 - a1],
                [cx0 - b1, cy0 - a1],
                [cx0 - b1, cy0 - b1],
                [cx0 - a1, cy0 - b1],
                [cx0 - a1, cy0 + b1],
                [cx0 - b1, cy0 + b1],
            ],
            C.dpad,
            "dpad",
        );
        raised(
            [
                [0.06, -0.12],
                [0.11, -0.12],
                [0.085, -0.075],
            ],
            C.tri,
            "tri",
        );
        raised(circle(0.2, -0.14, 0.034), C.green, "green");
        raised(circle(0.1, -0.23, 0.052), C.red, "red");
        raised(rrect(-0.2, -0.36, 0.09, 0.026, 0.013), C.blue, "pillL");
        raised(rrect(-0.07, -0.36, 0.09, 0.026, 0.013), C.blue, "pillR");
    }

    // The old TV's switch: what shows (the picture, his face or nothing) squeezed about the screen's centre to a
    // line or a dot, glowing, on the dark screen
    function tubeDraw(F0, tb) {
        var F = function (pts, dz) {
                return F0(
                    pts.map(function (q) {
                        return [q[0] * tb.sx, 0.24 + (q[1] - 0.24) * tb.sy];
                    }),
                    dz,
                );
            },
            edge = rrect(0, 0.24, 0.46, 0.38, 0.05);
        if (sc.art) screenArt(F, sc.art, true);
        else if (!sc.blank) {
            poly(ctx, F(edge), C.screen, false);
            screenFace(F);
        }
        if (tb.glow <= 0.001) return;
        ctx.save();
        ctx.globalAlpha = 0.45 * tb.glow;
        poly(
            ctx,
            F0(
                edge.map(function (q) {
                    return [
                        q[0] * Math.min(1, tb.sx * 1.15 + 0.03),
                        0.24 + (q[1] - 0.24) * Math.min(1, tb.sy * 3 + 0.03),
                    ];
                }),
            ),
            C.glow,
            false,
        );
        ctx.globalAlpha = tb.glow;
        poly(ctx, F(edge), C.glow, false);
        ctx.restore();
        if (comic && tb.glow > 0.5)
            fringe(function () {
                poly(ctx, F(edge), null, true, ink * 0.8);
            });
    }

    // The screen's face: eyes open, wide, half (tired), closed (content); mouth smile,
    // open, o (surprised), flat
    function screenFace(F) {
        if (sc.hey !== undefined) return heyFace(F, HEY[sc.hey]);
        var eyes = sc.eyes || "open",
            mouth = sc.mouth || "smile",
            k,
            t,
            sm = [];
        // look: the eyes and the mouth slide a little on the screen
        var lk = sc.look || [0, 0],
            F0 = F;
        F = function (pts, dz) {
            return F0(
                pts.map(function (q) {
                    return [q[0] + lk[0], q[1] + lk[1]];
                }),
                dz,
            );
        };
        var path = function (pts) {
            return function (g) {
                var q = F(pts);
                g.moveTo(q[0][0], q[0][1]);
                q.forEach(function (r) {
                    g.lineTo(r[0], r[1]);
                });
            };
        };
        [-0.08, 0.08].forEach(function (ex) {
            var pts = [];
            if (eyes === "happy") {
                for (k = 0; k <= 8; k++) {
                    t = (Math.PI * k) / 8;
                    pts.push([ex + 0.026 * Math.cos(t), 0.258 + 0.022 * Math.sin(t)]);
                }
                stroke(ctx, path(pts), ink, C.ink);
            } else if (eyes === "closed") {
                for (k = 0; k <= 8; k++) {
                    t = Math.PI * (1 + k / 8);
                    pts.push([ex + 0.026 * Math.cos(t), 0.27 + 0.018 * Math.sin(t)]);
                }
                stroke(ctx, path(pts), ink, C.ink);
            } else if (eyes === "half") {
                for (k = 0; k <= 8; k++) {
                    t = Math.PI * (1 + k / 8);
                    pts.push([ex + 0.016 * Math.cos(t), 0.262 + 0.014 * Math.sin(t)]);
                }
                poly(ctx, F(pts), C.ink, false);
                stroke(
                    ctx,
                    path([
                        [ex - 0.026, 0.264],
                        [ex + 0.026, 0.264],
                    ]),
                    ink,
                    C.ink,
                );
            } else if (o.blink || sc.blink || (sc.wink && ex > 0))
                stroke(
                    ctx,
                    path([
                        [ex - 0.02, 0.265],
                        [ex + 0.02, 0.265],
                    ]),
                    ink,
                    C.ink,
                );
            else if (eyes === "wide") poly(ctx, F(circle(ex, 0.275, 0.019, 0.026)), C.ink, false);
            else poly(ctx, F(circle(ex, 0.27, 0.014, 0.02)), C.ink, false);
        });
        // the show's mouth: a band of teeth under the lip and a tongue at the bottom, both cut to the D of half
        // width rx and depth ry under the line top
        var inside = function (rx, ry, top) {
            var u = ry / 0.06,
                low = function (x) {
                    return top - ry * Math.sqrt(Math.max(0, 1 - (x * x) / (rx * rx)));
                },
                th = 0.013 * u,
                tw = rx * Math.sqrt(1 - (th * th) / (ry * ry)),
                xr = (rx * 0.038) / 0.06,
                yr = low(xr),
                tg = [],
                j,
                x;
            poly(
                ctx,
                F([
                    [-rx, top],
                    [rx, top],
                    [tw, top - th],
                    [-tw, top - th],
                ]),
                C.noise,
                false,
            );
            for (j = 0; j <= 8; j++) {
                x = -xr + (xr * j) / 4;
                tg.push([x, yr + 0.012 * u * (1 - (x * x) / (xr * xr))]);
            }
            for (j = 8; j >= 0; j--) {
                x = -xr + (xr * j) / 4;
                tg.push([x, low(x)]);
            }
            poly(ctx, F(tg), HEY_INK.m, false);
        };
        // his voice's mouth (lipsync.mjs)
        if (sc.lips) drawLips(ctx, F, sc.lips, ink);
        else if (mouth === "open") {
            // a D-shaped open mouth, flat on top
            for (k = 0; k <= 12; k++) {
                t = Math.PI * (1 + k / 12);
                sm.push([0.06 * Math.cos(t), 0.215 + 0.06 * Math.sin(t)]);
            }
            poly(ctx, F(sm), C.mouth, false);
            inside(0.06, 0.06, 0.215);
            poly(ctx, F(sm), null, true, ink);
        } else if (mouth === "wide" || mouth === "fv") {
            // speaking: a wide shallow D (e, i), or a small one with the upper teeth on the lip (f, v)
            var fv = mouth === "fv",
                rx = fv ? 0.05 : 0.07,
                ry = fv ? 0.032 : 0.036,
                top = fv ? 0.208 : 0.212;
            for (k = 0; k <= 12; k++) {
                t = Math.PI * (1 + k / 12);
                sm.push([rx * Math.cos(t), top + ry * Math.sin(t)]);
            }
            poly(ctx, F(sm), C.mouth, false);
            if (!fv) {
                inside(rx, ry, top);
                poly(ctx, F(sm), null, true, ink);
            } else {
                poly(
                    ctx,
                    F([
                        [-0.038, top],
                        [0.038, top],
                        [0.03, top - 0.013],
                        [-0.03, top - 0.013],
                    ]),
                    C.noise,
                    false,
                );
                poly(ctx, F(sm), null, true, ink);
            }
        } else if (mouth === "round") poly(ctx, F(circle(0, 0.185, 0.03, 0.036)), C.mouth, true, ink);
        else if (mouth === "closed") {
            // speaking: the lips shut on m, b, p, a short line with its corners up
            for (k = 0; k <= 8; k++) {
                t = -1 + k / 4;
                sm.push([0.045 * t, 0.196 + 0.008 * t * t]);
            }
            stroke(ctx, path(sm), ink, C.ink);
        } else if (mouth === "o") poly(ctx, F(circle(0, 0.18, 0.022, 0.028)), C.mouth, true, ink);
        else if (mouth === "flat")
            stroke(
                ctx,
                path([
                    [-0.06, 0.19],
                    [0.02, 0.19],
                ]),
                ink,
                C.ink,
            );
        else {
            for (k = 0; k <= 10; k++) {
                t = Math.PI * (1.15 + (0.7 * k) / 10);
                sm.push([0.07 * Math.cos(t), 0.2 + 0.045 * Math.sin(t)]);
            }
            stroke(ctx, path(sm), ink, C.ink);
        }
    }

    // A picture on the screen (a video's, a song's cover), k its opacity, cut to fill the screen like a TV;
    // ui ("play" or "pause"): the media controls along its bottom, under the pointer. false: the canvas refused it
    function screenArt(F, art, bare) {
        var edge = F(rrect(0, 0.24, 0.46, 0.38, 0.05)),
            q = F([
                [-0.23, 0.43],
                [0.23, 0.43],
                [-0.23, 0.05],
            ]);
        var iw = art.w || 16,
            ih = art.h || 9,
            sa = 0.46 / 0.38,
            sw = iw,
            sh = ih;
        if (iw / ih > sa) sw = ih * sa;
        else sh = iw / sa;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(edge[0][0], edge[0][1]);
        edge.forEach(function (p) {
            ctx.lineTo(p[0], p[1]);
        });
        ctx.closePath();
        ctx.clip();
        ctx.globalAlpha = art.k;
        ctx.save();
        // the picture's own pixels onto the screen's plane (an affine map: the view is orthographic)
        ctx.transform(
            (q[1][0] - q[0][0]) / sw,
            (q[1][1] - q[0][1]) / sw,
            (q[2][0] - q[0][0]) / sh,
            (q[2][1] - q[0][1]) / sh,
            q[0][0],
            q[0][1],
        );
        // the whole picture, its overflow cut by the screen's edge: a source rectangle is refused (index size
        // error) when the picture the canvas holds is smaller than art says. Should the canvas still refuse it,
        // his face shows instead, and the rest of him is still drawn
        try {
            ctx.drawImage(art.url, (sw - iw) / 2, (sh - ih) / 2, iw, ih);
        } catch (_e) {
            ctx.restore();
            ctx.restore();
            return false;
        }
        ctx.restore();
        if (art.ui) {
            ctx.globalAlpha = 0.72 * art.k;
            poly(ctx, F(rrect(0, 0.1, 0.4, 0.085, 0.03)), "#1c1c1c", false);
            ctx.globalAlpha = art.k;
            var ic = "#fffbe6",
                y = 0.1;
            // previous and next: a bar and a triangle; in the middle, play or pause
            [-1, 1].forEach(function (d) {
                var x = d * 0.12;
                poly(
                    ctx,
                    F([
                        [x - d * 0.016, y + 0.022],
                        [x - d * 0.016, y - 0.022],
                        [x + d * 0.014, y],
                    ]),
                    ic,
                    false,
                );
                poly(ctx, F(rrect(x + d * 0.02, y, 0.008, 0.044, 0.002)), ic, false);
            });
            if (art.ui === "pause")
                [-0.011, 0.011].forEach(function (x) {
                    poly(ctx, F(rrect(x, y, 0.011, 0.05, 0.003)), ic, false);
                });
            else
                poly(
                    ctx,
                    F([
                        [-0.014, y + 0.026],
                        [-0.014, y - 0.026],
                        [0.022, y],
                    ]),
                    ic,
                    false,
                );
        }
        ctx.restore();
        if (!bare) poly(ctx, edge, null, true, ink);
        return true;
    }

    // The hey face: its cells over the screen (0.46 by 0.38), a run of one colour drawn as one quad
    function heyFace(F, rows) {
        var cw = 0.46 / HEY_W,
            ch = 0.38 / rows.length,
            e = 0.0004;
        rows.forEach(function (row, y) {
            for (var x = 0, x1; x < row.length; x = x1) {
                for (x1 = x + 1; row[x1] === row[x]; x1++);
                if (row[x] === ".") continue;
                var l = -0.23 + x * cw - e,
                    r = -0.23 + x1 * cw + e,
                    tp = 0.43 - y * ch + e,
                    bt = 0.43 - (y + 1) * ch - e;
                poly(
                    ctx,
                    F([
                        [l, tp],
                        [r, tp],
                        [r, bt],
                        [l, bt],
                    ]),
                    HEY_INK[row[x]],
                    false,
                );
            }
        });
    }

    // Side details: speaker holes and BMO; the arm leaves the O
    function side(sx) {
        var X = (sx * W) / 2;
        var S = function (pts) {
            return pts.map(function (q) {
                return L([X, q[1], q[0]]);
            });
        };
        // seven speaker holes in the upper third, as in the show
        [
            [-0.05, 0.8],
            [0.04, 0.79],
            [-0.09, 0.74],
            [0.0, 0.735],
            [0.09, 0.73],
            [-0.06, 0.68],
            [0.03, 0.67],
        ].forEach(function (h) {
            poly(ctx, S(circle(h[0] * sx, B + h[1], 0.014, 0.012)), C.ink, false);
        });
        // B and M packed above the O, letter tops toward the back
        [
            ["B", ARM_Y + 0.29],
            ["M", ARM_Y + 0.145],
        ].forEach(function (l) {
            var o0 = L([X, B + l[1], 0]),
                ou = L([X, B + l[1], -sx]),
                ov = L([X, B + l[1] - 1, 0]);
            ctx.save();
            // one unit of the frame is a centimetre, so the font size is a real pixel size
            ctx.setTransform(
                (ou[0] - o0[0]) / 100,
                (ou[1] - o0[1]) / 100,
                (ov[0] - o0[0]) / 100,
                (ov[1] - o0[1]) / 100,
                o0[0],
                o0[1],
            );
            ctx.rotate(Math.PI / 2);
            ctx.fillStyle = C.letter;
            ctx.font = "bold 17px sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "alphabetic";
            // half the cap height down, so the letter's middle sits on the line
            ctx.fillText(l[0], 0.0, 6.1);
            ctx.restore();
        });
        // the O is a ring drawn on the arm socket, so the arm always leaves its middle
        poly(ctx, S(circle(0, B + ARM_Y, 0.064, 0.062)), C.letter, false);
        poly(ctx, S(circle(0, B + ARM_Y, 0.03, 0.026)), C.side, false);
    }

    // The back: five vents, a slot, and the battery compartment behind its hatch (hinged
    // at its bottom edge, 4 screws). The batteries sit inside: the opening clips them.
    function back(doorOnly) {
        var Bk = function (pts, dz) {
            return pts.map(function (q) {
                return L([q[0], q[1], z0 - (dz || 0)]);
            });
        };
        for (var i = -2; i <= 2 && !doorOnly; i++)
            poly(ctx, Bk(rrect(i * 0.1, B + 0.81, 0.036, 0.17, 0.018)), C.vent, true, ink * 0.9);
        if (!doorOnly) poly(ctx, Bk(rrect(0, B + 0.16, 0.2, 0.03, 0.012)), C.slot, true, ink * 0.8);
        var hx = 0.16,
            hy0 = B + 0.3,
            hy1 = B + 0.62,
            door = rrect(0, (hy0 + hy1) / 2, 2 * hx, hy1 - hy0, 0.02);
        if (hatch > 0.02 && !doorOnly) {
            var hole = Bk(door);
            poly(ctx, hole, shade(C.hole, 0.62), false);
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(hole[0][0], hole[0][1]);
            hole.forEach(function (q) {
                ctx.lineTo(q[0], q[1]);
            });
            ctx.closePath();
            ctx.clip();
            // the far wall, seen through the opening, with a rib between the two batteries
            poly(ctx, Bk(door, -0.085), C.hole, true, ink * 0.8);
            line(ctx, L([-hx, B + 0.46, z0 + 0.085]), L([hx, B + 0.46, z0 + 0.085]), ink * 1.4, C.slot);
            SLOTS.forEach(function (sl, k) {
                if (slots[k]) battery(ctx, v, s, ink, xf.pt([sl[0], B + sl[1] - LEG, sl[2]]), xf.dir([1, 0, 0]));
            });
            ctx.restore();
            poly(ctx, hole, null, true, ink);
        }
        // the hatch swings out and down about its bottom edge; past the level it shows its inner side
        var ch = Math.cos(hatch),
            shh = Math.sin(hatch),
            inner = !up([0, -shh, -ch]);
        var Hp = function (pts) {
            return pts.map(function (q) {
                var dy = q[1] - hy0;
                return L([q[0], hy0 + dy * ch, z0 - dy * shh - 0.002]);
            });
        };
        poly(ctx, Hp(door), inner ? shade(C.back, 0.72) : C.back, true, ink);
        if (!inner)
            [
                [-1, -1],
                [1, -1],
                [-1, 1],
                [1, 1],
            ].forEach(function (c) {
                poly(
                    ctx,
                    Hp(circle(c[0] * (hx - 0.03), (hy0 + hy1) / 2 + c[1] * ((hy1 - hy0) / 2 - 0.03), 0.011)),
                    C.ink,
                    false,
                );
            });
    }

    // the winter sweater over the box (sweater.mjs), under what comes in front of him; it hides his buttons
    if (o.sweater && !o.sweater.behind) {
        wear();
        if (!flat && !o.sweater.bundle && (o.sweater.d || 0) < 0.3) TOUCH.buttons = [];
    }
    drawLeg(-nearSide, 2);
    drawLeg(nearSide, 2);
    drawArm(-nearSide, 2);
    drawArm(nearSide, 2);
    loose.forEach(function (pr) {
        if (pr.over) drawProp(pr);
    });
    if (board && boardOver) drawBoard(ctx, v, s, ink, board);
    fx.forEach(function (f) {
        if (!f.under) fxDraw(ctx, v, s, ink, f);
    });
}

// Each face hands its own touch areas to fill, before it paints
export function setTouch(touch) {
    TOUCH = touch;
}

export { battery, draw };

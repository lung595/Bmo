// Spider-Verse mode (comic). One frame is: panel backdrops; two colour plates (the
// figure flat in red and in cyan, a little late and out of register, on big moves only);
// the drawing with its halftone and smears; then the paper's grain and gutters, the close-up
// panels, spider-sense, the lettering, the balloons and the narration boxes. At its comic
// moments the action is held as a freeze frame while the page builds up, so the comic scene
// is longer than the smooth one.
//
// A page of its own (a move's, a fall's, a song's, the dance's: all but the swap's) is laid out
// here, the same for all (layout): the balloon or the word has its place, and the panel's
// camera sets him in the room that is left, whole, his feet and shadow in the panel.

import { draw } from "./body.mjs";
import { D, H, LEG, W } from "./dimensions.mjs";
import { clamp, dist3, hash3, sstep } from "./geometry.mjs";
import { ALT, C, C0, CA_C, CA_R, poly, setMono, setPalette, stroke } from "./ink.mjs";
import { caps, capsWidth, lettering, spell, WORD_POP, wordPlace } from "./lettering.mjs";
import { track } from "./motion.mjs";
import { balloon, balloonLayout, grain, gutters, PAPER, tint } from "./print.mjs";
import { bodyXf, frame, view } from "./projection.mjs";
import { COM, IMPACT, K, PI, T_DIE } from "./swap.mjs";
import { CAPS, COMIC_PACE, CUT_A, CUT_B, FOCUS, glitchAt, MOMENTS, PAGE } from "./swap-comic.mjs";

// Spider-sense: wavy lines that quiver over his head; u runs 0 to 1, n is the drawing
function sense(ctx, o, u, n, ab) {
    var v = view(o),
        xf = bodyXf(o),
        s = o.s,
        c = v.p(xf.pt([0, LEG + (o.bob || 0) + H * 0.84, 0]));
    var grow = Math.min(1, 0.4 + 2.4 * u) * (u > 0.85 ? 0.55 : 1),
        lw = Math.max(1.6, s * 0.014);
    [
        [CA_C, ab[0], ab[1]],
        [CA_R, -ab[0], -ab[1]],
        [C.ink, 0, 0],
        ["#fffbe6", 0, 0],
    ].forEach(function (pl, pi) {
        for (var i = 0; i < 6; i++) {
            var h = hash3(i, n, 4.4, 2.2),
                a = -PI / 2 + (i - 2.5) * 0.47 + (h[0] - 0.5) * 0.14,
                e = [Math.cos(a), Math.sin(a)];
            var r0 = s * (0.5 + 0.04 * h[1]),
                len = s * 0.16 * grow * (0.7 + 0.6 * h[0]),
                pts = [];
            for (var j = 0; j <= 10; j++) {
                var q = j / 10,
                    d = r0 + len * q,
                    w = Math.sin(q * PI * 3.4 + h[1] * 6.3) * s * 0.017 * (0.45 + 0.55 * q);
                pts.push([c[0] + pl[1] + e[0] * d - e[1] * w, c[1] + pl[2] + (e[1] * d + e[0] * w) * 0.86]);
            }
            stroke(
                ctx,
                function (g) {
                    g.moveTo(pts[0][0], pts[0][1]);
                    pts.forEach(function (p) {
                        g.lineTo(p[0], p[1]);
                    });
                },
                pi === 2 ? lw * 2.3 : pi === 3 ? lw : lw * 2.3,
                pl[0],
            );
        }
    });
}
// A narration box: yellow, inked, with a hard shadow; x, y in sheet pixels
function caption(ctx, text, x, y, rot, sc, right) {
    var sp = spell(text);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(sc, sc);
    ctx.font = "italic bold 11px sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    var tw = sp ? (capsWidth(sp) * 8) / 6 : ctx.measureText(text).width,
        bw = tw + 14,
        bh = 19,
        bx = right ? -bw : 0;
    ctx.fillStyle = C.ink;
    ctx.fillRect(bx + 2.5, 2.5, bw, bh);
    ctx.fillStyle = "#ffdf3d";
    ctx.fillRect(bx, 0, bw, bh);
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(bx, 0, bw, bh);
    if (sp) caps(ctx, sp, bx + bw / 2, 9.7, 8, C.ink, 1);
    else {
        ctx.fillStyle = C.ink;
        ctx.fillText(text, bx + 7, 13.5);
    }
    ctx.restore();
}

// A balloon where the page wants it: its middle at x, y (sheet pixels) and where its tail points, kept whole inside
// the panel's margins whatever its line; think: a thought
function bubble(ctx, text, x, y, tail, think, pop, n) {
    var at = bubbleAt(ctx, text, x, y);
    balloon(ctx, at.L, at.x, at.y, tail, pop, n, think);
}
function bubbleAt(ctx, text, x, y) {
    var L = balloonLayout(ctx, text, 150, 10);
    return { L: L, x: clamp(x, SAFE + L.a, 320 - SAFE - L.a), y: clamp(y, SAFE + L.b, 360 - SAFE - L.b) };
}
// The margin kept clear inside the panel's border, in sheet pixels (the border is 8 in)
var SAFE = 17;

// A page laid out. One of its own (own: all but the swap's): the balloon at the top, in the middle, with clear room
// around it, or the word where its moment puts it. The swap's keep the places their moments give the word, the
// balloon and the close-ups. Then, for both, the panel's camera: how much smaller (z) and how far (d, canvas
// pixels, about the point p) he is drawn so that his box and his feet sit whole in the room that is left, in its
// middle. Set once a page, from its first drawing: a song's page goes on while he moves, and the camera must not
// follow him
function layout(ctx, o, mo, X0, Y0, k, own) {
    var L = own && mo.say ? balloonLayout(ctx, mo.say[1], 196, 11.5) : null,
        zone = [20, SAFE, 300, 340],
        wp;
    if (L) zone[1] = SAFE + 2 * L.b + 20;
    // a page can have both (the sweater's: the balloon at the top, COZY ! at the bottom): he stands between them
    if (mo.word) {
        wp = wordPlace(mo.word[0], mo.word[1], mo.word[2], mo.word[3], mo.word[4]);
        if (wp[1] > 180) zone[3] = wp[1] - wp[2] * 0.56;
        else zone[1] = Math.max(zone[1], wp[1] + wp[2] * 0.56);
    }
    // the swap's balloon, placed by its moment: along the top of the page, he stands under it
    if (!L && mo.say && mo.say[3] < 70) {
        var at = bubbleAt(ctx, mo.say[1], mo.say[2], mo.say[3]);
        zone[1] = Math.max(zone[1], at.y + at.L.b + 6);
    }
    var xf = bodyXf(o),
        v = view(o),
        y0 = LEG + (o.bob || 0),
        lo = [1e9, 1e9],
        hi = [-1e9, -1e9];
    var see = function (q) {
        var p = v.p(xf.pt(q));
        lo = [Math.min(lo[0], p[0]), Math.min(lo[1], p[1])];
        hi = [Math.max(hi[0], p[0]), Math.max(hi[1], p[1])];
    };
    [-1, 1].forEach(function (sx) {
        [-1, 1].forEach(function (sz) {
            see([(sx * W) / 2, y0, (sz * D) / 2]);
            see([(sx * W) / 2, y0 + H, (sz * D) / 2]);
        });
        see([sx * 0.2, 0, 0]);
    });
    // room for his arms at the sides and his shadow under his feet
    var bw = (hi[0] - lo[0]) / k + 20,
        bh = (hi[1] - lo[1]) / k + 12,
        z = clamp(Math.min((zone[2] - zone[0]) / bw, (zone[3] - zone[1]) / bh), 0.6, 1),
        slack = zone[3] - zone[1] - bh * z;
    // under a balloon he stands close to it; else in the middle of his room
    var cy = zone[1] + (L && !wp ? Math.min(slack / 2, 6) : slack / 2) + (bh * z) / 2 - 6 * z,
        p = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
    return { L: L, z: z, p: p, d: [X0 + 160 * k - p[0], Y0 + cy * k - p[1]] };
}
// o drawn as the panel's camera sees him, f of the way there
function shoot(o, fit, f) {
    var z = 1 + (fit.z - 1) * f;
    o.ox = fit.p[0] + (o.ox - fit.p[0]) * z + fit.d[0] * f;
    o.oy = fit.p[1] + (o.oy - fit.p[1]) * z + fit.d[1] * f;
    o.s *= z;
}

// The part of an outline (canvas pixels) at or under the height y
function under(pts, y) {
    var out = [];
    pts.forEach(function (p, i) {
        var q = pts[(i + 1) % pts.length];
        if (p[1] >= y) out.push(p);
        if (p[1] >= y !== q[1] >= y) out.push([p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]), y]);
    });
    return out;
}
// A small panel's dots (a half of the page, a close-up): three screens, heavier toward its bottom
function tone(ctx, G, pts, color) {
    var lo = 1e9,
        hi = -1e9;
    pts.forEach(function (p) {
        lo = Math.min(lo, p[1]);
        hi = Math.max(hi, p[1]);
    });
    [
        [0, 0.1],
        [0.4, 0.17],
        [0.72, 0.25],
    ].forEach(function (b) {
        var part = b[0] ? under(pts, lo + (hi - lo) * b[0]) : pts;
        if (part.length > 2) tint(ctx, G, color, b[1], 1, part);
    });
}
// The colour plate that slips out of register on a page: magenta on a cold ground, cyan on a warm one
function slip(ground) {
    var n = parseInt(ground.slice(1), 16);
    return (n & 255) > ((n >> 16) & 255) ? "#ff3fa4" : CA_C;
}
// The page behind a held moment, printed: the ground, rays from c, Ben-Day dots that grow away from it on the
// sheet's own screen (a plate of them out of register), ink lines that run in from the edges, and a blast behind
// him, R wide, inked heavier at its lower right; n names the drawing (the rays and the lines shake)
function burst(ctx, G, pts, c, R, col, n, grow) {
    var k = G.k,
        i,
        a,
        hw,
        h,
        sp = [],
        far = 0,
        lo = [1e9, 1e9],
        hi = [-1e9, -1e9];
    pts.forEach(function (p) {
        far = Math.max(far, Math.hypot(p[0] - c[0], p[1] - c[1]));
        lo = [Math.min(lo[0], p[0]), Math.min(lo[1], p[1])];
        hi = [Math.max(hi[0], p[0]), Math.max(hi[1], p[1])];
    });
    far += 10 * k;
    poly(ctx, pts, col[0], false);
    ctx.beginPath();
    for (i = 0; i < 16; i++) {
        h = hash3(i, n, 6.1, 3.3);
        a = ((i + 0.6 * h[0]) / 16) * 2 * PI;
        hw = 0.035 + 0.075 * h[1];
        ctx.moveTo(c[0], c[1]);
        ctx.lineTo(c[0] + far * Math.cos(a - hw), c[1] + far * Math.sin(a - hw));
        ctx.lineTo(c[0] + far * Math.cos(a + hw), c[1] + far * Math.sin(a + hw));
        ctx.closePath();
    }
    ctx.fillStyle = col[1];
    ctx.fill();
    // the dots: three screens, each from its own distance, and none under the blast
    var ring = function (q) {
        var out = [];
        for (var j = 0; j < 28; j++) {
            var t = (-j / 28) * 2 * PI;
            out.push([c[0] + R * q * 0.94 * Math.cos(t), c[1] + R * q * 1.08 * Math.sin(t)]);
        }
        return out;
    };
    var plate = slip(col[0]);
    tint(ctx, G, plate, 0.21, 0.75, pts, [ring(1.38)], [1.7 * k, 1.1 * k]);
    tint(ctx, G, col[2], 0.13, 1, pts, [ring(0.95)]);
    tint(ctx, G, col[2], 0.21, 1, pts, [ring(1.38)]);
    tint(ctx, G, col[2], 0.3, 1, pts, [ring(1.85)]);
    // ink lines in from the panel's edges, each a thin wedge
    ctx.beginPath();
    for (i = 0; i < 44; i++) {
        h = hash3(i, n, 3.7, 9.2);
        a = ((i + 0.8 * h[0]) / 44) * 2 * PI;
        var ca = Math.cos(a),
            sa = Math.sin(a),
            edge = Math.min(
                ca > 1e-6 ? (hi[0] - c[0]) / ca : ca < -1e-6 ? (lo[0] - c[0]) / ca : 1e9,
                sa > 1e-6 ? (hi[1] - c[1]) / sa : sa < -1e-6 ? (lo[1] - c[1]) / sa : 1e9,
            ),
            tip = edge * (0.6 + 0.3 * h[1]);
        hw = 0.006 + 0.012 * hash3(i, n, 1.4, 6.6)[0];
        ctx.moveTo(c[0] + tip * ca, c[1] + tip * sa);
        ctx.lineTo(c[0] + far * Math.cos(a - hw), c[1] + far * Math.sin(a - hw));
        ctx.lineTo(c[0] + far * Math.cos(a + hw), c[1] + far * Math.sin(a + hw));
        ctx.closePath();
    }
    ctx.fillStyle = C0.ink;
    ctx.fill();
    for (i = 0; i < 28; i++) {
        h = hash3(i, 2.2, 9.9, 5.5);
        a = (i / 28) * 2 * PI;
        var r = R * grow * (i & 1 ? 0.8 + 0.1 * h[1] : 1.04 + 0.3 * h[0]);
        sp.push([c[0] + r * 0.94 * Math.cos(a), c[1] + r * 1.08 * Math.sin(a)]);
    }
    // the blast: its ink pressed heavier at the lower right, a plate that slipped up and left, its own colour a
    // hair off its line
    var moved = function (dx, dy) {
        return sp.map(function (p) {
            return [p[0] + dx * k, p[1] + dy * k];
        });
    };
    poly(ctx, moved(2.6, 3.4), C0.ink, true, 2.4 * k);
    poly(ctx, moved(-2.8, -1.5), plate, false);
    poly(ctx, moved(-0.9, -0.6), col[3], false);
    poly(ctx, sp, null, true, 2.4 * k);
}
// The camera that looks at a side of the box (n: its normal), turned and tilted away from it
function aim(n, turn, tilt) {
    return [Math.atan2(-n[0], n[2]) + turn, Math.asin(clamp(n[1], -1, 1)) + tilt];
}

// st: pose (a function of the time), th (the held time of the drawing on screen), dt (how
// long a drawing is held), t (the action's time), scene (true in the swap), fz and u (the
// moment held and the seconds into it), mo (a move's own moment held, outside the swap), key
// (names the drawing), boil, seed
function comicPaint(ctx, w, h, sw, sh, st) {
    try {
        comicFrame(ctx, w, h, sw, sh, st);
    } finally {
        setMono(null);
        setPalette(C0);
        ctx.globalAlpha = 1;
    }
}
function comicFrame(ctx, w, h, sw, sh, st) {
    var k = Math.min(w / sw, h / sh),
        t = st.t,
        scene = st.scene,
        cam = scene ? track(K.cam, t) : null;
    // a moment held: un counts its drawings
    var mo = st.mo || (scene && st.fz >= 0 ? MOMENTS[st.fz] : null),
        held = st.u || 0,
        un = Math.floor(held * 12 + 1e-6);
    // the drawing, the same a little earlier (the plates and the ghosts), and the one before
    // the drawings are kept in the face's own cache (st.cache) while the key stays
    var seen = st.cache.seen,
        fresh = !seen || seen.key !== st.key;
    if (fresh)
        seen = st.cache.seen = {
            key: st.key,
            main: st.pose(st.th),
            late: [st.pose(st.th - st.dt / 3), st.pose(st.th - (st.dt * 2) / 3)],
            plate: st.pose(st.th - st.dt / 6),
            old: st.pose(st.th - st.dt),
            smear: null,
            speed: 0,
        };
    var m = seen,
        main = m.main;
    var X0 = (w - sw * k) / 2,
        Y0 = (h - sh * k) / 2;
    [main, m.late[0], m.late[1], m.plate, m.old].forEach(function (o) {
        if (cam) o.cam = cam;
        frame(o, w, h, sw, sh);
        o.boil = st.boil;
        o.seed = st.seed;
    });
    // a page of its own: the panel's camera, set at the page's first drawing; once the page is gone he is back in
    // his place over two drawings
    var page = !!(mo && mo.bg),
        fit = st.cache.fit,
        back = 1;
    if (page) {
        var fk = (mo.word ? mo.word[0] : "") + "|" + (mo.say ? mo.say[1] : "") + "|" + mo.bg[0];
        if (!fit || fit.key !== fk) {
            fit = st.cache.fit = layout(ctx, main, mo, X0, Y0, k, !scene);
            fit.key = fk;
        }
        fit.out = 0;
    } else if (fit) {
        if (fresh) fit.out++;
        back = [1, 0.45, 0.12][fit.out] || 0;
        if (!back) fit = st.cache.fit = null;
    }
    if (fit)
        [main, m.late[0], m.late[1], m.plate, m.old].forEach(function (o) {
            shoot(o, fit, back);
        });
    // the sheet's screen of dots, from a whole pixel: its period a multiple of 4 pixels, so it is a whole number
    // of the display's own pixels at a scale of 1, 1.25, 1.5, 1.75 or 2 and every dot is the same
    var G = { k: k, org: [Math.round(X0), Math.round(Y0)], T: Math.max(8, 4 * Math.round(2.9 * k)), cache: st.cache };
    if (!m.smear) {
        // a hand that went far since the last drawing leaves a smear along its way
        var tips = [m.old, m.late[1], m.late[0], main].map(function (o) {
            o.probe = true;
            var r = draw(ctx, o);
            o.probe = false;
            return r;
        });
        m.smear = {};
        [1, -1].forEach(function (sx) {
            var p = tips.map(function (q) {
                return q[sx];
            });
            if (dist3(p[0], p[1]) + dist3(p[1], p[2]) + dist3(p[2], p[3]) > 0.2) m.smear[sx] = p.slice(1, 3);
        });
        // how far the body went since the last drawing
        var x0 = bodyXf(m.old),
            x1 = bodyXf(main),
            top = [0, LEG + H, D / 2];
        m.speed = Math.max(dist3(x0.pt(COM), x1.pt(COM)), dist3(x0.pt(top), x1.pt(top)));
    }
    // The plates. With the power out they are as far apart as ever. Elsewhere they show
    // on a big move alone, half as far, half as late and half transparent
    var dark = scene && t >= T_DIE - 0.02 && t < 8.34,
        foc = scene ? track(FOCUS, t) : 0;
    var a =
        (dark ? 0.7 + 2.6 * foc + Math.min(2.2, 9 * m.speed) : 1.3 * foc + 1.1 * sstep((m.speed - 0.05) / 0.15)) * k;
    // in a held moment the plates click into register when the close-ups come in (it also
    // keeps the paint to three figures)
    var settled = !!(mo && mo.insets && un >= mo.insets[0].at);
    var ab = a > 0.3 * k && !settled ? [a, a * 0.35] : null,
        abA = dark ? 1 : 0.55;
    // a freeze frame shows the pose alone: the ghost arms and smears of a fast hand would read as a doubled arm
    var fast = mo ? {} : m.smear;
    // a fast hand alone: its ghost arms, in register
    var pl = settled ? null : ab || (fast[1] || fast[-1] ? [0, 0] : null);
    main.comic = true;
    main.ab = ab;
    main.abA = abA;
    main.smear = fast;
    var SP = function (p) {
        return [X0 + p[0] * k, Y0 + p[1] * k];
    };
    // o drawn dx, dy away, flat in col if one is given
    var moved = function (o, dx, dy, col) {
        var x = o.ox,
            y = o.oy;
        o.ox += dx;
        o.oy += dy;
        setMono(col);
        draw(ctx, o);
        o.ox = x;
        o.oy = y;
        setMono(null);
    };
    var stack = function () {
        if (pl) {
            ctx.globalAlpha = abA;
            moved(dark ? m.late[1] : m.late[0], pl[0], pl[1], CA_C);
            moved(dark ? m.late[0] : m.plate, -pl[0], -pl[1], CA_R);
            ctx.globalAlpha = 1;
        }
        // a fast hand: the arm once more in his own colours, a third of a drawing back
        [1, -1].forEach(function (sx) {
            if (fast[sx]) {
                m.late[0].armOnly = sx;
                draw(ctx, m.late[0]);
                m.late[0].armOnly = 0;
            }
        });
        moved(main, 0, 0);
    };
    // a thing that pops in at its drawing: small, too big, then its size
    var pop = function (at) {
        return un < at ? 0 : un < at + 1 ? 0.78 : un < at + 2 ? 1.1 : 1;
    };
    // panels and boxes come and go with the drawings, on twos
    var tq = Math.floor(t * 12 + 1e-6) / 12;
    var cut = scene && tq >= T_DIE && tq < IMPACT;
    // the dance's page lives on the music once its word has popped in: at each beat the rays and the word's
    // lines boil, the blast swells and the word squashes then springs back, a drawing each (twelfths)
    var beat = null;
    if (mo && mo.beat && un >= 2) {
        var bb = mo.beat.b + (un / 12 / COMIC_PACE) * mo.beat.bps,
            nb = Math.floor(bb + 1e-6);
        beat = { n: nb, d: Math.floor(((bb - nb) / mo.beat.bps) * 12 + 1e-6) };
    }
    var g = scene ? glitchAt(t, held) : null;

    if (cut)
        [
            [CUT_A, tq < T_DIE + 0.2 ? "#ff3355" : "#3b1a6b", tq < T_DIE + 0.2 ? "#ff7a45" : "#5a2a9c"],
            [CUT_B, "#191330", "#2c2152"],
        ].forEach(function (b) {
            var pts = b[0].map(SP);
            poly(ctx, pts, b[1], false);
            tone(ctx, G, pts, b[2]);
        });
    if (page)
        // the blast bursts out over the first drawings; the rays shake now and then
        burst(
            ctx,
            G,
            PAGE.map(SP),
            view(main).p(bodyXf(main).pt(COM)),
            0.62 * main.s,
            mo.bg,
            beat ? beat.n : Math.floor(un / 3),
            un < 1 ? 0.6 : un < 2 ? 1.15 : beat && beat.d < 1 ? 1.07 : 1,
        );

    if (!g) {
        // on a page his outer line is inked heavier at the lower right, as the blast's and the balloon's are
        if (page) {
            var sd = main.shadow;
            main.shadow = 0;
            moved(main, 1.4 * k, 1.9 * k, C.ink);
            main.shadow = sd;
        }
        stack();
    } else if (g.amp >= 1 && g.h > 0.8) {
        // one frame as a flat shape between its plates, far apart
        moved(main, 7 * k, 2 * k, CA_C);
        moved(main, -7 * k, -2 * k, CA_R);
        moved(main, 0, 0, C.screen);
    } else {
        // horizontal bands: some stay, some slide one way in the other palette, some the other way as bare plates
        var rows = [[], [], []],
            y = 0,
            i = 0,
            hs = hash3(g.n, 8.8, 4.1, 6.6);
        while (y < h) {
            var hb = hash3(g.n, i++, 2.2, 9.1),
                bh = (0.03 + 0.13 * hb[0]) * h;
            rows[hb[1] < 0.5 ? 0 : hb[1] < 0.78 ? 1 : 2].push([y, bh]);
            y += bh;
        }
        var d1 = (5 + 13 * hs[0]) * k * g.amp,
            d2 = -(4 + 10 * hs[1]) * k * g.amp;
        var band = function (rw, fn) {
            if (!rw.length) return;
            ctx.save();
            ctx.beginPath();
            rw.forEach(function (r) {
                ctx.rect(0, r[0], w, r[1]);
            });
            ctx.clip();
            fn();
            ctx.restore();
        };
        band(rows[0], function () {
            moved(main, 0, 0);
        });
        band(rows[1], function () {
            if (g.h > 0.3) setPalette(ALT);
            moved(main, d1, 0);
            setPalette(C0);
        });
        band(rows[2], function () {
            moved(main, d2 + 6 * k, 2 * k, CA_C);
            moved(main, d2 - 6 * k, -2 * k, CA_R);
            moved(main, d2, 0, C.screen);
        });
    }

    if (cut || page) {
        // printed: the paper's grain over it all, the sheet's white gutters, the panels' inked borders
        ctx.save();
        ctx.translate(X0, Y0);
        ctx.scale(k, k);
        grain(ctx);
        gutters(ctx, cut ? [CUT_A, CUT_B] : [PAGE]);
        ctx.restore();
    }
    if (mo && mo.insets)
        mo.insets.forEach(function (ins) {
            // a close-up panel over the page: its own camera on the held drawing
            var sc = pop(ins.at),
                c = [0, 0];
            if (!sc) return;
            ins.poly.forEach(function (p) {
                c[0] += p[0] / ins.poly.length;
                c[1] += p[1] / ins.poly.length;
            });
            // kept inside the panel's border
            var ip = ins.poly.map(function (p) {
                return SP([clamp(c[0] + (p[0] - c[0]) * sc, 11, 309), clamp(c[1] + (p[1] - c[1]) * sc, 11, 349)]);
            });
            var path = function (q) {
                q.moveTo(ip[0][0], ip[0][1]);
                ip.forEach(function (p) {
                    q.lineTo(p[0], p[1]);
                });
                q.closePath();
            };
            // its own white gutter over the page
            stroke(ctx, path, 8 * k, PAPER);
            poly(ctx, ip, ins.bg[0], false);
            tone(ctx, G, ip, ins.bg[1]);
            ctx.save();
            ctx.beginPath();
            path(ctx);
            ctx.clip();
            var zo = Object.assign({}, main),
                cm = ins.face
                    ? aim(bodyXf(main).dir(ins.face), ins.turn || 0, ins.tilt || 0)
                    : ins.cam || [main.yaw, main.pitch],
                cp = SP(c);
            zo.yaw = cm[0];
            zo.pitch = cm[1];
            zo.s = 190 * k * ins.zoom * sc;
            zo.ab = null;
            zo.smear = null;
            if (ins.bare) zo.shadow = 0;
            var r = view({ yaw: zo.yaw, pitch: zo.pitch, ox: 0, oy: 0, s: zo.s }).p(ins.look(main));
            zo.ox = cp[0] - r[0];
            zo.oy = cp[1] - r[1];
            draw(ctx, zo);
            ctx.restore();
            poly(ctx, ip, null, true, 2.6 * k);
        });
    if (scene && t >= 0.75 && t < 1.125)
        sense(ctx, main, (t - 0.75) / 0.375, Math.floor(t * 24 + 1e-6), [1.2 * k, 0.4 * k]);
    // what is written, in sheet pixels
    ctx.save();
    ctx.translate(X0, Y0);
    ctx.scale(k, k);
    if (scene)
        CAPS.forEach(function (c) {
            if (tq < c[0] || tq >= c[1]) return;
            // it pops in over three drawings
            var n = Math.floor((t - c[0]) * 12 + 1e-6);
            caption(ctx, c[2], c[3], c[4], c[5], n < 1 ? 0.75 : n < 2 ? 1.1 : 1, c[6]);
        });
    // the power dies: the word shakes at each drawing, and he has a thought while the action waits
    if (cut)
        lettering(
            ctx,
            "BZZT",
            wordPlace("BZZT", 64, 92, 36, -0.16)[0],
            92,
            36,
            -0.16,
            "#fff27a",
            Math.floor((t + held) * 12 + 1e-6),
            tq < T_DIE + 0.08 ? 0.8 : 1,
        );
    if (scene && t >= MOMENTS[2].t && tq < 6.58)
        bubble(ctx, "OOPS…", 268, 36, [246, 70], true, st.fz === 2 && un < 1 ? 0.8 : 1, 0);
    var wp = mo && mo.word ? wordPlace(mo.word[0], mo.word[1], mo.word[2], mo.word[3], mo.word[4]) : null;
    if (mo && mo.word && beat && beat.d < 2) {
        // the word's squash on the beat, then its spring back
        var sq = beat.d < 1 ? [1.1, 0.9] : [0.96, 1.05];
        ctx.save();
        ctx.translate(wp[0], wp[1]);
        ctx.scale(sq[0], sq[1]);
        ctx.translate(-wp[0], -wp[1]);
    }
    if (mo && mo.word)
        lettering(
            ctx,
            mo.word[0],
            wp[0],
            wp[1],
            wp[2],
            mo.word[4],
            mo.word[5],
            beat ? beat.n : Math.floor(un / 3),
            un < 1 ? 0.7 : un < 2 ? WORD_POP : 1,
        );
    if (mo && mo.word && beat && beat.d < 2) ctx.restore();
    if (mo && mo.say && pop(mo.say[0])) {
        // the balloon's outline is redrawn every third drawing, as the rays are
        var bn = Math.floor(un / 3) % 4;
        if (fit && fit.L) {
            // a page of its own: the balloon up in the middle, its tail toward his mouth, stopping short of his top
            var xf = bodyXf(main),
                v = view(main),
                yb = LEG + (main.bob || 0),
                sheet = function (q) {
                    var p = v.p(xf.pt(q));
                    return [(p[0] - X0) / k, (p[1] - Y0) / k];
                },
                mouth = sheet([0, yb + H * 0.56, D / 2]),
                by = SAFE + 2 * fit.L.b,
                ty = Math.max(
                    by + 10,
                    Math.min(mouth[1] - 4, sheet([0, yb + H, D / 2])[1] - 9, sheet([0, yb + H, -D / 2])[1] - 9),
                );
            balloon(
                ctx,
                fit.L,
                160,
                SAFE + fit.L.b,
                [160 + ((mouth[0] - 160) * (ty - by)) / Math.max(1, mouth[1] - by), ty],
                pop(mo.say[0]),
                bn,
                false,
            );
        } else bubble(ctx, mo.say[1], mo.say[2], mo.say[3], mo.say[4], false, pop(mo.say[0]), bn);
    }
    ctx.restore();
}

export { comicPaint };

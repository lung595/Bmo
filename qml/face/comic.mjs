// Spider-Verse mode (comic). One frame is: panel backdrops; two colour plates (the
// figure flat in red and in cyan, a little late and out of register, on big moves only);
// the drawing with its halftone and smears; then the gutters, the close-up panels,
// spider-sense, the lettering, the bubbles and the narration boxes. At its comic moments
// the action is held as a freeze frame while the page builds up, so the comic scene is
// longer than the smooth one.

import { draw } from "./body.mjs";
import { D, H, LEG } from "./dimensions.mjs";
import { circle, clamp, dist3, ellipse, hash3, sstep } from "./geometry.mjs";
import { ALT, C, C0, CA_C, CA_R, dots, poly, setMono, setPalette, stroke } from "./ink.mjs";
import { lettering } from "./lettering.mjs";
import { track } from "./motion.mjs";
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
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(sc, sc);
    ctx.font = "italic bold 11px sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    var bw = ctx.measureText(text).width + 14,
        bh = 19,
        bx = right ? -bw : 0;
    ctx.fillStyle = C.ink;
    ctx.fillRect(bx + 2.5, 2.5, bw, bh);
    ctx.fillStyle = "#ffdf3d";
    ctx.fillRect(bx, 0, bw, bh);
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx, 0, bw, bh);
    ctx.fillStyle = C.ink;
    ctx.fillText(text, bx + 7, 13.5);
    ctx.restore();
}

// A bubble: its middle at x, y (sheet pixels) and where its tail points; think: a
// thought, a cloud with small rounds for a tail
function bubble(ctx, text, x, y, tail, think, pop) {
    ctx.save();
    ctx.font = "italic bold 14px sans-serif";
    // a line wider than the page has room for goes on several (a line BMO made up), the bubble growing down
    var rows = [],
        row = "";
    text.split(" ").forEach(function (w) {
        var next = row ? row + " " + w : w;
        if (row && ctx.measureText(next).width > 230) {
            rows.push(row);
            row = w;
        } else row = next;
    });
    rows.push(row);
    y += 8 * (rows.length - 1);
    ctx.translate(x, y);
    ctx.scale(pop, pop);
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    var wide = 0;
    rows.forEach(function (r) {
        wide = Math.max(wide, ctx.measureText(r).width);
    });
    var rx = wide / 2 + 12,
        ry = 13 + 8 * (rows.length - 1),
        tx = (tail[0] - x) / pop,
        ty = (tail[1] - y) / pop;
    var a0 = Math.atan2(ty / ry, tx / rx),
        pts = [],
        i,
        a;
    if (think) {
        var lobes = [];
        for (i = 0; i < 10; i++) {
            a = (i / 10) * 2 * PI;
            lobes.push(circle((rx - 5) * Math.cos(a), (ry - 4) * Math.sin(a), 7.5 + (i & 1)));
        }
        [0.45, 0.75].forEach(function (q, j) {
            lobes.push(
                circle(
                    rx * Math.cos(a0) + (tx - rx * Math.cos(a0)) * q,
                    ry * Math.sin(a0) + (ty - ry * Math.sin(a0)) * q,
                    4.2 - 1.6 * j,
                ),
            );
        });
        lobes.forEach(function (l) {
            poly(ctx, l, null, true, 3.4);
        });
        lobes.forEach(function (l) {
            poly(ctx, l, "#ffffff", false);
        });
        poly(ctx, ellipse([0, 0], [1, 0], rx - 4, ry - 3), "#ffffff", false);
    } else {
        for (i = 0; i <= 28; i++) {
            a = a0 + 0.3 + ((2 * PI - 0.6) * i) / 28;
            pts.push([rx * Math.cos(a), ry * Math.sin(a)]);
        }
        pts.push([tx, ty]);
        poly(ctx, pts, "#ffffff", true, 1.8);
    }
    ctx.fillStyle = C0.ink;
    rows.forEach(function (r, i) {
        ctx.fillText(r, 0, 4.3 + 16 * (i - (rows.length - 1) / 2));
    });
    ctx.restore();
}
// The page behind a held moment: rays from c, dots that grow away from it and a blast
// behind him, R wide; n names the drawing (the rays shake)
function burst(ctx, pts, c, R, k, col, n, grow) {
    var i,
        a,
        hw,
        h,
        sp = [];
    poly(ctx, pts, col[0], false);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    pts.forEach(function (p) {
        ctx.lineTo(p[0], p[1]);
    });
    ctx.closePath();
    ctx.clip();
    ctx.beginPath();
    for (i = 0; i < 16; i++) {
        h = hash3(i, n, 6.1, 3.3);
        a = ((i + 0.6 * h[0]) / 16) * 2 * PI;
        hw = 0.035 + 0.075 * h[1];
        ctx.moveTo(c[0], c[1]);
        ctx.lineTo(c[0] + 9 * R * Math.cos(a - hw), c[1] + 9 * R * Math.sin(a - hw));
        ctx.lineTo(c[0] + 9 * R * Math.cos(a + hw), c[1] + 9 * R * Math.sin(a + hw));
        ctx.closePath();
    }
    ctx.fillStyle = col[1];
    ctx.fill();
    dots(ctx, pts, c, 8 * k, 3.6 * k, col[2], function (x, y) {
        return clamp((Math.hypot(x - c[0], y - c[1]) / R - 0.9) / 1.2, 0, 1);
    });
    for (i = 0; i < 28; i++) {
        h = hash3(i, 2.2, 9.9, 5.5);
        a = (i / 28) * 2 * PI;
        var r = R * grow * (i & 1 ? 0.8 + 0.1 * h[1] : 1.04 + 0.3 * h[0]);
        sp.push([c[0] + r * 0.94 * Math.cos(a), c[1] + r * 1.08 * Math.sin(a)]);
    }
    poly(ctx, sp, col[3], true, 2.2 * k);
    ctx.restore();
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
    var seen = st.cache.seen;
    if (!seen || seen.key !== st.key)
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
    [main, m.late[0], m.late[1], m.plate, m.old].forEach(function (o) {
        if (cam) o.cam = cam;
        frame(o, w, h, sw, sh);
        o.boil = st.boil;
        o.seed = st.seed;
    });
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
    var X0 = (w - sw * k) / 2,
        Y0 = (h - sh * k) / 2;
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
    var cut = scene && tq >= T_DIE && tq < IMPACT,
        page = !!(mo && mo.bg);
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
            dots(ctx, pts, pts[0], 7 * k, 3.1 * k, b[2], function (_x, y) {
                return clamp(((y - Y0) / (sh * k)) * 1.4 - 0.2, 0, 1);
            });
        });
    if (page)
        // the blast bursts out over the first drawings; the rays shake now and then
        burst(
            ctx,
            PAGE.map(SP),
            view(main).p(bodyXf(main).pt(COM)),
            0.62 * main.s,
            k,
            mo.bg,
            beat ? beat.n : Math.floor(un / 3),
            un < 1 ? 0.6 : un < 2 ? 1.15 : beat && beat.d < 1 ? 1.07 : 1,
        );

    if (!g) stack();
    else if (g.amp >= 1 && g.h > 0.8) {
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
        // all but the panels is cleared: the gutters show what is behind the sheet
        ctx.save();
        ctx.globalCompositeOperation = "destination-out";
        ctx.beginPath();
        ctx.moveTo(-10, -10);
        ctx.lineTo(w + 10, -10);
        ctx.lineTo(w + 10, h + 10);
        ctx.lineTo(-10, h + 10);
        ctx.closePath();
        (cut ? [CUT_A, CUT_B] : [PAGE]).forEach(function (p) {
            // the other way round, so each panel is a hole in the path
            var q = p.map(SP).reverse();
            ctx.moveTo(q[0][0], q[0][1]);
            q.forEach(function (r) {
                ctx.lineTo(r[0], r[1]);
            });
            ctx.closePath();
        });
        ctx.fillStyle = "#000000";
        ctx.fill();
        ctx.restore();
        (cut ? [CUT_A, CUT_B] : [PAGE]).forEach(function (p) {
            poly(ctx, p.map(SP), null, true, 2.4 * k);
        });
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
            var ip = ins.poly.map(function (p) {
                return SP([c[0] + (p[0] - c[0]) * sc, c[1] + (p[1] - c[1]) * sc]);
            });
            var path = function (q) {
                q.moveTo(ip[0][0], ip[0][1]);
                ip.forEach(function (p) {
                    q.lineTo(p[0], p[1]);
                });
                q.closePath();
            };
            ctx.save();
            ctx.globalCompositeOperation = "destination-out";
            stroke(ctx, path, 9 * k, "#000000");
            ctx.restore();
            poly(ctx, ip, ins.bg[0], false);
            dots(ctx, ip, ip[0], 6 * k, 2.8 * k, ins.bg[1], function (_x, y) {
                return clamp((y - ip[0][1]) / (ip[2][1] - ip[0][1]), 0, 1);
            });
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
            64,
            92,
            36,
            -0.16,
            "#fff27a",
            Math.floor((t + held) * 12 + 1e-6),
            tq < T_DIE + 0.08 ? 0.8 : 1,
        );
    if (scene && t >= MOMENTS[2].t && tq < 6.58)
        bubble(ctx, "OOPS…", 268, 25, [246, 58], true, st.fz === 2 && un < 1 ? 0.8 : 1);
    if (mo && mo.word && beat && beat.d < 2) {
        // the word's squash on the beat, then its spring back
        var sq = beat.d < 1 ? [1.1, 0.9] : [0.96, 1.05];
        ctx.save();
        ctx.translate(mo.word[1], mo.word[2]);
        ctx.scale(sq[0], sq[1]);
        ctx.translate(-mo.word[1], -mo.word[2]);
    }
    if (mo && mo.word)
        lettering(
            ctx,
            mo.word[0],
            mo.word[1],
            mo.word[2],
            mo.word[3],
            mo.word[4],
            mo.word[5],
            beat ? beat.n : Math.floor(un / 3),
            un < 1 ? 0.7 : un < 2 ? 1.14 : 1,
        );
    if (mo && mo.word && beat && beat.d < 2) ctx.restore();
    if (mo && mo.say && pop(mo.say[0])) bubble(ctx, mo.say[1], mo.say[2], mo.say[3], mo.say[4], false, pop(mo.say[0]));
    ctx.restore();
}

export { comicPaint };

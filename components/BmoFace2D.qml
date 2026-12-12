import QtQuick

// The open Island's face, drawn like the show in 2D: flat fills, black ink.
// The box is projected, so it turns in volume, never like a card.
Item {
    id: face

    // The Island's controller, told the size of the sheet; null in a preview
    property var controller: null
    // Changes of the line boil per second: slow, like drawings held on twos, while the motion runs at the screen's rate
    property real boilRate: 12
    // Line wobble in pixels at each boil
    property real boil: 0.5
    // Drawings per second: 0 moves Bmo at the screen's rate (smooth); 12 holds each drawing
    // for 1/12 s like Spider-Verse, while the camera keeps the screen's rate. The daemon sets it
    // from the "motion" setting
    property real poseRate: 0
    // The Spider-Verse look, set by the daemon together with poseRate 12: halftone, colour
    // plates out of register, smears, the glitch, spider-sense, panels, the leap on ones.
    // false draws exactly the plain face
    property bool comic: false
    // Seconds of the idle loop
    property real t: 0
    // The boil's drawing number (video frames set it themselves)
    property int pose: 0
    // Seconds painted since the start, the boil's clock
    property real clock: 0
    // The scene playing ("swap") and its clock in seconds
    property string scene: ""
    property real sceneT: 0
    // The idle pose the scene started from, so it leaves the idle with no pop
    property var startPose: null
    // false freezes the clocks (previews and video frames set t or sceneT themselves)
    property bool playing: true
    // Milliseconds the last paint took
    property real paintMs: 0
    // Seconds the scene lasts, when sceneFinished fires: the smooth swap (bmo.swapLength), or
    // the comic one, longer by the moments it holds as freeze frames
    readonly property real sceneLength: comic ? bmo.comicLength : bmo.swapLength

    readonly property int sheetWidth: 320
    readonly property int sheetHeight: 360
    implicitWidth: sheetWidth
    implicitHeight: sheetHeight

    signal sceneFinished()
    // after each paint, for video frames
    signal painted()
    // knocked over: how he takes it (vexed, dazed, laugh) and the seconds until he is up again
    signal fell(string reaction, real upAt)

    // The drawing, kept in this file rather than an imported .js: QML caches an import
    // by URL, and the daemon reloads this file with a fresh query at each opening
    readonly property var bmo: (function () {
        // Bmo drawn like the show, in 2D: flat fills, black ink, round caps.
        // draw(ctx, o) takes a pose: ox, oy, s (canvas origin and pixels per unit), yaw, pitch
        // (camera); pos, turn, lean, roll, pv, shift, sq, sz, bob (body); armL/armR, footL/footR;
        // screen; hatch; slots; props; fx; shadow; boil and seed. The box is a real rounded box
        // seen in orthographic projection, so it turns in volume, never like a card.

        // ARM_Y: the arm sockets, at the middle of the O, this high above the box's bottom
        var W = 0.667, H = 1.0, D = 0.5, LEG = 0.22, ARM_Y = 0.17, RND = 0.035, KEY_RAISE = 0.018;
        var C = { ink: "#1c1c1c", top: "#7fdcc2", front: "#64c4a7", side: "#4fa58c", back: "#58aa8f",
                  screen: "#d3f6d8", screenOff: "#1b3631", limb: "#5aa0ad", dpad: "#f6d824", tri: "#33d3e3",
                  green: "#2fe244", red: "#eb2160", blue: "#2a33b8", slot: "#103d2e", letter: "#14231d",
                  mouth: "#1f7a52", vent: "#0f3a2c", hole: "#113328", batt: "#262a4d", copper: "#d38c4c",
                  silver: "#c5cbce", noise: "#eef7f0", dust: "#cfd6d2" };
        // The hey face, pixel art on the screen: 48 by 40 cells in the screen's greens, three drawings
        // (0 neutral; 1 shy, mouth shut; 2 saying hey). 1 and 2 are the reaction still's face cell for
        // cell, at one scale so the nose keeps its height; they share all but the mouth's rows. "." is
        // the screen itself
        var HEY_W = 48, HEY_INK = { k: "#1c1c1c", l: "#14231d", w: "#ffffff", a: "#eef7f0", g: "#a9e3b4", m: "#5fb784",
                                    d: "#1f7a52", v: "#0f3a2c" };
        var HEY = (function () {
            var EYE = [".kk.", "kwkk", "kkkk", "kkkk", ".kk."];
            var BROW = ["lllllllll", ".lllllll."];
            var SMILE = ["k........k", "kk......kk", ".kkkkkkkk."];
            var g = [], x, y;
            for (y = 0; y < 40; y++) g.push(new Array(HEY_W + 1).join(".").split(""));
            var put = function (spr, x0, y0) { spr.forEach(function (row, j) { row.split("").forEach(function (c, i) { if (c !== ".") g[y0 + j][x0 + i] = c; }); }); };
            put(EYE, 16, 16);
            put(EYE, 29, 16);
            put(BROW, 13, 11);
            put(BROW, 27, 11);
            put(SMILE, 19, 24);
            // a one-cell drop shadow, like an LCD
            for (y = 38; y >= 0; y--) for (x = HEY_W - 2; x >= 0; x--)
                if ((g[y][x] === "k" || g[y][x] === "l") && g[y + 1][x + 1] === ".") g[y + 1][x + 1] = "g";
            // worried brows, heavy lids over irises that meet the viewer, the big nose lit from his right
            var FACE = [
                "...................d.....d......................",
                ".................kkd.....d......................",
                ".............kkkkkk.......k.....................",
                ".........kkkkkkkkkk.......kkk...................",
                "........kkkkk.............kkkk..................",
                ".......kk..................kkkkkk...............",
                "......k.......................kkkkkkk...........",
                ".................................kkkkkkk........",
                ".....................................kkkk.......",
                "........................................kk......",
                ".......................m.................k......",
                ".........ggggg.........m........................",
                ".......................m........................",
                ".......................d........gggggg..........",
                ".......kkkkkkk.........d......gg......gg........",
                "......kkkkkkkkkkk.m....d........................",
                "......kaaamwvvmak.m....d.....kkkkkk.............",
                "........aammvvma.m.....d....kkkkkkkkk...........",
                ".........ggggggg.ma....d....kmwvvmaaakkk........",
                "................m.a....d.....amvvmaaaaakk.......",
                "................ma.....d......ggggggggg.........",
                "...............maa......d.......................",
                "..............dwwww......d......................",
                ".............d.www....ggggdd....................",
                "............d........gggggggd...................",
                "............d.......ggggggggd...................",
                "............dvvggggggggggggd....................",
                ".............dvmmmmmmmvvvvm.....................",
                "...............ggggggggggg......................",
                "................................................",
                "................................................",
                "................................................"
            ];
            var SHY = [
                "................................................",
                "...........k..mmmmmmmmmmmmmmmm..k...............",
                "............kkkkkkkkkkkkkkkkkkkk................",
                "...............gggggggggggggg...................",
                ".................mmmmmmmmmmm....................",
                "................................................",
                "................................................",
                "................................................"
            ];
            // lips apart to one side, the upper teeth only
            var SAY = [
                "...............mmmmmmmmmmmmmmm..................",
                "...........kmmmmmmmmkkkkkkkkkkkk................",
                "............kkkkkkkkwwwwwwwwwwwwk...............",
                "..............kwwwwwwwwwwwwwwwwk................",
                "...............kkkkkkkkkkkkkkkk.................",
                "...............ggggggggggggggg..................",
                ".................mmmmmmmmmmmm...................",
                "................................................"
            ];
            return [g.map(function (r) { return r.join(""); }), FACE.concat(SHY), FACE.concat(SAY)];
        })();
        // The compartment's two places for a battery, in the body's frame (x, height from the ground, depth)
        var SLOTS = [[0, LEG + 0.54, -D / 2 + 0.04], [0, LEG + 0.38, -D / 2 + 0.04]];
        // Where the last full drawing put him on the canvas, for the mouse: the box's outline and
        // the buttons (empty while his front faces away)
        var TOUCH = { body: [], buttons: [] };

        function hash3(x, y, z, s) {
            var a = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.3) * 43758.5453;
            var b = Math.sin(x * 269.5 + y * 183.3 + z * 246.1 + s * 7.9) * 43758.5453;
            return [a - Math.floor(a), b - Math.floor(b)];
        }
        function shade(hex, k) {
            var n = parseInt(hex.slice(1), 16);
            var c = function (x) { x = Math.round(Math.min(255, x * k)); return (x < 16 ? "0" : "") + x.toString(16); };
            return "#" + c((n >> 16) & 255) + c((n >> 8) & 255) + c(n & 255);
        }

        // 2D (screen) and 3D helpers
        function sub(a, b) { return [a[0] - b[0], a[1] - b[1]]; }
        function add(a, b) { return [a[0] + b[0], a[1] + b[1]]; }
        function mul(a, k) { return [a[0] * k, a[1] * k]; }
        function norm(a) { var l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; }
        function rot(a, t) { var c = Math.cos(t), s = Math.sin(t); return [a[0] * c - a[1] * s, a[0] * s + a[1] * c]; }
        function a3(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
        function s3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
        function m3(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
        function n3(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }

        function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
        function sstep(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
        function lerp(a, b, k) { return a + (b - a) * k; }
        function mix3(a, b, k) { return a.map(function (x, i) { return x + (b[i] - x) * k; }); }
        function dist3(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }

        // The camera: world (x right, y up, z toward the viewer) to canvas pixels
        function view(o) {
            var cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), cp = Math.cos(o.pitch), sp = Math.sin(o.pitch);
            var rv = function (v) {
                var x1 = v[0] * cy + v[2] * sy, z1 = -v[0] * sy + v[2] * cy;
                return [x1, v[1] * cp - z1 * sp, v[1] * sp + z1 * cp];
            };
            return {
                p: function (v) {
                    var r = rv(v);
                    // boil: each point wobbles a little at each pose, the same for every shape that shares it
                    var k = (o.boil || 0) * 2, h = hash3(v[0], v[1], v[2], o.seed || 0);
                    return [o.ox + o.s * r[0] + k * (h[0] - 0.5), o.oy - o.s * r[1] + k * (h[1] - 0.5)];
                },
                depth: function (v) { return rv(v)[2]; },
                facing: function (n) { return rv(n)[2] > 0.001; },
                // the unit vector that points at the viewer
                toward: [-sy * cp, sp, cy * cp]
            };
        }

        // The body: squash and stretch (sq along the height, sz along the depth, against the
        // back), roll and then flip (forward > 0) about lines through the height fc above the
        // ground under him (0 by default), lean about a line along x through pv (height,
        // depth), a shift (height, depth), turn about y, then pos. inv and invDir go back from
        // the world to the box's own frame.
        function bodyXf(o) {
            var sq = o.sq || 1, sz = o.sz || 1, k = 1 / Math.sqrt(sq), kz = 1 / Math.sqrt(sz);
            var kx = k * kz, ky = sq * kz, zb = -D / 2 * k;
            var lean = o.lean || 0, turn = o.turn || 0, roll = o.roll || 0, P = o.pos || [0, 0, 0], fc = o.fc || 0;
            var cf = Math.cos(o.flip || 0), sf = Math.sin(o.flip || 0);
            var pv = o.pv || [0, o.pivot === undefined ? -D / 2 : o.pivot], sh = o.shift || [0, 0];
            var cl = Math.cos(lean), sl = Math.sin(lean), ct = Math.cos(turn), st = Math.sin(turn), cr = Math.cos(roll), sr = Math.sin(roll);
            var r = function (v, py, pz, dy, dz, c) {
                var x = v[0] * cr - (v[1] - c) * sr, y0 = v[0] * sr + (v[1] - c) * cr;
                var y = y0 * cf - v[2] * sf + c, z = y0 * sf + v[2] * cf;
                var y1 = (y - py) * cl - (z - pz) * sl + py + dy, z1 = (y - py) * sl + (z - pz) * cl + pz + dz;
                return [x * ct + z1 * st, y1, -x * st + z1 * ct];
            };
            var ri = function (w, py, pz, dy, dz, c) {
                var x = w[0] * ct - w[2] * st, z1 = w[0] * st + w[2] * ct - dz - pz, y1 = w[1] - dy - py;
                var y = y1 * cl + z1 * sl + py - c, z = -y1 * sl + z1 * cl + pz;
                var y0 = y * cf + z * sf;
                return [x * cr + y0 * sr, -x * sr + y0 * cr + c, -y * sf + z * cf];
            };
            return {
                pt: function (q) { var w = r([q[0] * kx, q[1] * ky, zb + (q[2] * k - zb) * sz], pv[0], pv[1], sh[0], sh[1], fc); return [P[0] + w[0], P[1] + w[1], P[2] + w[2]]; },
                dir: function (n) { return r(n, 0, 0, 0, 0, 0); },
                inv: function (w) { var q = ri([w[0] - P[0], w[1] - P[1], w[2] - P[2]], pv[0], pv[1], sh[0], sh[1], fc); return [q[0] / kx, q[1] / ky, (zb + (q[2] - zb) / sz) / k]; },
                invDir: function (d) { var q = ri(d, 0, 0, 0, 0, 0); return [q[0] / kx, q[1] / ky, q[2] / (k * sz)]; }
            };
        }

        // comic: a colour while a plate is drawn, and then every fill and line is flat in it
        var MONO = null, CA_R = "#ff3355", CA_C = "#1fdcee";
        function poly(ctx, pts, fill, ink, lw) {
            ctx.beginPath();
            ctx.moveTo(pts[0][0], pts[0][1]);
            for (var i = 1; i < pts.length; i++)
                ctx.lineTo(pts[i][0], pts[i][1]);
            ctx.closePath();
            if (fill) { ctx.fillStyle = MONO || fill; ctx.fill(); }
            if (ink) { ctx.strokeStyle = MONO || C.ink; ctx.lineWidth = lw; ctx.lineJoin = "round"; ctx.stroke(); }
        }
        function stroke(ctx, path, width, color, cap) {
            ctx.lineCap = cap || "round"; ctx.lineJoin = "round"; ctx.lineWidth = width; ctx.strokeStyle = MONO || color;
            ctx.beginPath();
            path(ctx);
            ctx.stroke();
        }
        function line(ctx, a, b, width, color, cap) {
            stroke(ctx, function (g) { g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }, width, color, cap);
        }
        // Points of a rounded rectangle centred at (cx, cy) in a face's 2D frame
        function rrect(cx, cy, w, h, r) {
            var pts = [], k, a, corners = [[cx + w / 2 - r, cy + h / 2 - r, 0], [cx - w / 2 + r, cy + h / 2 - r, 1], [cx - w / 2 + r, cy - h / 2 + r, 2], [cx + w / 2 - r, cy - h / 2 + r, 3]];
            for (var c = 0; c < 4; c++)
                for (k = 0; k <= 5; k++) {
                    a = (corners[c][2] + k / 5) * Math.PI / 2;
                    pts.push([corners[c][0] + r * Math.cos(a), corners[c][1] + r * Math.sin(a)]);
                }
            return pts;
        }
        function circle(cx, cy, rx, ry) {
            var pts = [];
            for (var k = 0; k < 24; k++)
                pts.push([cx + rx * Math.cos(k / 24 * 2 * Math.PI), cy + (ry || rx) * Math.sin(k / 24 * 2 * Math.PI)]);
            return pts;
        }
        // An ellipse on screen: centre c, radius ra along the unit vector e, rb across it
        function ellipse(c, e, ra, rb) {
            var n = [-e[1], e[0]], pts = [];
            for (var k = 0; k < 20; k++) {
                var t = k / 20 * 2 * Math.PI;
                pts.push(add(c, add(mul(e, ra * Math.cos(t)), mul(n, rb * Math.sin(t)))));
            }
            return pts;
        }
        function hull(pts) {
            var p = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
            var cr = function (o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); };
            var lo = [], up = [], i;
            for (i = 0; i < p.length; i++) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p[i]) <= 0) lo.pop(); lo.push(p[i]); }
            for (i = p.length - 1; i >= 0; i--) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p[i]) <= 0) up.pop(); up.push(p[i]); }
            up.pop(); lo.pop();
            return lo.concat(up);
        }

        // The hand, as the user drew it: the arm keeps its width to the end and its tip
        // splits into three round lobes, the middle one a little higher, with short lines
        // down from the notches. Its base sits on the arm's flat end at w, along dir.
        function hand(ctx, phase, w, dir, aw, ink) {
            var n = [-dir[1], dir[0]], hw = aw / 2, r = aw / 6, us = aw * 0.3, i, k;
            var at = function (u, v) { return add(add(w, mul(dir, u)), mul(n, v)); };
            // the base starts a little inside the arm, so no seam shows where they meet
            var pts = [at(-aw * 0.15, -hw), at(us, -hw)];
            for (i = -1; i <= 1; i++) {
                var cu = us + (i === 0 ? aw * 0.08 : 0), cv = i * aw / 3;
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
                line(ctx, at(us + aw * 0.02, s * aw / 6), at(us - aw * 0.25, s * aw / 6), ink * 0.8, C.ink);
            });
        }

        // An AA battery, like the episode's: dark body, copper cap at the + end, silver nub
        function battery(ctx, v, s, ink, p, ax) {
            var len = 0.26, d = 0.075, dp = d * s;
            var A = s3(p, m3(ax, len / 2)), Bp = a3(p, m3(ax, len / 2));
            var a = v.p(A), b = v.p(Bp), ab = sub(b, a), e = norm(ab);
            var toward = (v.depth(Bp) - v.depth(A)) / len;   // > 0: the + end is nearer
            var ra = Math.max(0.12, Math.abs(toward)) * dp / 2, rb = dp / 2;
            var cut = add(a, mul(ab, 0.7)), nubTip = add(b, mul(e, dp * 0.22 * (1 - Math.abs(toward))));
            var nub = function () {
                line(ctx, b, nubTip, dp * 0.34 + 2 * ink, C.ink, "butt");
                line(ctx, b, nubTip, dp * 0.34, C.silver, "butt");
            };
            var cap = function (c, col) { poly(ctx, ellipse(c, e, ra, rb), col, true, ink); };
            if (toward > 0) cap(a, C.silver); else { nub(); cap(b, C.copper); }
            line(ctx, a, b, dp + 2 * ink, C.ink, "butt");
            line(ctx, a, cut, dp, C.batt, "butt");
            line(ctx, cut, b, dp, C.copper, "butt");
            if (Math.hypot(ab[0], ab[1]) > dp * 1.6) {
                // the + on the copper
                var m = add(cut, mul(sub(b, cut), 0.5)), n = [-e[1], e[0]], k = dp * 0.2;
                line(ctx, sub(m, mul(e, k)), add(m, mul(e, k)), ink, C.ink);
                line(ctx, sub(m, mul(n, k)), add(m, mul(n, k)), ink, C.ink);
            }
            if (toward > 0) { cap(b, C.copper); nub(); } else cap(a, C.silver);
        }

        // A puff of dust (or of col): three round lobes under one outline, a (opacity) fades it
        function fxDraw(ctx, v, s, ink, f) {
            var c = v.p(f.p), R = s * f.size;
            var lobes = [[0, 0, 1], [-0.85, 0.3, 0.7], [0.8, 0.35, 0.62]];
            // each pass one path, so a fading puff is one even tint; it loses its outline as it fades
            var blob = function (grow, col) {
                ctx.beginPath();
                lobes.forEach(function (l) { circle(c[0] + l[0] * R, c[1] + l[1] * R, l[2] * R + grow).forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath(); });
                ctx.fillStyle = MONO || col;
                ctx.fill();
            };
            ctx.globalAlpha = f.a === undefined ? 1 : f.a;
            if (f.gas) {
                // a gas cloud in volume: more lumps, a darker belly, a light top, and smell lines
                lobes = [[0, 0, 1], [-0.85, 0.3, 0.7], [0.8, 0.35, 0.62], [-0.4, -0.55, 0.62], [0.45, -0.5, 0.55]];
                if (ctx.globalAlpha === 1) blob(ink * 0.8, C.ink);
                blob(0, Qt.darker(f.col, 1.35));
                var dark = lobes;
                lobes = dark.map(function (l) { return [l[0] - 0.06, l[1] - 0.14, l[2] * 0.86]; });
                blob(0, f.col);
                lobes = dark.slice(0, 1).concat(dark.slice(3)).map(function (l) { return [l[0] - 0.28 * l[2], l[1] - 0.4 * l[2], l[2] * 0.3]; });
                blob(0, Qt.lighter(f.col, 1.25));
                // three wavy lines rising off the top, drawn in the cloud's dark tint
                ctx.strokeStyle = MONO || Qt.darker(f.col, 1.6);
                ctx.lineWidth = Math.max(1, ink * 0.7);
                ctx.lineCap = "round";
                [-0.6, 0, 0.6].forEach(function (dx, i) {
                    var x0 = c[0] + dx * R, y0 = c[1] - R * 1.25 - (i === 1 ? R * 0.25 : 0);
                    ctx.beginPath();
                    for (var k = 0; k <= 8; k++) {
                        var px = x0 + Math.sin(k / 8 * Math.PI * 2 + i) * R * 0.12, py = y0 - k / 8 * R * 0.8;
                        if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
                    }
                    ctx.stroke();
                });
            } else {
                if (ctx.globalAlpha === 1) blob(ink * 0.8, C.ink);
                blob(0, f.col || C.dust);
            }
            ctx.globalAlpha = 1;
        }

        // comic: Ben-Day dots inside the outline pts, on a 45 degree grid that starts at org;
        // size(x, y) gives each dot's share of rmax
        function dots(ctx, pts, org, pitch, rmax, color, size) {
            var lo = [1e9, 1e9], hi = [-1e9, -1e9], hh = pitch * 0.7071, a, b, x, y, r;
            pts.forEach(function (p) { lo[0] = Math.min(lo[0], p[0]); lo[1] = Math.min(lo[1], p[1]); hi[0] = Math.max(hi[0], p[0]); hi[1] = Math.max(hi[1], p[1]); });
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(pts[0][0], pts[0][1]);
            pts.forEach(function (p) { ctx.lineTo(p[0], p[1]); });
            ctx.closePath();
            ctx.clip();
            ctx.beginPath();
            var a0 = Math.floor((lo[0] - org[0]) / hh), a1 = Math.ceil((hi[0] - org[0]) / hh), b0 = Math.floor((lo[1] - org[1]) / hh), b1 = Math.ceil((hi[1] - org[1]) / hh);
            for (a = a0; a <= a1; a++)
                for (b = b0; b <= b1; b++) {
                    if ((a + b) & 1) continue;
                    x = org[0] + a * hh; y = org[1] + b * hh; r = rmax * size(x, y);
                    if (r >= 0.35) ctx.ellipse(x - r, y - r, 2 * r, 2 * r);
                }
            ctx.fillStyle = MONO || color;
            ctx.fill();
            ctx.restore();
        }
        // comic: a row of dots along a limb's shadow side (the light comes from the upper left)
        function limbTone(ctx, pts, aw) {
            var step = aw * 0.62, r = Math.max(0.6, aw * 0.15), at = step / 2, i;
            ctx.beginPath();
            for (i = 1; i < pts.length; i++) {
                var d = sub(pts[i], pts[i - 1]), len = Math.hypot(d[0], d[1]);
                if (len < 1e-6) continue;
                var e = [d[0] / len, d[1] / len], sg = (-e[1] * 0.45 + e[0] * 0.9 > 0 ? 1 : -1) * aw * 0.2;
                for (; at < len; at += step)
                    ctx.ellipse(pts[i - 1][0] + e[0] * at - e[1] * sg - r, pts[i - 1][1] + e[1] * at + e[0] * sg - r, 2 * r, 2 * r);
                at -= len;
            }
            ctx.fillStyle = shade(C.limb, 0.7);
            ctx.fill();
        }
        // comic: a smear, the hand stretched back along the way it came (tr: old to new), thin at the old end
        function ribbon(ctx, tr, aw, ink) {
            var pts = [], n = tr.length, i, j;
            for (i = 0; i < n - 1; i++) {
                var p0 = tr[Math.max(i - 1, 0)], p1 = tr[i], p2 = tr[i + 1], p3 = tr[Math.min(i + 2, n - 1)];
                for (j = 0; j < 4; j++) {
                    var u = j / 4, u2 = u * u, u3 = u2 * u;
                    pts.push([0, 1].map(function (c) { return 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * u + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * u2 + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * u3); }));
                }
            }
            pts.push(tr[n - 1]);
            var m = pts.length - 1, left = [], right = [];
            for (i = 0; i <= m; i++) {
                var d = norm(sub(pts[Math.min(i + 1, m)], pts[Math.max(i - 1, 0)])), hw = aw / 2 * (0.5 + 0.5 * Math.pow(i / m, 0.7));
                left.unshift([pts[i][0] - d[1] * hw, pts[i][1] + d[0] * hw]);
                // a round tail
                if (!i) for (j = 1; j < 6; j++) {
                    var ca = Math.cos(Math.PI * j / 6), sa = Math.sin(Math.PI * j / 6);
                    right.push([pts[0][0] + hw * (-d[1] * ca - d[0] * sa), pts[0][1] + hw * (d[0] * ca - d[1] * sa)]);
                }
                right.push([pts[i][0] + d[1] * hw, pts[i][1] - d[0] * hw]);
            }
            // open at the hand's end, which the hand covers
            var out = left.concat(right);
            stroke(ctx, function (g) { g.moveTo(out[0][0], out[0][1]); out.forEach(function (p) { g.lineTo(p[0], p[1]); }); }, 2 * ink, C.ink);
            poly(ctx, out, C.limb, false);
        }

        function draw(ctx, o) {
            var v = view(o), xf = bodyXf(o), s = o.s, ink = Math.max(1.6, s * 0.006), aw = s * 0.036;
            var B = LEG + (o.bob || 0), x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, yc = B + H / 2;
            var L = function (q) { return v.p(xf.pt(q)); };
            var up = function (n) { return v.facing(xf.dir(n)); };
            var bodyDepth = v.depth(xf.pt([0, yc, 0]));
            var sc = o.screen || {}, hatch = o.hatch || 0, slots = o.slots || [], arms = {};
            // comic: flat while a colour plate is drawn (the outline and the limbs alone), else the halftone
            var flat = !!MONO, comic = !!o.comic && !flat;
            // the way to the viewer and away from him, in the box's own frame
            var dq = xf.invDir(v.toward), nq = m3(dq, -1);
            // true when the box lies on the ray from q along d
            function hitsBox(q, d) {
                var lo = [x0, B, z0], hi = [x1, B + H, z1], t0 = 1e-4, t1 = 1e9;
                for (var i = 0; i < 3; i++) {
                    if (Math.abs(d[i]) < 1e-9) {
                        if (q[i] < lo[i] || q[i] > hi[i]) return false;
                        continue;
                    }
                    var a = (lo[i] - q[i]) / d[i], b = (hi[i] - q[i]) / d[i];
                    if (a > b) { var c = a; a = b; b = c; }
                    if (a > t0) t0 = a;
                    if (b < t1) t1 = b;
                    if (t0 > t1) return false;
                }
                return true;
            }
            // 1: the box hides it, 2: it lies over the box, 0: beside the box
            function layer(q) {
                // a hand in the open compartment shows through the opening
                if (hatch > 0.5 && Math.abs(q[0]) < 0.16 && q[1] > B + 0.3 && q[1] < B + 0.62 && q[2] > z0 - 0.05 && q[2] < z0 + 0.1) return up([0, 0, -1]) ? 2 : 1;
                return hitsBox(q, dq) ? 1 : hitsBox(q, nq) ? 2 : 0;
            }

            function bez(Q, h, u) {
                var w = 1 - u, a = w * w * w, b = 3 * w * w * u, c = 3 * w * u * u, d = u * u * u;
                return Q[h].map(function (x, i) { return a * x + b * Q[h + 1][i] + c * Q[h + 2][i] + d * Q[h + 3][i]; });
            }
            // a cubic cut in two at its middle: 8 control points
            function split(Q) {
                var m = function (a, b) { return a.map(function (x, i) { return (x + b[i]) / 2; }); };
                var ab = m(Q[0], Q[1]), bc = m(Q[1], Q[2]), cd = m(Q[2], Q[3]), abc = m(ab, bc), bcd = m(bc, cd), mid = m(abc, bcd);
                return [Q[0], ab, abc, mid, mid, bcd, cd, Q[3]];
            }
            // An arm: a hose from the middle of its O to the wrist. The pose gives the wrist in
            // one of three forms: a, bend, tilt (swing in the side plane, for the idle); wr and hd
            // (wrist and hand direction in the body's frame); w and hd (the same in the world).
            // When the wrist is in front of the box or behind it, the hose is pulled round the
            // box's upright edge like a string, so it never crosses the box; then each stretch
            // is sorted: hidden by the box, over it, or beside it.
            function armGeo(sx) {
                var q = (sx > 0 ? o.armR : o.armL) || {}, S = [sx * W / 2, B + ARM_Y, 0], T, c2;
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
                    var a = q.a === undefined ? 0.45 : q.a, b2 = a + (q.bend || 0);
                    // a raised arm stretches like a rubber hose and swings out to the side, clear of the box
                    var reach = 0.27 + 0.14 * Math.max(0, Math.sin(a / 2) - Math.sin(0.225)), lift = Math.max(0, -Math.cos(a));
                    T = [S[0] + sx * Math.sin(a) * reach, S[1] - Math.cos(a) * reach, 0.1 - 0.16 * lift];
                    c2 = [T[0] - sx * Math.sin(b2) * 0.15, T[1] + Math.cos(b2) * 0.15, T[2]];
                }
                var direct = [S, c1, c2, T], d2 = direct.map(L);
                // tilt turns the forearm's last stretch, so the hand follows the curve with no joint
                if (q.tilt) d2[2] = add(d2[3], rot(sub(d2[2], d2[3]), q.tilt * sx));
                var Q3 = split(direct), Q2 = split(d2);
                var m = 0.04, zf = T[2] > z1 ? z1 : (T[2] < z0 + 0.09 ? z0 : 0);
                if (zf) {
                    // where the straight line from the socket to the wrist crosses the face's plane
                    var zp = zf > 0 ? zf + m : zf - m, lam = Math.min(1, zf / T[2]), pen = lam * (W / 2 + m - sx * T[0]), ye = S[1] + lam * (T[1] - S[1]);
                    var wgt = sstep(pen / 0.08) * sstep(Math.min(ye - B + m, B + H + m - ye) / 0.08);
                    if (wgt > 0) {
                        var E = [sx * (W / 2 + m), clamp(ye, B + 0.04, B + H - 0.04), zp];
                        var tE = n3(a3(n3(s3(E, S)), n3(s3(T, E)))), l1 = dist3(S, E), l2 = dist3(E, T);
                        var A = [S, [S[0] + sx * 0.07, S[1] + (E[1] - S[1]) * 0.3, zp * 0.45], s3(E, m3(tE, l1 * 0.33)), E,
                                 E, a3(E, m3(tE, l2 * 0.33)), c2, T];
                        Q3 = Q3.map(function (p, i) { return mix3(p, A[i], wgt); });
                        Q2 = Q2.map(function (p, i) { return mix3(p, L(A[i]), wgt); });
                    }
                }
                var N = 12, pts = [], lab = [], j, u, h;
                for (j = 0; j <= 2 * N; j++) {
                    h = j <= N ? 0 : 4;
                    u = j <= N ? j / N : (j - N) / N;
                    pts.push(bez(Q2, h, u));
                    var q3 = bez(Q3, h, u);
                    lab.push(layer(j ? q3 : [q3[0] + sx * 0.012, q3[1], q3[2]]));
                }
                // a stretch beside the box goes with the nearest stretch that is not
                var near = function (from, step) {
                    var out = [], last = 0, d = 99;
                    for (var i = from; i >= 0 && i <= 2 * N; i += step) {
                        if (lab[i]) { last = lab[i]; d = 0; } else d++;
                        out[i] = [last, d];
                    }
                    return out;
                };
                var nl = near(0, 1), nr = near(2 * N, -1), fallback = v.depth(xf.pt(T)) >= bodyDepth ? 2 : 1;
                lab = lab.map(function (l, i) { return l || (nl[i][0] && nl[i][1] <= nr[i][1] ? nl[i][0] : nr[i][0]) || nl[i][0] || fallback; });
                var runs = [], i0 = 0;
                for (j = 1; j <= 2 * N + 1; j++)
                    if (j > 2 * N || lab[j] !== lab[i0]) {
                        runs.push({ lab: lab[i0], i0: i0, i1: Math.min(j, 2 * N), root: i0 === 0, end: j > 2 * N });
                        i0 = j;
                    }
                return { pts: pts, runs: runs, tip: Q2[7], dir: norm(sub(Q2[7], Q2[6])), tipW: xf.pt(T) };
            }
            function drawProp(pr) {
                // comic: its colour plates, further apart the further it is out of focus
                if (comic && (o.ab || pr.far)) [[CA_C, 1], [CA_R, -1]].forEach(function (c) {
                    var far = (pr.far || 0) * s * 0.5, ax = o.ab ? o.ab[0] : 0;
                    MONO = c[0];
                    ctx.save();
                    ctx.globalAlpha = o.abA || 1;
                    ctx.translate(c[1] * (ax + far), c[1] * (ax + far) * 0.35);
                    battery(ctx, v, s, ink, pr.p, pr.ax);
                    ctx.restore();
                    MONO = null;
                });
                battery(ctx, v, s, ink, pr.p, pr.ax);
            }
            // The stretches of an arm that belong to a pass (1 before the box, 2 after it)
            function drawArm(sx, pass) {
                var g = arms[sx], root = g.pts[0];
                g.runs.forEach(function (r) {
                    if (r.lab !== pass) return;
                    var f = function (c) {
                        c.moveTo(g.pts[r.i0][0], g.pts[r.i0][1]);
                        for (var k = r.i0 + 1; k <= r.i1; k++) c.lineTo(g.pts[k][0], g.pts[k][1]);
                    };
                    // what the hand holds goes under the hand
                    if (r.end && !flat && !o.armOnly) (o.props || []).forEach(function (pr) { if (pr.hand === sx && pr.p) drawProp(pr); });
                    if (r.end && comic && o.smear && o.smear[sx]) ribbon(ctx, o.smear[sx].map(v.p).concat([g.tip]), aw, ink);
                    // both outlines before both fills, so the hand and the arm read as one shape;
                    // a flat end on the arm, a round root in the O
                    if (r.root) poly(ctx, circle(root[0], root[1], aw / 2 + ink), C.ink, false);
                    stroke(ctx, f, aw + 2 * ink, C.ink, "butt");
                    if (r.end) hand(ctx, "ink", g.tip, g.dir, aw, ink);
                    if (r.root) poly(ctx, circle(root[0], root[1], aw / 2), C.limb, false);
                    stroke(ctx, f, aw, C.limb, "butt");
                    if (r.end) hand(ctx, "fill", g.tip, g.dir, aw, ink);
                    if (comic) limbTone(ctx, g.pts.slice(r.i0, r.i1 + 1), aw);
                });
            }
            // A leg like the show's: a hose from the hip that bends into an L-shaped foot of its
            // own thickness, round at the toe. The foot is given in the world (p under the ankle,
            // f toward the toe, u up through the ankle), so a planted foot stays where it is
            // while the box moves; without one it stands under its hip.
            function drawLeg(sx, over) {
                // legs (0 to 1): the legs swing out straight in front, toes up, as when he sits on the ground
                var kl = legK(o, sx);
                var q = (sx > 0 ? o.footR : o.footL) || { p: xf.pt([sx * W / 4, kl * B, kl * (D / 2 + LEG * 1.2)]), f: xf.dir(n3([0, kl, 1 - kl])), u: xf.dir(n3([0, 1 - kl, -kl])) };
                // sitting, the hips move to the front edge so the legs clear the box
                var lw = aw * 1.05, r = lw / 2 / s, Hw = xf.pt([sx * W / 4, B + (over ? 0 : 0.05) * (1 - kl), kl * (D / 2 - 0.04)]);
                var A = a3(q.p, m3(q.u, r)), toe = a3(A, m3(q.f, r * 4.2));
                // down: the way the leg leaves the hip (forward when the legs are out); fw: the way the knee bends
                var len = dist3(Hw, A), down = xf.dir(n3([0, -(1 - kl), kl])), fw = xf.dir(n3([0, kl, 1 - kl]));
                // a leg shorter than its rest length bends at the knee, forward
                var slack = Math.max(0, LEG + 0.01 - len);
                var k1 = a3(a3(Hw, m3(down, len * 0.5)), m3(fw, slack * 1.5 - 0.025));
                var k2 = a3(a3(A, m3(q.u, len * 0.22)), m3(fw, slack * 0.8));
                var a = v.p(Hw), c1 = v.p(k1), c2 = v.p(k2), b = v.p(A), t = v.p(toe);
                var f = function (g) { g.moveTo(a[0], a[1]); g.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], b[0], b[1]); g.lineTo(t[0], t[1]); };
                stroke(ctx, f, lw + 2 * ink, C.ink);
                stroke(ctx, f, lw, C.limb);
                if (comic) limbTone(ctx, [0, 1, 2, 3, 4, 5, 6].map(function (j) { return bez([a, c1, c2, b], 0, j / 6); }).concat([t]), lw);
            }

            // comic: only where the hands are, for the smears
            if (o.probe) return { "1": armGeo(1).tipW, "-1": armGeo(-1).tipW };
            // comic: one arm alone, a ghost copy behind a fast hand
            if (o.armOnly) { arms[o.armOnly] = armGeo(o.armOnly); drawArm(o.armOnly, 1); drawArm(o.armOnly, 2); return; }

            // His shadow on the ground, smaller as he leaves it
            if (o.shadow && !flat) {
                var ex = xf.dir([1, 0, 0]), eh = n3([ex[0], 0, ex[2]]), eg = [-eh[2], 0, eh[0]];
                var lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
                [x0, x1].forEach(function (cx) { [B, B + H].forEach(function (cy) { [z0, z1].forEach(function (cz) {
                    var w = xf.pt([cx, cy, cz]), e = [w[0] * eh[0] + w[2] * eh[2], w[0] * eg[0] + w[2] * eg[2], w[1]];
                    for (var i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], e[i]); hi[i] = Math.max(hi[i], e[i]); }
                }); }); });
                var kk = 1 / (1 + 1.4 * Math.max(0, lo[2] - LEG)), ca = (lo[0] + hi[0]) / 2, cb = (lo[1] + hi[1]) / 2;
                var ra = (hi[0] - lo[0]) / 2 * 1.05 * kk, rb = (hi[1] - lo[1]) / 2 * 1.05 * kk, sh = [];
                for (var si = 0; si < 28; si++) {
                    var st = si / 28 * 2 * Math.PI, pa = ca + ra * Math.cos(st), pb = cb + rb * Math.sin(st);
                    sh.push(v.p([pa * eh[0] + pb * eg[0], 0, pa * eh[2] + pb * eg[2]]));
                }
                if (comic) {
                    // the shadow in dots, bigger toward its middle
                    var shC = v.p([ca * eh[0] + cb * eg[0], 0, ca * eh[2] + cb * eg[2]]), shX = 1, shY = 1, shP = Math.max(4, s * 0.028);
                    sh.forEach(function (p) { shX = Math.max(shX, Math.abs(p[0] - shC[0])); shY = Math.max(shY, Math.abs(p[1] - shC[1])); });
                    ctx.globalAlpha = Math.min(1, 0.5 * o.shadow * kk);
                    dots(ctx, sh, shC, shP, shP * 0.47, "#000000", function (x, y) { var dx = (x - shC[0]) / shX, dy = (y - shC[1]) / shY; return clamp(1.2 - 0.8 * (dx * dx + dy * dy), 0, 1); });
                } else {
                    ctx.globalAlpha = 0.22 * o.shadow * kk;
                    poly(ctx, sh, "#000000", false);
                }
                ctx.globalAlpha = 1;
            }

            // Loose things: the box hides them, or they lie in front of it
            var loose = flat ? [] : (o.props || []).filter(function (pr) { return pr.p && !pr.hand; });
            loose.forEach(function (pr) { var l = layer(xf.inv(pr.p)); pr.over = l ? l === 2 : v.depth(pr.p) >= bodyDepth; });
            loose.forEach(function (pr) { if (!pr.over) drawProp(pr); });
            // dust behind the box goes under it
            var fx = flat ? [] : o.fx || [];
            fx.forEach(function (f) { f.under = layer(xf.inv(f.p)) === 1; if (f.under) fxDraw(ctx, v, s, ink, f); });

            // Far limbs first; the box hides the root of an arm whose O faces away
            // the legs go over the box when the way they point faces us: down, or out in front (legs)
            var nearSide = up([1, 0, 0]) ? 1 : -1, legsOver = up(n3([0, -(1 - (o.legs || 0)), o.legs || 0]));
            arms[1] = armGeo(1);
            arms[-1] = armGeo(-1);
            drawArm(-nearSide, 1);
            drawArm(nearSide, 1);
            if (!legsOver) {
                drawLeg(-nearSide, false);
                drawLeg(nearSide, false);
            }

            // The box: a rounded box, each visible face with its own flat tone
            var faces = [
                { id: "front", n: [0, 0, 1], c: [0, yc, z1], u: [1, 0, 0], w: [0, 1, 0], hu: W / 2, hv: H / 2, col: C.front },
                { id: "back", n: [0, 0, -1], c: [0, yc, z0], u: [-1, 0, 0], w: [0, 1, 0], hu: W / 2, hv: H / 2, col: C.back },
                { id: "right", n: [1, 0, 0], c: [x1, yc, 0], u: [0, 0, -1], w: [0, 1, 0], hu: D / 2, hv: H / 2, col: C.side },
                { id: "left", n: [-1, 0, 0], c: [x0, yc, 0], u: [0, 0, 1], w: [0, 1, 0], hu: D / 2, hv: H / 2, col: C.side },
                { id: "top", n: [0, 1, 0], c: [0, B + H, 0], u: [1, 0, 0], w: [0, 0, -1], hu: W / 2, hv: D / 2, col: C.top },
                { id: "bottom", n: [0, -1, 0], c: [0, B, 0], u: [1, 0, 0], w: [0, 0, 1], hu: W / 2, hv: D / 2, col: C.side }
            ];
            var onFace = function (f, a, b, dz) {
                dz = dz || 0;
                return [f.c[0] + f.u[0] * a + f.w[0] * b + f.n[0] * dz, f.c[1] + f.u[1] * a + f.w[1] * b + f.n[1] * dz, f.c[2] + f.u[2] * a + f.w[2] * b + f.n[2] * dz];
            };
            var vis = faces.filter(function (f) { return up(f.n); }), all = [];
            vis.forEach(function (f) {
                f.pts = rrect(0, 0, 2 * f.hu, 2 * f.hv, RND).map(function (q) { return L(onFace(f, q[0], q[1])); });
                all = all.concat(f.pts);
            });
            // the silhouette first, so the gaps the rounded corners leave are filled and inked
            poly(ctx, hull(all), C.side, true, ink * 2.3);
            if (!flat) { TOUCH.body = hull(all); TOUCH.buttons = []; }
            // comic: dots in a face in the shade, bigger toward its bottom
            var tone = function (f) {
                var top = L(onFace(f, 0, f.hv)), ax = sub(L(onFace(f, 0, -f.hv)), top), l2 = ax[0] * ax[0] + ax[1] * ax[1] || 1;
                var k0 = f.id === "back" ? 0.45 : f.id === "bottom" ? -1 : 0.1, pitch = Math.max(4, s * 0.028);
                dots(ctx, f.pts, L(f.c), pitch, pitch * 0.41, shade(f.col, 0.76), function (x, y) {
                    return clamp((((x - top[0]) * ax[0] + (y - top[1]) * ax[1]) / l2 - k0) / (1 - k0), 0, 1);
                });
            };
            // comic: an outline's two plates, out of register under the ink
            var fringe = function (fn) {
                if (!comic || !o.ab) return;
                [[CA_C, 1], [CA_R, -1]].forEach(function (c) {
                    MONO = c[0];
                    ctx.save();
                    ctx.globalAlpha = o.abA || 1;
                    ctx.translate(c[1] * o.ab[0], c[1] * o.ab[1]);
                    fn();
                    ctx.restore();
                    MONO = null;
                });
            };
            vis.forEach(function (f) {
                if (flat) {
                    // a plate: the silhouette is enough, and the hatch when it hangs out of it
                    if (f.id === "back" && hatch > 0.02) back(f);
                    return;
                }
                if (comic && f.id !== "front" && f.id !== "top") {
                    poly(ctx, f.pts, f.col, false);
                    tone(f);
                } else
                    poly(ctx, f.pts, f.col, !comic, ink * 1.15);
                if (comic) {
                    fringe(function () { poly(ctx, f.pts, null, true, ink * 1.15); });
                    poly(ctx, f.pts, null, true, ink * 1.15);
                }
                if (f.id === "front") front(f);
                else if (f.id === "back") back(f);
                else if (f.id === "right" || f.id === "left") side(f.id === "right" ? 1 : -1);
            });

            function front(f) {
                var F = function (pts, dz) { return pts.map(function (q) { return L(onFace(f, q[0], q[1] + 0, dz)); }); };
                // a button stands a little proud of the face: its side wall in a darker tone
                // pressed (o.press is its id), it sinks almost flush with the face
                var raised = function (pts, col, id) {
                    var n = 4, k, rz = id === o.press ? KEY_RAISE * 0.15 : KEY_RAISE;
                    for (k = 0; k <= n; k++) poly(ctx, F(pts, rz * k / n), null, true, ink * 1.6);
                    for (k = 0; k < n; k++) poly(ctx, F(pts, rz * k / n), shade(col, 0.6), false);
                    poly(ctx, F(pts, rz), id === o.press ? shade(col, 0.8) : col, true, ink * 0.8);
                    TOUCH.buttons.push({ id: id, pts: F(pts, rz) });
                };
                fringe(function () { poly(ctx, F(rrect(0, 0.24, 0.46, 0.38, 0.05)), null, true, ink); });
                poly(ctx, F(rrect(0, 0.24, 0.46, 0.38, 0.05)), sc.flash ? C.noise : sc.off ? C.screenOff : C.screen, true, ink);
                if (sc.static) {
                    for (var i = 0; i < 9; i++) {
                        var h = hash3(i, o.seed || 0, 3.1, 7.7), y = 0.07 + 0.34 * h[0], xa = -0.23 + 0.3 * h[1];
                        stroke(ctx, function (g) { var q = F([[xa, y], [Math.min(0.19, xa + 0.06 + 0.2 * h[0] * h[1]), y]]); g.moveTo(q[0][0], q[0][1]); g.lineTo(q[1][0], q[1][1]); }, ink * 1.2, C.noise);
                    }
                } else if (!sc.off && !sc.flash) {
                    fringe(function () { screenFace(F); });
                    screenFace(F);
                }
                poly(ctx, F(rrect(-0.12, -0.04, 0.3, 0.025, 0.004)), C.slot, true, ink * 0.8);
                raised(circle(0.22, -0.04, 0.018), C.blue, "blue");
                var cx0 = -0.17, cy0 = -0.16, a1 = 0.065, b1 = 0.022;
                raised([[cx0 - b1, cy0 + a1], [cx0 + b1, cy0 + a1], [cx0 + b1, cy0 + b1], [cx0 + a1, cy0 + b1], [cx0 + a1, cy0 - b1], [cx0 + b1, cy0 - b1], [cx0 + b1, cy0 - a1], [cx0 - b1, cy0 - a1], [cx0 - b1, cy0 - b1], [cx0 - a1, cy0 - b1], [cx0 - a1, cy0 + b1], [cx0 - b1, cy0 + b1]], C.dpad, "dpad");
                raised([[0.06, -0.12], [0.11, -0.12], [0.085, -0.075]], C.tri, "tri");
                raised(circle(0.2, -0.14, 0.034), C.green, "green");
                raised(circle(0.1, -0.23, 0.052), C.red, "red");
                raised(rrect(-0.2, -0.36, 0.09, 0.026, 0.013), C.blue, "pillL");
                raised(rrect(-0.07, -0.36, 0.09, 0.026, 0.013), C.blue, "pillR");
            }

            // The screen's face: eyes open, wide, half (tired), closed (content); mouth smile,
            // open, o (surprised), flat
            function screenFace(F) {
                if (sc.hey !== undefined) return heyFace(F, HEY[sc.hey]);
                var eyes = sc.eyes || "open", mouth = sc.mouth || "smile", k, t, sm = [];
                // look: the eyes and the mouth slide a little on the screen
                var lk = sc.look || [0, 0], F0 = F;
                F = function (pts, dz) { return F0(pts.map(function (q) { return [q[0] + lk[0], q[1] + lk[1]]; }), dz); };
                var path = function (pts) { return function (g) { var q = F(pts); g.moveTo(q[0][0], q[0][1]); q.forEach(function (r) { g.lineTo(r[0], r[1]); }); }; };
                [-0.08, 0.08].forEach(function (ex) {
                    var pts = [];
                    if (eyes === "happy") {
                        for (k = 0; k <= 8; k++) { t = Math.PI * k / 8; pts.push([ex + 0.026 * Math.cos(t), 0.258 + 0.022 * Math.sin(t)]); }
                        stroke(ctx, path(pts), ink, C.ink);
                    } else if (eyes === "closed") {
                        for (k = 0; k <= 8; k++) { t = Math.PI * (1 + k / 8); pts.push([ex + 0.026 * Math.cos(t), 0.27 + 0.018 * Math.sin(t)]); }
                        stroke(ctx, path(pts), ink, C.ink);
                    } else if (eyes === "half") {
                        for (k = 0; k <= 8; k++) { t = Math.PI * (1 + k / 8); pts.push([ex + 0.016 * Math.cos(t), 0.262 + 0.014 * Math.sin(t)]); }
                        poly(ctx, F(pts), C.ink, false);
                        stroke(ctx, path([[ex - 0.026, 0.264], [ex + 0.026, 0.264]]), ink, C.ink);
                    } else if (o.blink || sc.blink || (sc.wink && ex > 0))
                        stroke(ctx, path([[ex - 0.02, 0.265], [ex + 0.02, 0.265]]), ink, C.ink);
                    else if (eyes === "wide")
                        poly(ctx, F(circle(ex, 0.275, 0.019, 0.026)), C.ink, false);
                    else
                        poly(ctx, F(circle(ex, 0.27, 0.014, 0.02)), C.ink, false);
                });
                if (mouth === "open") {
                    // a D-shaped open mouth, flat on top
                    for (k = 0; k <= 12; k++) { t = Math.PI * (1 + k / 12); sm.push([0.06 * Math.cos(t), 0.215 + 0.06 * Math.sin(t)]); }
                    poly(ctx, F(sm), C.mouth, true, ink);
                } else if (mouth === "o")
                    poly(ctx, F(circle(0, 0.18, 0.022, 0.028)), C.mouth, true, ink);
                else if (mouth === "flat")
                    stroke(ctx, path([[-0.06, 0.19], [0.02, 0.19]]), ink, C.ink);
                else {
                    for (k = 0; k <= 10; k++) { t = Math.PI * (1.15 + 0.7 * k / 10); sm.push([0.07 * Math.cos(t), 0.2 + 0.045 * Math.sin(t)]); }
                    stroke(ctx, path(sm), ink, C.ink);
                }
            }

            // The hey face: its cells over the screen (0.46 by 0.38), a run of one colour drawn as one quad
            function heyFace(F, rows) {
                var cw = 0.46 / HEY_W, ch = 0.38 / rows.length, e = 0.0004;
                rows.forEach(function (row, y) {
                    for (var x = 0, x1; x < row.length; x = x1) {
                        for (x1 = x + 1; row[x1] === row[x]; x1++);
                        if (row[x] === ".") continue;
                        var l = -0.23 + x * cw - e, r = -0.23 + x1 * cw + e, tp = 0.43 - y * ch + e, bt = 0.43 - (y + 1) * ch - e;
                        poly(ctx, F([[l, tp], [r, tp], [r, bt], [l, bt]]), HEY_INK[row[x]], false);
                    }
                });
            }

            // Side details: speaker holes and BMO; the arm leaves the O
            function side(sx) {
                var X = sx * W / 2;
                var S = function (pts) { return pts.map(function (q) { return L([X, q[1], q[0]]); }); };
                // seven speaker holes in the upper third, as in the show
                [[-0.05, 0.8], [0.04, 0.79], [-0.09, 0.74], [0.0, 0.735], [0.09, 0.73], [-0.06, 0.68], [0.03, 0.67]].forEach(function (h) {
                    poly(ctx, S(circle(h[0] * sx, B + h[1], 0.014, 0.012)), C.ink, false);
                });
                // B and M packed above the O, letter tops toward the back
                [["B", ARM_Y + 0.29], ["M", ARM_Y + 0.145]].forEach(function (l) {
                    var o0 = L([X, B + l[1], 0]), ou = L([X, B + l[1], -sx]), ov = L([X, B + l[1] - 1, 0]);
                    ctx.save();
                    // one unit of the frame is a centimetre, so the font size is a real pixel size
                    ctx.setTransform((ou[0] - o0[0]) / 100, (ou[1] - o0[1]) / 100, (ov[0] - o0[0]) / 100, (ov[1] - o0[1]) / 100, o0[0], o0[1]);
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
            function back(f) {
                var Bk = function (pts, dz) { return pts.map(function (q) { return L([q[0], q[1], z0 - (dz || 0)]); }); };
                for (var i = -2; i <= 2; i++)
                    poly(ctx, Bk(rrect(i * 0.1, B + 0.81, 0.036, 0.17, 0.018)), C.vent, true, ink * 0.9);
                poly(ctx, Bk(rrect(0, B + 0.16, 0.2, 0.03, 0.012)), C.slot, true, ink * 0.8);
                var hx = 0.16, hy0 = B + 0.3, hy1 = B + 0.62, door = rrect(0, (hy0 + hy1) / 2, 2 * hx, hy1 - hy0, 0.02);
                if (hatch > 0.02) {
                    var hole = Bk(door);
                    poly(ctx, hole, shade(C.hole, 0.62), false);
                    ctx.save();
                    ctx.beginPath();
                    ctx.moveTo(hole[0][0], hole[0][1]);
                    hole.forEach(function (q) { ctx.lineTo(q[0], q[1]); });
                    ctx.closePath();
                    ctx.clip();
                    // the far wall, seen through the opening, with a rib between the two batteries
                    poly(ctx, Bk(door, -0.085), C.hole, true, ink * 0.8);
                    line(ctx, L([-hx, B + 0.46, z0 + 0.085]), L([hx, B + 0.46, z0 + 0.085]), ink * 1.4, C.slot);
                    SLOTS.forEach(function (sl, k) { if (slots[k]) battery(ctx, v, s, ink, xf.pt([sl[0], B + sl[1] - LEG, sl[2]]), xf.dir([1, 0, 0])); });
                    ctx.restore();
                    poly(ctx, hole, null, true, ink);
                }
                // the hatch swings out and down about its bottom edge; past the level it shows its inner side
                var ch = Math.cos(hatch), shh = Math.sin(hatch), inner = !up([0, -shh, -ch]);
                var Hp = function (pts) { return pts.map(function (q) { var dy = q[1] - hy0; return L([q[0], hy0 + dy * ch, z0 - dy * shh - 0.002]); }); };
                poly(ctx, Hp(door), inner ? shade(C.back, 0.72) : C.back, true, ink);
                if (!inner)
                    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
                        poly(ctx, Hp(circle(c[0] * (hx - 0.03), (hy0 + hy1) / 2 + c[1] * ((hy1 - hy0) / 2 - 0.03), 0.011)), C.ink, false);
                    });
            }

            if (legsOver) {
                drawLeg(-nearSide, true);
                drawLeg(nearSide, true);
            }
            drawArm(-nearSide, 2);
            drawArm(nearSide, 2);
            loose.forEach(function (pr) { if (pr.over) drawProp(pr); });
            fx.forEach(function (f) { if (!f.under) fxDraw(ctx, v, s, ink, f); });
        }

        // Where the camera puts the pose on a canvas of w by h: cam is the point looked at,
        // the zoom, the pitch, and that point's shift on the sheet in pixels
        var CAM0 = [0, 0, 0, 1, 0.3, 0, 0];
        function frame(o, w, h, sheetW, sheetH) {
            var k = Math.min(w / sheetW, h / sheetH), c = o.cam || CAM0;
            o.yaw = -0.45;
            // camTilt: the mouse tilts him toward the viewer or away (the idle alone sets it)
            o.pitch = c[4] + (o.camTilt || 0);
            o.s = 190 * k * c[3];
            var r = view({ yaw: o.yaw, pitch: o.pitch, ox: 0, oy: 0, s: o.s }).p([c[0], c[1], c[2]]);
            o.ox = w / 2 + (c[5] - 17) * k - r[0];
            o.oy = h / 2 + (c[6] + 108) * k - r[1];
        }

        // ---- The battery swap, 10 s. A pose is a function of the time alone, so any frame can be
        // drawn on its own: keyed tracks through clamped cubic splines (slow in and out at each
        // extreme, no overshoot between keys), a walk on planted feet, arms that follow late,
        // and limp arms that hang from their sockets when the power is out.
        var PI = Math.PI, SWAP_LENGTH = 10;
        var EASE = {
            lin: function (u) { return u; },
            "in": function (u) { return u * u; },
            out: function (u) { return 1 - (1 - u) * (1 - u); }
        };
        // the slope at a key from its two neighbours: flat at an extreme, never past the keys
        function tang(vm, v0, v1, tm, t0, t1) {
            if (tm === t0 || t1 === t0) return 0;
            var d0 = (v0 - vm) / (t0 - tm), d1 = (v1 - v0) / (t1 - t0);
            if (d0 * d1 <= 0) return 0;
            var mm = (v1 - vm) / (t1 - tm);
            return (mm > 0 ? 1 : -1) * Math.min(Math.abs(mm), 3 * Math.abs(d0), 3 * Math.abs(d1));
        }
        function herm(vm, v0, v1, v2, tm, t0, t1, t2, t) {
            if (typeof v0 !== "number") {
                if (Array.isArray(v0)) return v0.map(function (x, i) { return herm(vm[i], x, v1[i], v2[i], tm, t0, t1, t2, t); });
                return { p: herm(vm.p, v0.p, v1.p, v2.p, tm, t0, t1, t2, t), hd: herm(vm.hd, v0.hd, v1.hd, v2.hd, tm, t0, t1, t2, t) };
            }
            var h = t1 - t0, u = (t - t0) / h, u2 = u * u, u3 = u2 * u;
            return (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * h * tang(vm, v0, v1, tm, t0, t1)
                + (3 * u2 - 2 * u3) * v1 + (u3 - u2) * h * tang(v0, v1, v2, t0, t1, t2);
        }
        function mixv(a, b, e) {
            if (typeof a === "number") return a + (b - a) * e;
            if (Array.isArray(a)) return mix3(a, b, e);
            return { p: mix3(a.p, b.p, e), hd: mix3(a.hd, b.hd, e) };
        }
        // keys: [time, value, ease to the next key (a name in EASE; none: the spline)];
        // conv turns a key's value into what is mixed
        function track(keys, t, conv) {
            var n = keys.length, i = 0;
            var g = function (j) { return conv ? conv(keys[j][1]) : keys[j][1]; };
            if (t <= keys[0][0]) return g(0);
            if (t >= keys[n - 1][0]) return g(n - 1);
            while (t >= keys[i + 1][0]) i++;
            var im = Math.max(i - 1, 0), i2 = Math.min(i + 2, n - 1);
            if (keys[i][2]) return mixv(g(i), g(i + 1), EASE[keys[i][2]]((t - keys[i][0]) / (keys[i + 1][0] - keys[i][0])));
            return herm(g(im), g(i), g(i + 1), g(i2), keys[im][0], keys[i][0], keys[i + 1][0], keys[i2][0], t);
        }
        // How far his lowest point (box corners, soles, wrists) is above the ground, for a pose with pos at height 0
        // how far a leg swings out in front (0 under the hip, 1 straight out): legsL/legsR, else legs
        function legK(o, sx) {
            var k = sx > 0 ? o.legsR : o.legsL;
            return k === undefined ? o.legs || 0 : k;
        }
        function lowest(o) {
            var xf = bodyXf(o), B = LEG + (o.bob || 0), lo = 1e9, at = function (q) { lo = Math.min(lo, xf.pt(q)[1]); };
            [-1, 1].forEach(function (sx) {
                [B, B + H].forEach(function (y) { at([sx * W / 2, y, -D / 2]); at([sx * W / 2, y, D / 2]); });
                var kl = legK(o, sx);
                at([sx * W / 4, kl * B, kl * (D / 2 + LEG * 1.2)]); at([sx * W / 4, kl * (B + 0.09), (1 - kl) * 0.09 + kl * (D / 2 + LEG * 1.2)]);
                var q = (sx > 0 ? o.armR : o.armL) || {};
                if (q.a !== undefined) at(idleArm(sx, q.a, q.bend).p);
            });
            return lo;
        }
        // the last key at or before t, for what switches and does not blend
        function step(keys, t) {
            var i = 0;
            while (i + 1 < keys.length && t >= keys[i + 1][0]) i++;
            return keys[i][1];
        }

        // The stage. He stands at HOME, walks DW along FW, lays the batteries down ahead of
        // him, hops HB back as he turns, and falls on his back onto them.
        var HOME = [-0.05, 0, -0.3], TW = -0.15, TB = TW + PI, DW = 0.5, HB = 0.5;
        var FW = [Math.sin(TW), 0, Math.cos(TW)], EX_W = [Math.cos(TW), 0, -Math.sin(TW)];
        var P_LAY = a3(HOME, m3(FW, DW)), P_FALL = a3(HOME, m3(FW, DW - HB)), P_END = a3(P_FALL, m3(FW, 0.42));
        // Tipping back he turns on his heels until the box's bottom edge touches the ground
        // (at PHI_C), then on that edge
        var PHI_C = Math.atan2(LEG, D / 2), TIP_PV = [LEG, -D / 2];
        var TIP_SHIFT = [-LEG, D / 2 - (LEG * Math.sin(PHI_C) + D / 2 * Math.cos(PHI_C))];
        var LIE = bodyXf({ pos: P_FALL, turn: TB, lean: -PI / 2, pv: TIP_PV, shift: TIP_SHIFT });
        var COM = [0, LEG + H / 2, 0], C_LIE = LIE.pt(COM), C_END = a3(P_END, COM);
        // Where the compartment's two places are on the ground once he lies there is where
        // the new batteries must wait
        var SPOT = SLOTS.map(LIE.pt), SPOT_AX = LIE.dir([1, 0, 0]);

        // The clock. Sides are 1 (his right arm, +x) and -1.
        var T_CATCH = { "1": 1.42, "-1": 1.52 }, FALL = 0.75;
        var WALK0 = 1.84, STEP = 0.26, WALK1 = WALK0 + 4 * STEP;
        var T_LAY = { "1": 3.2, "-1": 3.3 };
        var HOP0 = 3.82, HOP1 = 4.08, T_GRIP = 4.42, T_OPEN = 4.66;
        var T_GRAB = { "1": 4.98, "-1": 5.05 }, T_REL = { "1": 5.86, "-1": 5.93 };
        var T_DIE = 6.3, TIP0 = 6.44, IMPACT = 6.8, T_ON = 8.0, JUMP0 = 8.72, JUMP1 = 9.08;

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

        function walkS(u) { return 0.72 * u + 0.28 * sstep(u); }
        function bodyAt(t) {
            var o = { turn: track(K.turn, t), sq: track(K.sq, t), sz: track(K.sz, t), bob: track(K.bob, t), roll: track(K.roll, t),
                      pv: [LEG, 0.1], shift: [0, 0], pos: HOME };   // standing, he leans from the hips
            var u, i, ph, env, side;
            // he breathes, deeper while he is tired, not at all with no power
            o.sq += Math.sin(2 * PI * t / 1.6) * (0.006 + 0.008 * sstep(t / 0.4) * (1 - sstep((t - 0.7) / 0.2))) * (1 - sstep((t - T_DIE + 0.2) / 0.2) + sstep((t - JUMP1 - 0.3) / 0.3)) * (1 - sstep((t - 9.7) / 0.3));
            if (t < TIP0)
                o.lean = track(K.lean, t);
            else if (t < IMPACT)
                // the fall: slow, then faster and faster
                o.lean = -PI / 2 * (Math.cosh(3.4 * (t - TIP0) / (IMPACT - TIP0)) - 1) / (Math.cosh(3.4) - 1);
            else if (t < JUMP0)
                o.lean = -PI / 2 + 0.075 * Math.exp(-10 * (t - IMPACT)) * Math.abs(Math.sin(2 * PI * 3.4 * (t - IMPACT)));
            else if (t < JUMP1)
                o.lean = -PI / 2 * (1 - sstep((t - JUMP0) / (JUMP1 - JUMP0) / 0.85));
            else
                o.lean = track(K.lean2, t);
            // the shiver as the power dies
            if (t > T_DIE && t < T_DIE + 0.24) o.roll += 0.03 * Math.sin(2 * PI * 14 * (t - T_DIE)) * (1 - (t - T_DIE) / 0.24);
            if (t >= WALK0 && t < WALK1) {
                u = (t - WALK0) / (WALK1 - WALK0);
                i = Math.floor((t - WALK0) / STEP);
                ph = (t - WALK0) / STEP - i;
                env = sstep(u / 0.12) * sstep((1 - u) / 0.12);
                side = i % 2 ? -1 : 1;   // the foot in the air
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
            var c = Math.cos(th), s = Math.sin(th), hx = sx * W / 4, cp = Math.cos(pitch), sp = Math.sin(pitch);
            // toe down: the foot turns on its toe, which stays on the ground
            return { p: [base[0] + hx * c, lift + Math.max(0, -sp) * 0.08, base[2] - hx * s], f: [s * cp, sp, c * cp], u: [-s * sp, cp, -c * sp] };
        }
        // Each foot's footfalls on the walk: [the step it swings in, where the body would stand, heading]
        var PLANTS = (function () {
            var at = function (i) { return a3(HOME, m3(FW, Math.min(DW, DW * walkS((i + 1) / 4) + 0.06))); };
            return { "1": [[0, HOME, 0], [0, at(0), TW], [2, P_LAY, TW]], "-1": [[0, HOME, 0], [1, at(1), TW], [3, P_LAY, TW]] };
        })();
        function footAt(sx, t, b, xf) {
            var u, k, pl, th;
            if (t < WALK0) return plant(sx, HOME, 0, 0, 0);
            if (t < HOP0) {
                pl = PLANTS[sx];
                for (k = 1; k < pl.length; k++) {
                    u = (t - WALK0 - pl[k][0] * STEP) / STEP;
                    if (u < 0) return plant(sx, pl[k - 1][1], pl[k - 1][2], 0, 0);
                    // the swing: heel up first, toe up before the heel strikes, then the foot slaps flat
                    if (u < 1) return plant(sx, mix3(pl[k - 1][1], pl[k][1], sstep(u)), lerp(pl[k - 1][2], pl[k][2], sstep(u)), (k === 2 && sx < 0 ? 0.06 : 0.1) * Math.sin(PI * Math.pow(u, 0.8)),
                                            u < 0.45 ? -0.6 * Math.sin(PI * u / 0.45) : 0.4 * Math.sin(PI * (u - 0.45) / 1.1));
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
            if (t < JUMP1) return { p: xf.pt([sx * W / 4, track(K.legTuck, t), t < IMPACT ? 0 : track(K.legDrop, t)]), f: xf.dir([0, 0, 1]), u: xf.dir([0, 1, 0]) };
            // he turns to us in two steps, one foot after the other
            u = (t - (sx > 0 ? 9.36 : 9.46)) / 0.13;
            return plant(sx, P_END, lerp(TB, 0, sstep(u)), u > 0 && u < 1 ? 0.045 * Math.sin(PI * u) : 0, u > 0 && u < 1 ? -0.3 * Math.sin(PI * u) : 0);
        }

        // The idle's arm (angle a, bend) as a wrist and a hand direction in the body's frame
        function idleArm(sx, a, bend) {
            var reach = 0.27 + 0.14 * Math.max(0, Math.sin(a / 2) - Math.sin(0.225)), b2 = a + (bend || 0);
            return { p: [sx * (W / 2 + Math.sin(a) * reach), LEG + ARM_Y - Math.cos(a) * reach, 0.1 - 0.16 * Math.max(0, -Math.cos(a))], hd: [sx * Math.sin(b2), -Math.cos(b2), 0] };
        }
        // The arms' keys, in the body's frame (x to his right, y up from the ground, z to his
        // front) unless marked: w in the world, grip on the hatch's edge, hang limp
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
            var hang = PI - 0.16, u, h;
            if (t < T_GRIP) return 0;
            if (t < T_OPEN) return track(K.hatchPull, t);
            if (t < IMPACT - 0.04) {
                // let go, it falls open, knocks on the back and hangs
                h = hang - (hang - 1.25) * Math.exp(-4.5 * (t - T_OPEN)) * Math.cos(2 * PI * 1.6 * (t - T_OPEN));
                return h > PI - 0.03 ? 2 * (PI - 0.03) - h : h;
            }
            // flat under him on the ground, trailing in the air, slammed shut by the landing
            if (t < JUMP0) return lerp(hang, PI, sstep((t - IMPACT + 0.04) / 0.04));
            if (t < JUMP1) { u = (t - JUMP0) / (JUMP1 - JUMP0); return PI - 0.25 * sstep(u) - 0.9 * Math.sin(PI * u); }
            return track(K.hatchShut, t);
        }
        // An arm with no power: it hangs from its socket, trails behind what the socket does
        // and lies on the ground where the ground stops it
        function limp(sx, t, xf) {
            var S = [sx * (W / 2 + 0.05), LEG + ARM_Y, 0], Sw = xf.pt(S), Sp = bodyXf(bodyAt(t - 0.08)).pt(S), out = xf.dir([sx, 0, 0]);
            var dir = n3([out[0] * 0.3 + (Sp[0] - Sw[0]) * 6, -1 + (Sp[1] - Sw[1]) * 6, out[2] * 0.3 + (Sp[2] - Sw[2]) * 6]);
            var len = 0.27, p = a3(Sw, m3(dir, len)), g = 0.035;
            if (t > IMPACT) g += 0.09 * Math.exp(-7 * (t - IMPACT)) * Math.abs(Math.sin(2 * PI * 2.6 * (t - IMPACT)));
            if (p[1] < g) {
                var r = Math.sqrt(Math.max(0.0036, len * len - (Sw[1] - g) * (Sw[1] - g))), hd = n3([dir[0], 0, dir[2]]);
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
                    return { p: xf.pt([-0.04, LEG + 0.3 + 0.3 * Math.cos(h), -D / 2 - 0.3 * Math.sin(h) - 0.015]), hd: xf.dir(n3([0.25, -0.2 - 0.5 * Math.sin(h), 1 - 0.6 * Math.sin(h)])) };
                }
                return { p: xf.pt(q.p), hd: xf.dir(n3(q.hd)) };
            });
            var p = a.p, hd = a.hd, u;
            // carried batteries bounce a little late with each step
            if (t > WALK0 && t < WALK1 + 0.1) {
                u = (t - WALK0) / STEP;
                p = a3(p, [0, 0.022 * Math.sin(2 * PI * u - 1.9) * sstep((WALK1 + 0.1 - t) / 0.2) * sstep((t - WALK0) / 0.15), 0]);
            }
            // a quick turn leaves the arms behind
            var d = clamp(-(track(K.turn, t) - track(K.turn, t - 0.05)) / 0.05 * 0.035, -0.7, 0.7);
            if (Math.abs(d) > 0.002) {
                var c = Math.cos(d), s = Math.sin(d), r = s3(p, b.pos);
                p = [b.pos[0] + r[0] * c + r[2] * s, p[1], b.pos[2] - r[0] * s + r[2] * c];
                hd = [hd[0] * c + hd[2] * s, hd[1], -hd[0] * s + hd[2] * c];
            }
            return { w: p, hd: n3(hd) };
        }
        function handPt(a) { return a3(a.w, m3(a.hd, 0.035)); }
        // where a hand is at a set time (a catch, a throw)
        var memo = {};
        function handAt(sx, t) {
            var k = sx + ":" + t;
            if (!memo[k]) { var b = bodyAt(t); memo[k] = handPt(armAt(sx, t, b, bodyXf(b))); }
            return memo[k];
        }

        // The four batteries. The new ones fall into the hands, are carried, laid down and end
        // in the compartment when he lands on them; the old ones leave it and are thrown away.
        function propsAt(t, o, xf) {
            var out = [], hp = function (sx) { return handPt(sx > 0 ? o.armR : o.armL); };
            var spin = function (a) { return [Math.sin(a), Math.cos(a), 0]; };
            [1, -1].forEach(function (sx) {
                var tc = T_CATCH[sx], slot = sx > 0 ? 0 : 1, dt = tc - t;
                if (dt > FALL) return;
                if (dt > 0) {
                    var c = handAt(sx, tc);
                    out.push({ p: [c[0], c[1] + 1.9 * dt + 3.6 * dt * dt, c[2]], ax: spin(sx * 5 * dt), far: 0.05 * dt });
                } else if (t < T_LAY[sx] + 0.05)
                    out.push({ p: hp(sx), ax: xf.dir(n3(track(K.axNew, t))), hand: sx });
                else if (t < IMPACT)
                    out.push({ p: SPOT[slot], ax: SPOT_AX });
                else
                    out.push({ slot: slot });
            });
            [1, -1].forEach(function (sx) {
                var slot = sx > 0 ? 1 : 0, dt = t - T_REL[sx];
                if (t < T_GRAB[sx])
                    out.push({ slot: slot });
                else if (dt < 0)
                    out.push({ p: hp(sx), ax: xf.dir(n3(track(K.axOld, t - (sx > 0 ? 0 : 0.07)))), hand: sx });
                else if (dt < 1) {
                    // thrown off to his side, up and a little toward us, spinning
                    var r = handAt(sx, T_REL[sx]), vel = a3(m3(SPOT_AX, sx * 2.3), a3([0, 2.1, 0], m3(FW, 0.35)));
                    out.push({ p: [r[0] + vel[0] * dt, r[1] + vel[1] * dt - 3.75 * dt * dt, r[2] + vel[2] * dt], ax: n3(a3(m3(SPOT_AX, Math.cos(1.2 + sx * 15 * dt)), [0, Math.sin(1.2 + sx * 15 * dt), 0])), far: Math.min(0.05, 0.07 * dt) });
                }
            });
            return out;
        }

        // Dust where he lands: [start, where, which way it drifts, size, seconds]
        var DUST = (function () {
            var d = [], ex = LIE.dir([1, 0, 0]), ex0 = [1, 0, 0], g = function (q) { var w = LIE.pt(q); return [w[0], 0.03, w[2]]; };
            [[-1, 0.5, 0], [1, 0.62, 0.02], [-1, 0.95, 0.03], [1, 1.12, 0.01], [-1, 1.2, 0.05]].forEach(function (k) {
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
                fx.push({ p: a3(a3(d[1], m3(d[2], 0.2 * (1 - (1 - u) * (1 - u)))), [0, 0.06 * u, 0]), size: d[3] * (0.5 + 0.8 * u) * (u > 0.55 ? (1 - u) / 0.45 : 1) });
            });
            return fx;
        }

        // The scene's pose at t; from is the idle pose it started from, left over a moment
        function sceneAt(t, from) {
            var o = bodyAt(t), xf = bodyXf(o), w;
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
            o.props.forEach(function (pr) { if (pr.slot !== undefined) o.slots[pr.slot] = true; });
            o.fx = fxAt(t);
            if (from && t < 0.4) {
                w = 1 - sstep(t / 0.4);
                o.turn = lerp(o.turn, from.turn || 0, w);
                o.bob = lerp(o.bob, from.bob || 0, w);
                xf = bodyXf(o);
                [["armR", 1], ["armL", -1]].forEach(function (s) {
                    var q = from[s[0]] || {}, i = idleArm(s[1], q.a === undefined ? 0.45 : q.a, q.bend), a = o[s[0]];
                    o[s[0]] = { w: mix3(a.w, xf.pt(i.p), w), hd: n3(mix3(a.hd, xf.dir(i.hd), w)) };
                });
                if (w > 0.5) o.screen = from.screen || o.screen;
            }
            return o;
        }

        // ---- Spider-Verse mode (comic). One frame is: panel backdrops; two colour plates (the
        // figure flat in red and in cyan, a little late and out of register, on big moves only);
        // the drawing with its halftone and smears; then the gutters, the close-up panels,
        // spider-sense, the lettering, the bubbles and the narration boxes. At its comic moments
        // the action is held as a freeze frame while the page builds up, so the comic scene is
        // longer than the smooth one.
        var C0 = C;
        // the leap is drawn on ones (24 drawings a second) between these times
        var ONES = [8.56, 9.36];
        // how far out of focus he is, 0 to 1: tired at the start, sharp when he notices, lost with the power
        var FOCUS = [[0, 0, "lin"], [0.2, 0, "lin"], [0.5, 0.7, "lin"], [0.8, 0.7, "lin"], [0.88, 0, "lin"], [T_DIE - 0.02, 0, "lin"], [T_DIE + 0.03, 1, "lin"],
                     [IMPACT + 0.1, 0.55, "lin"], [T_ON, 0.55, "lin"], [8.2, 1, "lin"], [8.33, 0, "lin"], [10, 0]];
        // glitch bursts: [from, to, strength, share of the 1/24 s frames left clean]
        var GLITCH = [[T_DIE, T_DIE + 0.21, 1, 0.12], [6.6, 6.69, 0.8, 0], [7.3, 7.43, 0.6, 0.25], [7.74, 7.83, 0.6, 0], [8.04, 8.13, 0.5, 0]];
        // the palette of another dimension, for a glitch
        var ALT = (function () {
            var a = {}, k, d = { ink: "#1a0633", top: "#ff9bd2", front: "#ff5fae", side: "#c9308a", back: "#dd4497", screen: "#fff27a", screenOff: "#35104d",
                                 limb: "#ffd23f", dpad: "#22e0ee", tri: "#ffffff", green: "#7a5cff", red: "#20dff0", blue: "#fff27a", letter: "#3a0b52",
                                 slot: "#5b1466", vent: "#5b1466", hole: "#35104d", batt: "#fff27a", copper: "#20dff0", silver: "#ffffff" };
            for (k in C) a[k] = d[k] || C[k];
            return a;
        })();
        // narration boxes: [from, to, text, x, y on the sheet, turn, 1: x is the right edge]
        var CAPS = [[0.1, 0.74, "BATTERY: 20%", 9, 10, -0.03, 0], [T_DIE, 7.2, "BATTERY: 0%", 9, 10, 0.025, 0], [9.38, 9.86, "BATTERY: 100%", 311, 324, -0.03, 1]];
        // panels, in sheet pixels, clockwise: the whole page, and the page cut in two when the power dies
        var PAGE = [[4, 4], [316, 4], [316, 356], [4, 356]];
        var CUT_A = [[4, 4], [316, 4], [316, 222], [4, 142]], CUT_B = [[4, 151], [316, 231], [316, 356], [4, 356]];

        // What a close-up panel looks at
        var HAND = function (o) { return handPt(o.armR); };
        var EYES = function (o) { return bodyXf(o).pt([-0.02, LEG + (o.bob || 0) + H / 2 + 0.22, D / 2]); };
        var CELLS = function (o) { return bodyXf(o).pt([0, LEG + (o.bob || 0) + 0.46, -D / 2]); };
        var WIDE = function (o) { return bodyXf(o).pt(COM); };
        var THROWN = function (o) { var p = (o.props || []).filter(function (q) { return q.p && q.far !== undefined; })[0]; return p ? p.p : handPt(o.armR); };
        var YEL = ["#ffd23f", "#ff8a1f"], PNK = ["#ff5fae", "#e0307f"], VIO = ["#6a3fc0", "#8a5fe0"];
        // The comic moments: the action is held at t for len seconds, as a freeze frame.
        // bg: the page behind him (ground, rays, dots, blast); word: the onomatopoeia [text,
        // x, y of its middle on the sheet, height, turn, colour]; insets: close-up panels that
        // pop in at their drawing (at, in twelfths of a second), each a quad on the sheet, what it
        // looks at, a zoom, and the camera (face: the box's side looked at, with turn and tilt
        // away from it; none: the scene's camera); say: a bubble [at, text, x, y, the tail's tip]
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
        var COMIC_LENGTH = MOMENTS.reduce(function (sum, mo) { return sum + mo.len; }, SWAP_LENGTH);
        // The comic scene's clock to the action's: a is the action's time, fz the moment held
        // (-1: none), u the seconds into it
        function comicTime(x) {
            for (var i = 0; i < MOMENTS.length; i++) {
                var mo = MOMENTS[i];
                if (x < mo.t) break;
                if (x < mo.t + mo.len) return { a: mo.t, fz: i, u: x - mo.t };
                x -= mo.len;
            }
            return { a: x, fz: -1, u: 0 };
        }

        // u: the seconds a moment has been held, so the glitch goes on while the action waits
        function glitchAt(t, u) {
            for (var i = 0; i < GLITCH.length; i++) {
                var b = GLITCH[i];
                if (t >= b[0] && t < b[1]) {
                    var n = Math.floor((t + u) * 24 + 1e-6), h = hash3(n, 5.5, 1.1, 0.3);
                    return h[0] < b[3] ? null : { n: n, amp: b[2], h: h[1] };
                }
            }
            return null;
        }
        // Spider-sense: wavy lines that quiver over his head; u runs 0 to 1, n is the drawing
        function sense(ctx, o, u, n, ab) {
            var v = view(o), xf = bodyXf(o), s = o.s, c = v.p(xf.pt([0, LEG + (o.bob || 0) + H * 0.84, 0]));
            var grow = Math.min(1, 0.4 + 2.4 * u) * (u > 0.85 ? 0.55 : 1), lw = Math.max(1.6, s * 0.014);
            [[CA_C, ab[0], ab[1]], [CA_R, -ab[0], -ab[1]], [C.ink, 0, 0], ["#fffbe6", 0, 0]].forEach(function (pl, pi) {
                for (var i = 0; i < 6; i++) {
                    var h = hash3(i, n, 4.4, 2.2), a = -PI / 2 + (i - 2.5) * 0.47 + (h[0] - 0.5) * 0.14, e = [Math.cos(a), Math.sin(a)];
                    var r0 = s * (0.5 + 0.04 * h[1]), len = s * 0.16 * grow * (0.7 + 0.6 * h[0]), pts = [];
                    for (var j = 0; j <= 10; j++) {
                        var q = j / 10, d = r0 + len * q, w = Math.sin(q * PI * 3.4 + h[1] * 6.3) * s * 0.017 * (0.45 + 0.55 * q);
                        pts.push([c[0] + pl[1] + e[0] * d - e[1] * w, c[1] + pl[2] + (e[1] * d + e[0] * w) * 0.86]);
                    }
                    stroke(ctx, function (g) { g.moveTo(pts[0][0], pts[0][1]); pts.forEach(function (p) { g.lineTo(p[0], p[1]); }); }, pi === 2 ? lw * 2.3 : pi === 3 ? lw : lw * 2.3, pl[0]);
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
            var bw = ctx.measureText(text).width + 14, bh = 19, bx = right ? -bw : 0;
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

        // Comic lettering, drawn as fat strokes so it needs no font: a letter is its width and
        // its strokes on a grid 6 high (y down)
        var GLYPH = {
            A: [4, [[0, 6], [2, 0], [4, 6]], [[1, 4], [3, 4]]],
            B: [4, [[0, 3], [3, 3], [4, 2], [4, 1], [3, 0], [0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3]]],
            C: [4, [[4, 1], [3, 0], [1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5]]],
            D: [4, [[0, 0], [0, 6], [3, 6], [4, 5], [4, 1], [3, 0], [0, 0]]],
            E: [3.6, [[3.6, 0], [0, 0], [0, 6], [3.6, 6]], [[0, 3], [3, 3]]],
            F: [4, [[4, 0], [0, 0], [0, 6]], [[0, 3], [3, 3]]],
            G: [4, [[4, 1], [3, 0], [1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 3.3], [2.3, 3.3]]],
            H: [4, [[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3], [4, 3]]],
            I: [0, [[0, 0], [0, 6]]],
            K: [4, [[0, 0], [0, 6]], [[4, 0], [0, 3.5]], [[1.3, 2.6], [4, 6]]],
            L: [3.4, [[0, 0], [0, 6], [3.4, 6]]],
            M: [5, [[0, 6], [0, 0], [2.5, 4], [5, 0], [5, 6]]],
            N: [4, [[0, 6], [0, 0], [4, 6], [4, 0]]],
            O: [4, [[1, 0], [3, 0], [4, 1], [4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0]]],
            P: [4, [[0, 6], [0, 0], [3, 0], [4, 1], [4, 2], [3, 3], [0, 3]]],
            R: [4, [[0, 6], [0, 0], [3, 0], [4, 1], [4, 2], [3, 3], [0, 3]], [[2, 3], [4, 6]]],
            S: [4, [[4, 1], [3, 0], [1, 0], [0, 1], [0, 2], [1, 3], [3, 3], [4, 4], [4, 5], [3, 6], [1, 6], [0, 5]]],
            T: [4, [[0, 0], [4, 0]], [[2, 0], [2, 6]]],
            U: [4, [[0, 0], [0, 5], [1, 6], [3, 6], [4, 5], [4, 0]]],
            V: [4, [[0, 0], [2, 6], [4, 0]]],
            W: [5, [[0, 0], [1, 6], [2.5, 2], [4, 6], [5, 0]]],
            Y: [4, [[0, 0], [2, 3], [4, 0]], [[2, 3], [2, 6]]],
            Z: [4, [[0, 0], [4, 0], [0, 6], [4, 6]]],
            "!": [0, [[0.3, 0], [0, 3.5]], [[-0.1, 5.9], [-0.1, 6]]],
            " ": [-0.9]
        };
        // An onomatopoeia: its middle at x, y (sheet pixels), size high, each letter a little
        // off its line and bigger than the one before; n names the drawing (the letters shake)
        function lettering(ctx, text, x, y, size, rot, fill, n, pop) {
            var u = size / 7.3, sw = 1.3, adv = 2.1, total = -adv, i;
            for (i = 0; i < text.length; i++) total += (GLYPH[text[i]] || GLYPH[" "])[0] + adv;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(rot);
            ctx.scale(u * pop, u * pop);
            ctx.lineCap = "square";
            ctx.lineJoin = "miter";
            ctx.miterLimit = 2;
            // a hard shadow, the ink round the letters, their colour, a shine
            [[C0.ink, sw + 0.75, 0.55], [C0.ink, sw + 0.75, 0], [fill, sw, 0], ["#ffffff", 0.28, -0.3]].forEach(function (ps) {
                var cx = -total / 2;
                ctx.strokeStyle = ps[0];
                ctx.lineWidth = ps[1];
                for (i = 0; i < text.length; i++) {
                    var gl = GLYPH[text[i]] || GLYPH[" "], h = hash3(i, n, 7.7, 1.3), g = 0.92 + 0.16 * i / text.length;
                    ctx.save();
                    ctx.translate(cx + gl[0] / 2 + ps[2], (h[1] - 0.5) * 0.9 + ps[2]);
                    ctx.rotate((h[0] - 0.5) * 0.18);
                    ctx.scale(g, g);
                    ctx.beginPath();
                    gl.slice(1).forEach(function (st) {
                        // slanted by hand: Qt's transform() would slant against the canvas origin
                        ctx.moveTo(st[0][0] - gl[0] / 2 - 0.2 * (st[0][1] - 3), st[0][1] - 3);
                        for (var j = 1; j < st.length; j++) ctx.lineTo(st[j][0] - gl[0] / 2 - 0.2 * (st[j][1] - 3), st[j][1] - 3);
                    });
                    ctx.stroke();
                    ctx.restore();
                    cx += gl[0] + adv;
                }
            });
            ctx.restore();
        }
        // A bubble: its middle at x, y (sheet pixels) and where its tail points; think: a
        // thought, a cloud with small rounds for a tail
        function bubble(ctx, text, x, y, tail, think, pop) {
            ctx.save();
            ctx.translate(x, y);
            ctx.scale(pop, pop);
            ctx.font = "italic bold 14px sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "alphabetic";
            var rx = ctx.measureText(text).width / 2 + 12, ry = 13, tx = (tail[0] - x) / pop, ty = (tail[1] - y) / pop;
            var a0 = Math.atan2(ty / ry, tx / rx), pts = [], i, a;
            if (think) {
                var lobes = [];
                for (i = 0; i < 10; i++) { a = i / 10 * 2 * PI; lobes.push(circle((rx - 5) * Math.cos(a), (ry - 4) * Math.sin(a), 7.5 + (i & 1))); }
                [0.45, 0.75].forEach(function (q, j) { lobes.push(circle(rx * Math.cos(a0) + (tx - rx * Math.cos(a0)) * q, ry * Math.sin(a0) + (ty - ry * Math.sin(a0)) * q, 4.2 - 1.6 * j)); });
                lobes.forEach(function (l) { poly(ctx, l, null, true, 3.4); });
                lobes.forEach(function (l) { poly(ctx, l, "#ffffff", false); });
                poly(ctx, ellipse([0, 0], [1, 0], rx - 4, ry - 3), "#ffffff", false);
            } else {
                for (i = 0; i <= 28; i++) { a = a0 + 0.3 + (2 * PI - 0.6) * i / 28; pts.push([rx * Math.cos(a), ry * Math.sin(a)]); }
                pts.push([tx, ty]);
                poly(ctx, pts, "#ffffff", true, 1.8);
            }
            ctx.fillStyle = C0.ink;
            ctx.fillText(text, 0, 4.3);
            ctx.restore();
        }
        // The page behind a held moment: rays from c, dots that grow away from it and a blast
        // behind him, R wide; n names the drawing (the rays shake)
        function burst(ctx, pts, c, R, k, col, n, grow) {
            var i, a, hw, h, sp = [];
            poly(ctx, pts, col[0], false);
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(pts[0][0], pts[0][1]);
            pts.forEach(function (p) { ctx.lineTo(p[0], p[1]); });
            ctx.closePath();
            ctx.clip();
            ctx.beginPath();
            for (i = 0; i < 16; i++) {
                h = hash3(i, n, 6.1, 3.3); a = (i + 0.6 * h[0]) / 16 * 2 * PI; hw = 0.035 + 0.075 * h[1];
                ctx.moveTo(c[0], c[1]);
                ctx.lineTo(c[0] + 9 * R * Math.cos(a - hw), c[1] + 9 * R * Math.sin(a - hw));
                ctx.lineTo(c[0] + 9 * R * Math.cos(a + hw), c[1] + 9 * R * Math.sin(a + hw));
                ctx.closePath();
            }
            ctx.fillStyle = col[1];
            ctx.fill();
            dots(ctx, pts, c, 8 * k, 3.6 * k, col[2], function (x, y) { return clamp((Math.hypot(x - c[0], y - c[1]) / R - 0.9) / 1.2, 0, 1); });
            for (i = 0; i < 28; i++) {
                h = hash3(i, 2.2, 9.9, 5.5); a = i / 28 * 2 * PI;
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

        var seen = { key: null };
        // st: pose (a function of the time), th (the held time of the drawing on screen), dt (how
        // long a drawing is held), t (the action's time), scene (true in the swap), fz and u (the
        // moment held and the seconds into it), mo (a move's own moment held, outside the swap), key
        // (names the drawing), boil, seed
        function comicPaint(ctx, w, h, sw, sh, st) {
            try { comicFrame(ctx, w, h, sw, sh, st); } finally { MONO = null; C = C0; ctx.globalAlpha = 1; }
        }
        function comicFrame(ctx, w, h, sw, sh, st) {
            var k = Math.min(w / sw, h / sh), t = st.t, scene = st.scene, cam = scene ? track(K.cam, t) : null;
            // a moment held: un counts its drawings
            var mo = st.mo || (scene && st.fz >= 0 ? MOMENTS[st.fz] : null), held = st.u || 0, un = Math.floor(held * 12 + 1e-6);
            // the drawing, the same a little earlier (the plates and the ghosts), and the one before
            if (seen.key !== st.key)
                seen = { key: st.key, main: st.pose(st.th), late: [st.pose(st.th - st.dt / 3), st.pose(st.th - st.dt * 2 / 3)], plate: st.pose(st.th - st.dt / 6), old: st.pose(st.th - st.dt), smear: null, speed: 0 };
            var m = seen, main = m.main;
            [main, m.late[0], m.late[1], m.plate, m.old].forEach(function (o) {
                if (cam) o.cam = cam;
                frame(o, w, h, sw, sh);
                o.boil = st.boil;
                o.seed = st.seed;
            });
            if (!m.smear) {
                // a hand that went far since the last drawing leaves a smear along its way
                var tips = [m.old, m.late[1], m.late[0], main].map(function (o) { o.probe = true; var r = draw(ctx, o); o.probe = false; return r; });
                m.smear = {};
                [1, -1].forEach(function (sx) {
                    var p = tips.map(function (q) { return q[sx]; });
                    if (dist3(p[0], p[1]) + dist3(p[1], p[2]) + dist3(p[2], p[3]) > 0.2) m.smear[sx] = p.slice(1, 3);
                });
                // how far the body went since the last drawing
                var x0 = bodyXf(m.old), x1 = bodyXf(main), top = [0, LEG + H, D / 2];
                m.speed = Math.max(dist3(x0.pt(COM), x1.pt(COM)), dist3(x0.pt(top), x1.pt(top)));
            }
            // The plates. With the power out they are as far apart as ever. Elsewhere they show
            // on a big move alone, half as far, half as late and half transparent
            var dark = scene && t >= T_DIE - 0.02 && t < 8.34, foc = scene ? track(FOCUS, t) : 0;
            var a = (dark ? 0.7 + 2.6 * foc + Math.min(2.2, 9 * m.speed) : 1.3 * foc + 1.1 * sstep((m.speed - 0.05) / 0.15)) * k;
            // in a held moment the plates click into register when the close-ups come in (it also
            // keeps the paint to three figures)
            var settled = !!(mo && mo.insets && un >= mo.insets[0].at);
            var ab = a > 0.3 * k && !settled ? [a, a * 0.35] : null, abA = dark ? 1 : 0.55;
            // a fast hand alone: its ghost arms, in register
            var pl = settled ? null : ab || (m.smear[1] || m.smear[-1] ? [0, 0] : null);
            main.comic = true;
            main.ab = ab;
            main.abA = abA;
            main.smear = m.smear;
            var X0 = (w - sw * k) / 2, Y0 = (h - sh * k) / 2;
            var SP = function (p) { return [X0 + p[0] * k, Y0 + p[1] * k]; };
            // o drawn dx, dy away, flat in col if one is given
            var moved = function (o, dx, dy, col) {
                var x = o.ox, y = o.oy;
                o.ox += dx; o.oy += dy; MONO = col || null;
                draw(ctx, o);
                o.ox = x; o.oy = y; MONO = null;
            };
            var stack = function () {
                if (pl) {
                    ctx.globalAlpha = abA;
                    moved(dark ? m.late[1] : m.late[0], pl[0], pl[1], CA_C);
                    moved(dark ? m.late[0] : m.plate, -pl[0], -pl[1], CA_R);
                    ctx.globalAlpha = 1;
                }
                // a fast hand: the arm once more in his own colours, a third of a drawing back
                [1, -1].forEach(function (sx) { if (m.smear[sx]) { m.late[0].armOnly = sx; draw(ctx, m.late[0]); m.late[0].armOnly = 0; } });
                moved(main, 0, 0);
            };
            // a thing that pops in at its drawing: small, too big, then its size
            var pop = function (at) { return un < at ? 0 : un < at + 1 ? 0.78 : un < at + 2 ? 1.1 : 1; };
            // panels and boxes come and go with the drawings, on twos
            var tq = Math.floor(t * 12 + 1e-6) / 12;
            var cut = scene && tq >= T_DIE && tq < IMPACT, page = !!(mo && mo.bg);
            var g = scene ? glitchAt(t, held) : null;

            if (cut)
                [[CUT_A, tq < T_DIE + 0.2 ? "#ff3355" : "#3b1a6b", tq < T_DIE + 0.2 ? "#ff7a45" : "#5a2a9c"], [CUT_B, "#191330", "#2c2152"]].forEach(function (b) {
                    var pts = b[0].map(SP);
                    poly(ctx, pts, b[1], false);
                    dots(ctx, pts, pts[0], 7 * k, 3.1 * k, b[2], function (x, y) { return clamp((y - Y0) / (sh * k) * 1.4 - 0.2, 0, 1); });
                });
            if (page)
                // the blast bursts out over the first drawings; the rays shake now and then
                burst(ctx, PAGE.map(SP), view(main).p(bodyXf(main).pt(COM)), 0.62 * main.s, k, mo.bg, Math.floor(un / 3), un < 1 ? 0.6 : un < 2 ? 1.15 : 1);

            if (!g)
                stack();
            else if (g.amp >= 1 && g.h > 0.8) {
                // one frame as a flat shape between its plates, far apart
                moved(main, 7 * k, 2 * k, CA_C);
                moved(main, -7 * k, -2 * k, CA_R);
                moved(main, 0, 0, C.screen);
            } else {
                // horizontal bands: some stay, some slide one way in the other palette, some the other way as bare plates
                var rows = [[], [], []], y = 0, i = 0, hs = hash3(g.n, 8.8, 4.1, 6.6);
                while (y < h) {
                    var hb = hash3(g.n, i++, 2.2, 9.1), bh = (0.03 + 0.13 * hb[0]) * h;
                    rows[hb[1] < 0.5 ? 0 : hb[1] < 0.78 ? 1 : 2].push([y, bh]);
                    y += bh;
                }
                var d1 = (5 + 13 * hs[0]) * k * g.amp, d2 = -(4 + 10 * hs[1]) * k * g.amp;
                var band = function (rw, fn) {
                    if (!rw.length) return;
                    ctx.save();
                    ctx.beginPath();
                    rw.forEach(function (r) { ctx.rect(0, r[0], w, r[1]); });
                    ctx.clip();
                    fn();
                    ctx.restore();
                };
                band(rows[0], function () { moved(main, 0, 0); });
                band(rows[1], function () { if (g.h > 0.3) C = ALT; moved(main, d1, 0); C = C0; });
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
                ctx.moveTo(-10, -10); ctx.lineTo(w + 10, -10); ctx.lineTo(w + 10, h + 10); ctx.lineTo(-10, h + 10); ctx.closePath();
                (cut ? [CUT_A, CUT_B] : [PAGE]).forEach(function (p) {
                    // the other way round, so each panel is a hole in the path
                    var q = p.map(SP).reverse();
                    ctx.moveTo(q[0][0], q[0][1]);
                    q.forEach(function (r) { ctx.lineTo(r[0], r[1]); });
                    ctx.closePath();
                });
                ctx.fillStyle = "#000000";
                ctx.fill();
                ctx.restore();
                (cut ? [CUT_A, CUT_B] : [PAGE]).forEach(function (p) { poly(ctx, p.map(SP), null, true, 2.4 * k); });
            }
            if (mo && mo.insets)
                mo.insets.forEach(function (ins) {
                    // a close-up panel over the page: its own camera on the held drawing
                    var sc = pop(ins.at), c = [0, 0];
                    if (!sc) return;
                    ins.poly.forEach(function (p) { c[0] += p[0] / ins.poly.length; c[1] += p[1] / ins.poly.length; });
                    var ip = ins.poly.map(function (p) { return SP([c[0] + (p[0] - c[0]) * sc, c[1] + (p[1] - c[1]) * sc]); });
                    var path = function (q) { q.moveTo(ip[0][0], ip[0][1]); ip.forEach(function (p) { q.lineTo(p[0], p[1]); }); q.closePath(); };
                    ctx.save();
                    ctx.globalCompositeOperation = "destination-out";
                    stroke(ctx, path, 9 * k, "#000000");
                    ctx.restore();
                    poly(ctx, ip, ins.bg[0], false);
                    dots(ctx, ip, ip[0], 6 * k, 2.8 * k, ins.bg[1], function (x, y) { return clamp((y - ip[0][1]) / (ip[2][1] - ip[0][1]), 0, 1); });
                    ctx.save();
                    ctx.beginPath();
                    path(ctx);
                    ctx.clip();
                    var zo = Object.assign({}, main), cm = ins.face ? aim(bodyXf(main).dir(ins.face), ins.turn || 0, ins.tilt || 0) : ins.cam || [main.yaw, main.pitch], cp = SP(c);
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
            if (scene && t >= 0.75 && t < 1.125) sense(ctx, main, (t - 0.75) / 0.375, Math.floor(t * 24 + 1e-6), [1.2 * k, 0.4 * k]);
            // what is written, in sheet pixels
            ctx.save();
            ctx.translate(X0, Y0);
            ctx.scale(k, k);
            if (scene) CAPS.forEach(function (c) {
                if (tq < c[0] || tq >= c[1]) return;
                // it pops in over three drawings
                var n = Math.floor((t - c[0]) * 12 + 1e-6);
                caption(ctx, c[2], c[3], c[4], c[5], n < 1 ? 0.75 : n < 2 ? 1.1 : 1, c[6]);
            });
            // the power dies: the word shakes at each drawing, and he has a thought while the action waits
            if (cut) lettering(ctx, "BZZT", 64, 92, 36, -0.16, "#fff27a", Math.floor((t + held) * 12 + 1e-6), tq < T_DIE + 0.08 ? 0.8 : 1);
            if (scene && t >= MOMENTS[2].t && tq < 6.58) bubble(ctx, "OOPS…", 268, 25, [246, 58], true, st.fz === 2 && un < 1 ? 0.8 : 1);
            if (mo && mo.word) lettering(ctx, mo.word[0], mo.word[1], mo.word[2], mo.word[3], mo.word[4], mo.word[5], Math.floor(un / 3), un < 1 ? 0.7 : un < 2 ? 1.14 : 1);
            if (mo && mo.say && pop(mo.say[0])) bubble(ctx, mo.say[1], mo.say[2], mo.say[3], mo.say[4], false, pop(mo.say[0]));
            ctx.restore();
        }

        return { "draw": draw, "frame": frame, "sceneAt": sceneAt, "home": HOME, "swapLength": SWAP_LENGTH, "comicLength": COMIC_LENGTH, "comicTime": comicTime, "comicPaint": comicPaint, "ones": ONES, "touch": TOUCH,
                 "track": track, "step": step, "lowest": lowest, "centre": LEG + H / 2,
                 // just off his back's bottom while he shows it (fart), in the world
                 "rear": [HOME[0], LEG + 0.16, HOME[2] + D / 2 + 0.12] };
    })()

    function redraw() {
        canvas.requestPaint();
    }

    function play(name) {
        startPose = scene ? null : poseAt(comic ? held(t) : t);
        scene = name;
        sceneT = 0;
    }

    Component.onCompleted: {
        controller?.setPowerMenuContentWidth(sheetWidth);
        controller?.setDestinationContentHeight("powermenu", sheetHeight);
        controller?.markVisualsReady("powermenu");
    }
    Component.onDestruction: controller?.setVisualsReady("powermenu", false)

    function smooth(u) {
        return u * u * (3 - 2 * u);
    }
    // Overshoots past 1, then settles
    function backOut(u) {
        const v = u - 1;
        return 1 + 2.70158 * v * v * v + 1.70158 * v * v;
    }

    // The chat sets these: the mouth moves while he answers, he dances on the spot while he works.
    // Both false leave the idle exactly as it was
    property bool talking: false
    property bool dancing: false

    function poseAt(t) {
        const o = idleAt(t);
        if (dancing) {
            const k = 2 * Math.PI * t / 1.2;
            o.turn += 0.22 * Math.sin(k);
            o.bob += 0.018 * Math.abs(Math.sin(k));
            o.armL = { "a": 1.5 + 0.45 * Math.sin(k), "bend": 0.35 * Math.sin(k - 0.8) };
            o.armR = { "a": 1.5 - 0.45 * Math.sin(k), "bend": -0.35 * Math.sin(k - 0.8) };
            o.screen.eyes = "happy";
        }
        if (talking)
            o.screen.mouth = Math.floor(t * 7) % 2 ? "open" : "smile";
        const ax = actX();
        if (ax < actLen) {
            const u = ax / actLen, k = 2 * Math.PI * u;
            if (act === "spin")
                o.turn += 2 * Math.PI * smooth(u);
            else if (act === "jump")
                o.bob += 0.14 * Math.abs(Math.sin(2 * k));
            else if (act === "dance") {
                o.turn += 0.3 * Math.sin(3 * k);
                o.bob += 0.025 * Math.abs(Math.sin(3 * k));
                o.armL = { "a": 1.5 + 0.5 * Math.sin(3 * k), "bend": 0.35 * Math.sin(3 * k - 0.8) };
                o.armR = { "a": 1.5 - 0.5 * Math.sin(3 * k), "bend": -0.35 * Math.sin(3 * k - 0.8) };
            } else if (act === "wave")
                o.armR = { "a": 2.7 + 0.35 * Math.sin(4 * k), "bend": 0.5 };
            else if (act === "nod")
                o.camTilt = (o.camTilt || 0) + 0.12 * Math.sin(2 * k);
            else if (act === "shake")
                o.turn += 0.3 * Math.sin(3 * k) * (1 - u);
            if (actMood)
                Object.assign(o.screen, moods[actMood] || {});
            if (actKeys)
                keyPose(o, ax);
            if (act === "hey")
                o.screen = { "hey": ax < 0.55 ? 0 : ax < 1.3 ? 1 : 2 };
            else if (act === "fart")
                o.fx = fartCloud(ax);
            else if (act === "fall" && fallKind === "dizzy")
                o.fx = dizzyStars(ax);
            else if (act === "fall" && fallKind === "head" && ax > 0.5 && ax < 1.45) {
                // upside down, the legs kick in turn, fading in and out so nothing pops
                const k = (ax - 0.5) * 2 * Math.PI * 2.6, env = Math.sin(Math.PI * (ax - 0.5) / 0.95);
                o.legsL = 0.6 * env * (0.5 + 0.5 * Math.sin(k));
                o.legsR = 0.6 * env * (0.5 + 0.5 * Math.sin(k + Math.PI));
            }
        }
        o.turn += restTurn + yawOff;
        o.camTilt = (o.camTilt || 0) + pitchOff;
        if (pressed && (grab.pressed || clock < pressUntil))
            o.press = pressed;
        if (reaction && clock < reactUntil)
            Object.assign(o.screen, reaction);
        return o;
    }

    // Something Bmo does when asked (the bmo_act tool): a move, and a face, for a moment
    property string act: ""
    property string actMood: ""
    property real actFrom: 0
    property real actLen: 0
    readonly property var actLengths: ({ "spin": 1.6, "jump": 1.2, "dance": 3.0, "wave": 1.6, "nod": 1.2, "shake": 1.2, "": 1.5 })
    readonly property var moods: ({
        "happy": { "eyes": "happy", "mouth": "open" },
        "surprised": { "eyes": "wide", "mouth": "o" },
        "tired": { "eyes": "half", "mouth": "flat" },
        "content": { "eyes": "closed", "mouth": "smile" },
        "wink": { "wink": true, "mouth": "smile" },
        "embarrassed": { "eyes": "half", "mouth": "flat", "look": [0.035, -0.015] },
        "dizzy": { "eyes": "closed", "mouth": "o" },
        "proud": { "eyes": "closed", "mouth": "open" }
    })
    function doAct(move, mood, keys) {
        // keys of his own win over a named move
        const own = tracksOf(keys);
        act = own ? "keys" : move || "";
        actMood = mood || "";
        actFrom = clock;
        actKeys = own || tracksOf(keyMoves[act]);
        actLen = actKeys ? actKeys.len : actLengths[act] ?? 1.5;
        actHold = comic ? actMoments[act] ?? (own ? keyMoment(keys) : null) ?? (actMood === "surprised" ? actMoments.surprised : null) : null;
    }
    // Spider-Verse: a move made of keys gets its freeze frame too, at the key that turns him the
    // most (a flip, a cartwheel) or lifts him the highest; small moves get none
    function keyMoment(keys) {
        let best = null, score = 0;
        for (const k of keys) {
            const f = Math.abs(+k.flip || 0), r = Math.abs(+k.roll || 0), l = +k.lift || 0;
            const s = Math.max(f, r, l * 6);
            if (s > score) {
                score = s;
                best = f >= r && f >= l * 6 ? "frontflip" : r >= l * 6 ? "cartwheel" : "jump";
                best = Object.assign({}, actMoments[best], { "at": Math.max(0.1, +k.t || 0) });
            }
        }
        return score >= 2 ? best : null;
    }
    // Spider-Verse: a big move is held a moment at its peak as a freeze frame with its word (at:
    // seconds into the move, len: the hold, bg and word as in the swap's moments)
    property var actHold: null
    readonly property var actMoments: ({
        "backflip": { "at": 0.75, "len": 0.8, "bg": ["#ff5fae", "#f0328c", "#c9207a", "#ffe9f4"], "word": ["FLIP !", 160, 318, 48, -0.06, "#ffe23d"] },
        "frontflip": { "at": 0.75, "len": 0.8, "bg": ["#2a33b8", "#3d55e0", "#22d4e8", "#fffbe6"], "word": ["FLIP !", 160, 318, 48, 0.06, "#ff2e6e"] },
        "cartwheel": { "at": 0.8, "len": 0.8, "bg": ["#ffd23f", "#ffab1f", "#ff7a2a", "#fff7cf"], "word": ["WHOOSH !", 160, 318, 36, -0.06, "#22e0ee"] },
        "celebrate": { "at": 1.05, "len": 0.8, "bg": ["#ff5fae", "#f0328c", "#c9207a", "#ffe9f4"], "word": ["YAY !", 160, 318, 52, -0.08, "#ffe23d"] },
        "jump": { "at": 0.15, "len": 0.6, "bg": ["#2a33b8", "#3d55e0", "#22d4e8", "#fffbe6"], "word": ["BOING !", 160, 318, 46, -0.07, "#ffe23d"] },
        // the mouth opens on "hey": the page turns pink and HEY ! bursts out
        "hey": { "at": 1.35, "len": 0.9, "bg": ["#ff5fae", "#f0328c", "#c9207a", "#ffe9f4"], "word": ["HEY !", 160, 318, 52, -0.07, "#ffe23d"] },
        "fart": { "at": 1.3, "len": 0.8, "bg": ["#b8f03a", "#8ad62e", "#4fae3a", "#f6ffdc"], "word": ["PFFRT !", 160, 318, 42, -0.07, "#fff27a"] },
        "surprised": { "at": 0.15, "len": 0.6, "bg": ["#3b1a6b", "#5a2a9c", "#7d47d6", "#ffd23f"], "word": ["WHOA !", 160, 318, 48, 0.06, "#fffbe6"] }
    })
    // The green cloud out of his back end: it puffs out, swells, drifts up and fades
    function fartCloud(x) {
        const u = (x - 1.1) / 1.1, r = bmo.rear;
        if (u <= 0 || u >= 1)
            return [];
        const g = smooth(Math.min(1, u * 3)), a = u < 0.5 ? 1 : 1 - (u - 0.5) / 0.5;
        return [{ "p": [r[0] + 0.1 * u, r[1] + 0.12 * u, r[2]], "size": 0.05 + 0.09 * g, "col": "#a6dd5a", "a": a, "gas": true },
                { "p": [r[0] - 0.08 - 0.06 * u, r[1] + 0.05 + 0.2 * u, r[2]], "size": 0.035 * g, "col": "#c4ea7c", "a": a }];
    }
    // Knocked over by a hard pull while he moves (a move, a dance), never at rest or in a scene
    property string fallKind: ""
    function canFall() {
        if (scene || act === "fall")
            return false;
        return dancing || (act !== "" && actX() < actLen);
    }
    // s: the side of the pull (1 his left, to the screen's right). Each fall: the hit at 0.4 s,
    // lying there, then up again; keys as bmo_act's, the end goes back to rest by itself
    function fallKeys(kind, s) {
        const P = Math.PI / 2, hit = { "sq": 0.88, "armL": 2.9, "armR": 2.9, "mood": "surprised" };
        const lie = (c, v, more) => [Object.assign({ "t": 0.4, "lift": 0 }, hit, { [c]: v }, more || {}),
                                     { "t": 0.5, "sq": 1.05, "lift": 0.03 }, { "t": 0.62, "sq": 1, "lift": 0 },
                                     Object.assign({ "t": 1.7, "lift": 0, "armL": 2.4, "armR": 2.4, "mood": "tired" }, { [c]: v }, more || {})];
        switch (kind) {
        case "back": return lie("flip", -P).concat([{ "t": 2.3, "flip": 0, "armL": 0.45, "armR": 0.45 }]);
        case "belly": return lie("flip", P).concat([{ "t": 2.3, "flip": 0, "armL": 0.45, "armR": 0.45 }]);
        case "side": return lie("roll", s * P).concat([{ "t": 2.3, "roll": 0, "armL": 0.45, "armR": 0.45 }]);
        // he rolls over once and lands on his side, then rolls up the rest of the way
        case "roll": return [{ "t": 0.25, "roll": s * 2, "lift": 0.12, "mood": "surprised" }, { "t": 0.55, "roll": s * (2 * Math.PI + P), "lift": 0, "sq": 0.9, "armL": 2.9, "armR": 2.9 },
                             { "t": 0.7, "sq": 1 }, { "t": 1.7, "roll": s * (2 * Math.PI + P), "mood": "tired" }, { "t": 2.3, "roll": s * 2 * Math.PI, "armL": 0.45, "armR": 0.45 }];
        // head first, the legs kicking in the air, then a roll forward back onto his feet
// (the legs kick one after the other: headKick in poseAt)
        case "head": return [{ "t": 0.4, "flip": Math.PI, "turn": 0.6, "lift": 0, "sq": 0.85, "armL": 2.9, "armR": 2.9, "mood": "surprised" }, { "t": 0.55, "sq": 1 },
                             { "t": 1.35, "flip": Math.PI, "turn": 0.6, "mood": "tired" }, { "t": 2.2, "flip": 2 * Math.PI, "armL": 0.45, "armR": 0.45 }];
        // on his back with a bounce, stars round his head
        case "dizzy": return [Object.assign({ "t": 0.4, "flip": -P, "lift": 0 }, hit), { "t": 0.55, "lift": 0.13, "flip": -1.3, "sq": 1.06 },
                              { "t": 0.72, "lift": 0, "flip": -P, "sq": 0.95, "mood": "dizzy" }, { "t": 0.82, "sq": 1 },
                              { "t": 2.1, "flip": -P, "armL": 2.4, "armR": 2.4, "mood": "dizzy" }, { "t": 2.7, "flip": 0, "armL": 0.45, "armR": 0.45 }];
        // on his bottom, legs out in front, like the show's sitting BMO
        // the legs swing out and back in the air (a small hop each way), never through the box or the ground
        default: return [{ "t": 0.2, "lift": 0.16, "legs": 0.15, "armL": 1.8, "armR": 1.8, "mood": "surprised" },
                         { "t": 0.32, "lift": 0.1, "legs": 1 },
                         { "t": 0.4, "lift": 0, "legs": 1, "flip": -0.12, "sq": 0.84, "armL": 1.4, "armR": 1.4 },
                         { "t": 0.52, "sq": 1.04 }, { "t": 0.64, "sq": 1 }, { "t": 1.6, "lift": 0, "legs": 1, "flip": -0.05, "armL": 0.6, "armR": 0.6, "mood": "tired" },
                         { "t": 1.72, "lift": 0, "sq": 0.9 }, { "t": 1.86, "lift": 0.16, "legs": 1, "sq": 1.06, "flip": 0 },
                         { "t": 1.98, "lift": 0.14, "legs": 0 }, { "t": 2.12, "lift": 0, "sq": 0.92 }, { "t": 2.3, "sq": 1, "armL": 0.45, "armR": 0.45 }];
        }
    }
    function fall(dx, dy, kind) {
        const kinds = ["back", "belly", "side", "roll", "head", "dizzy", "sit"];
        // the pull's way picks among the falls that go that way: sideways rolls, a pull down pitches forward
        const pool = Math.abs(dx) > Math.abs(dy) ? ["side", "roll", "back", "dizzy", "sit"] : dy > 0 ? ["belly", "head", "sit"] : ["back", "dizzy", "sit"];
        fallKind = kinds.includes(kind) ? kind : pool[Math.floor(Math.random() * pool.length)];
        // from where he is now (mid-flip, mid-dance), so the fall starts with no jump
        const cur = poseAt(t);
        const keys = [{ "t": 0.02, "flip": cur.flip || 0, "roll": cur.roll || 0, "lean": cur.lean || 0, "sq": cur.sq || 1 }].concat(fallKeys(fallKind, dx >= 0 ? 1 : -1));
        // how he gets up: the face on the last key, and what he says in the chat
        const reaction = ["vexed", "dazed", "laugh"][Math.floor(Math.random() * 3)];
        keys[keys.length - 1].mood = ({ "vexed": "embarrassed", "dazed": "tired", "laugh": "happy" })[reaction];
        doAct("", "", keys);
        act = "fall";
        actHold = comic ? { "at": 0.4, "len": 0.7, "bg": ["#ff7a2a", "#f0522c", "#c9302a", "#fff2d6"],
                            "word": [({ "roll": "CRASH !", "head": "OUCH !" })[fallKind] ?? "BONK !", 160, 318, 46, dx >= 0 ? -0.07 : 0.07, "#ffe23d"] } : null;
        fell(reaction, keys[keys.length - 1].t);
    }
    // three stars going round over his head while he lies dazed
    function dizzyStars(x) {
        if (x < 0.75 || x > 2.2)
            return [];
        const h = bmo.home, a = 1 - Math.max(0, (x - 1.9) / 0.3);
        return [0, 1, 2].map(i => {
            const k = x * 5 + i * 2.1;
            return { "p": [h[0] + 0.2 * Math.cos(k), 0.66 + 0.04 * Math.sin(k * 2), h[2] + 0.12 * Math.sin(k)], "size": 0.022, "col": "#ffe23d", "a": a };
        });
    }
    // Seconds into the act, stopped while its moment is held
    function actX() {
        const x = clock - actFrom, h = actHold;
        return !h || x < h.at ? x : Math.max(h.at, x - h.len);
    }
    // Seconds into the held moment, or -1
    function holdU() {
        const x = actHold ? clock - actFrom - actHold.at : -1;
        return x >= 0 && x < actHold.len ? x : -1;
    }

    // A move made of keyframes (bmo_act's keys, or one below): t in seconds from the start,
    // turn, flip (forward > 0), roll (his top to his left > 0) and lean in radians, lift (the
    // gap under his lowest point, in body heights), armL/armR (raise angles), mood; each
    // optional. Spinning, flipping and rolling go through his middle; the drawing blends the keys
    // and he comes back to rest (the nearest full turn) half a second after the last one
    property var actKeys: null
    readonly property var keyRanges: ({ "turn": [-12.6, 12.6], "flip": [-12.6, 12.6], "roll": [-12.6, 12.6], "lift": [0, 1.5],
                                        "lean": [-1.2, 1.2], "legs": [0, 1], "armL": [-0.5, 3.1], "armR": [-0.5, 3.1], "sq": [0.7, 1.3] })
    readonly property var keyMoves: ({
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
        // the hey face: he turns to the viewer, his head tilts a little (the face: poseAt)
        "hey": [{ "t": 0.3, "turn": -0.9 }, { "t": 0.6, "roll": 0 }, { "t": 0.9, "roll": 0.09 }, { "t": 1.9, "turn": -0.9, "roll": 0.07 }],
        "celebrate": [{ "t": 0.2, "sq": 0.82, "lift": 0, "armL": 0.3, "armR": 0.3, "mood": "happy" },
                      { "t": 0.4, "sq": 1.12, "lift": 0.15, "armL": 2.9, "armR": 2.9 },
                      { "t": 0.6, "sq": 1, "lift": 0.2, "turn": 3.14 },
                      { "t": 0.8, "lift": 0.05, "turn": 6.28 },
                      { "t": 0.9, "lift": 0, "sq": 0.82 },
                      { "t": 1.05, "sq": 1.08, "lift": 0.12, "armL": 2.5, "armR": 3.0 },
                      { "t": 1.25, "lift": 0, "sq": 0.9 },
                      { "t": 1.5, "sq": 1, "armL": 2.8, "armR": 2.6 },
                      { "t": 2.0, "armL": 2.5, "armR": 2.9 }]
    })
    // Keys to tracks for bmo.track, checked again here: a bad message never breaks the drawing.
    // At most 24 keys, t finite, increasing and at most 8 s, values clamped; null when none is left
    function tracksOf(keys) {
        if (!Array.isArray(keys))
            return null;
        const ks = [];
        let last = -1;
        for (const k of keys.slice(0, 24))
            if (k && typeof k.t === "number" && k.t >= 0 && k.t > last && k.t <= 8)
                ks.push(k), last = k.t;
        if (!ks.length)
            return null;
        const len = last + 0.5, tr = { "len": len, "mood": [[0, ""]].concat(ks.filter(k => moods[k.mood]).map(k => [k.t, k.mood])) };
        for (const c in keyRanges) {
            const r = keyRanges[c], rest = c === "sq" ? 1 : c[0] === "a" ? 0.45 : 0;
            const pts = ks.filter(k => Number.isFinite(k[c])).map(k => [k.t, Math.max(r[0], Math.min(r[1], k[c]))]);
            if (!pts.length)
                continue;
            const end = r[1] > 12 ? 2 * Math.PI * Math.round(pts[pts.length - 1][1] / (2 * Math.PI)) : rest;
            tr[c] = (pts[0][0] > 0 ? [[0, rest]] : []).concat(pts, [[len, end]]);
        }
        return tr;
    }
    // The keyed move at x seconds on the idle pose o; the lift puts his lowest point that far off the ground
    function keyPose(o, x) {
        const K = actKeys, at = (c, d) => K[c] ? bmo.track(K[c], x) : d;
        o.turn += at("turn", 0);
        o.flip = at("flip", 0);
        o.roll = at("roll", 0);
        o.lean = at("lean", 0);
        o.sq = at("sq", 1);
        o.legs = at("legs", 0);
        o.fc = bmo.centre;
        o.pv = [bmo.centre - 0.5, 0];
        if (K.armL)
            o.armL = { "a": at("armL"), "bend": 0.15 };
        if (K.armR)
            o.armR = { "a": at("armR"), "bend": 0.15 };
        Object.assign(o.screen, moods[bmo.step(K.mood, x)] || {});
        o.pos = [o.pos[0], 0, o.pos[2]];
        o.pos[1] = at("lift", 0) - bmo.lowest(o);
        // his shadow comes in and goes with the move
        o.shadow = smooth(Math.min(1, x / 0.25, (K.len - x) / 0.25));
    }

    // At rest he faces the chat on his right. A drag turns him off it (yawOff about his upright
    // axis, pitchOff his top toward the viewer or away) against a rubber band; let go, a spring takes him back
    readonly property real restTurn: 0.9
    property real yawOff: 0
    property real pitchOff: 0
    property real yawVel: 0
    property real pitchVel: 0
    // The most a pull can give: tanh never gets there, and the yaw stays short of his back's full view one way (pi - 0.45)
    readonly property real yawMax: 3.0
    readonly property real pitchMax: 0.22
    // A button held down, or just clicked, and his answer to a click
    property string pressed: ""
    property real pressUntil: 0
    property var reaction: null
    property real reactUntil: 0
    readonly property var reactions: ({
        "dpad": { "wink": true, "mouth": "open" },
        "tri": { "eyes": "wide", "mouth": "o" },
        "green": { "eyes": "happy", "mouth": "open" },
        "red": { "eyes": "wide", "mouth": "open" },
        "blue": { "eyes": "half", "mouth": "flat" },
        "pillL": { "eyes": "closed", "mouth": "smile" },
        "pillR": { "eyes": "closed", "mouth": "smile" },
        "body": { "blink": true }
    })

    // A damped spring to rest: 12 rad/s, damping ratio 0.6, so it overshoots by about a tenth
    function settle(dt) {
        if (grab.dragging)
            return;
        yawVel += (-144 * yawOff - 14.4 * yawVel) * dt;
        yawOff += yawVel * dt;
        pitchVel += (-144 * pitchOff - 14.4 * pitchVel) * dt;
        pitchOff += pitchVel * dt;
    }

    // What is under (x, y) on the last drawing: a button's id, "body" or ""
    function hit(x, y) {
        const b = bmo.touch.buttons.find(b => {
            const xs = b.pts.map(p => p[0]), ys = b.pts.map(p => p[1]);
            // the box around the button and 3 px more: the small ones are only a few pixels wide
            return x > Math.min(...xs) - 3 && x < Math.max(...xs) + 3 && y > Math.min(...ys) - 3 && y < Math.max(...ys) + 3;
        });
        if (b)
            return b.id;
        const q = bmo.touch.body;
        let inside = false;
        for (let i = 0, j = q.length - 1; i < q.length; j = i++)
            if ((q[i][1] > y) !== (q[j][1] > y) && x < q[i][0] + (q[j][0] - q[i][0]) * (y - q[i][1]) / (q[j][1] - q[i][1]))
                inside = !inside;
        return inside ? "body" : "";
    }

    // A click: the button stays down a moment, his face answers for about a second
    function poke(id) {
        pressUntil = clock + 0.15;
        reaction = reactions[id] || null;
        reactUntil = clock + (id === "body" ? 0.3 : 1.0);
    }

    // The idle at t seconds: breathing, a blink now and then, a wave every 8 s
    function idleAt(t) {
        const beat = 2 * Math.PI * t / 1.6;
        const o = {
            "pos": bmo.home,
            "turn": 0.1 * Math.sin(2 * Math.PI * t / 7),
            "bob": 0.006 * Math.sin(beat),
            // the arms follow the breath a little late
            "armL": { "a": 0.45 + 0.05 * Math.sin(beat - 0.9), "bend": 0.08 * Math.sin(beat - 1.4) },
            "armR": { "a": 0.45 + 0.05 * Math.sin(beat - 0.6), "bend": 0.08 * Math.sin(beat - 1.1) },
            "blink": t % 3.7 < 0.17,
            "screen": { "mouth": "smile" }
        };
        const w = t % 8 - 2;
        if (w < 0 || w >= 2.9)
            return o;
        let a = 0.45, bend = 0, tilt = 0;
        if (w < 0.25) {
            // anticipation: the arm and the body dip first
            a = 0.45 - 0.15 * Math.sin(Math.PI * w / 0.25);
            o.bob -= 0.012 * Math.sin(Math.PI * w / 0.25);
        } else if (w < 0.6) {
            // up with an overshoot, the forearm trailing
            const u = (w - 0.25) / 0.35;
            a = 0.3 + 2.0 * backOut(u);
            bend = -0.7 * (1 - u);
        } else if (w < 2.3) {
            // the wave: the hand swings at the wrist, the forearm follows late
            const k = 2 * Math.PI * 2.4 * (w - 0.6);
            a = 2.3 + 0.06 * Math.sin(k - 0.5);
            bend = 0.22 * Math.sin(k - 0.9);
            tilt = 0.45 * Math.sin(k);
        } else {
            // down, settling past the rest pose
            const u = (w - 2.3) / 0.6;
            a = 2.3 - 1.85 * smooth(Math.min(1, u * 1.15)) + 0.05 * Math.sin(Math.PI * u);
            bend = 0.4 * Math.sin(Math.PI * u);
        }
        o.armR = { "a": a, "bend": bend, "tilt": tilt };
        o.screen.mouth = w > 0.3 && w < 2.5 ? "open" : "smile";
        o.turn -= 0.12 * Math.sin(Math.PI * w / 2.9);
        return o;
    }

    // Drawings a second at x: poseRate, and in comic mode the swap's leap on ones (24)
    function rateAt(x) {
        return comic && poseRate > 0 && scene === "swap" && x >= bmo.ones[0] && x < bmo.ones[1] ? 24 : poseRate;
    }
    // A time held on its last drawing
    function held(x) {
        const r = rateAt(x);
        return r > 0 ? Math.floor(x * r) / r : x;
    }

    function poseNow() {
        if (scene !== "swap")
            return poseAt(held(t));
        // Bmo on held time, the camera on the real time
        const o = bmo.sceneAt(held(sceneT), startPose);
        o.cam = bmo.sceneAt(sceneT, startPose).cam;
        return o;
    }

    // Paints a second at most: the clocks run at the screen's rate, the drawing is redone at most
    // this often (a 165 Hz screen would repaint him 165 times a second for no visible gain).
    // Painting is the costly part (about half a core at 60), so the full rate is kept for motion:
    // a scene, a move, a drag, the turn back; at rest 30, and 12 in Spider-Verse, its drawing rate
    property real maxFps: 60
    function paintFps() {
        const moving = scene !== "" || grab.dragging || Math.abs(yawVel) + Math.abs(pitchVel) > 0.05
            || (act !== "" && clock - actFrom < actLen + (actHold ? actHold.len : 0) + 0.6);
        return moving ? maxFps : comic ? 12 : 30;
    }
    property real sincePaint: 0

    // The clocks run on the time that really passed, at the screen's rate
    FrameAnimation {
        running: face.visible && face.playing
        onTriggered: {
            const dt = Math.min(0.1, frameTime);
            face.clock += dt;
            face.sincePaint += dt;
            if (face.scene) {
                face.sceneT += dt;
                if (face.sceneT >= face.sceneLength) {
                    face.scene = "";
                    face.startPose = null;
                    face.t = 0;
                    // the scene ends facing front: he turns back to the chat on the spring
                    face.yawOff = -face.restTurn;
                    face.yawVel = 0;
                    face.sceneFinished();
                }
            } else {
                face.t += dt;
                face.settle(dt);
            }
            // the lines boil when the drawing changes
            face.pose = Math.floor((face.scene ? face.sceneT : face.t) * face.boilRate);
            // a little slack so a frame that lands just early still paints
            if (face.sincePaint >= 0.95 / face.paintFps()) {
                face.sincePaint = 0;
                canvas.requestPaint();
            }
        }
    }

    Canvas {
        id: canvas
        anchors.fill: parent
        // the drawing is rasterised off the UI thread, so the chat and the timeline stay smooth
        renderStrategy: Canvas.Threaded
        onPainted: face.painted()
        onPaint: {
            const t0 = Date.now();
            const ctx = getContext("2d");
            ctx.reset();
            if (face.comic) {
                const inScene = face.scene === "swap";
                // the comic scene's clock holds the action at each comic moment
                // a move's own moment holds the idle's clock too, so the drawing stays still
                const hu = inScene ? -1 : face.holdU();
                const ct = inScene ? face.bmo.comicTime(face.sceneT) : { "a": face.t - Math.max(0, hu), "fz": -1, "u": Math.max(0, hu) };
                const x = ct.a;
                const th = face.held(x);
                const from = face.startPose;
                face.bmo.comicPaint(ctx, width, height, face.sheetWidth, face.sheetHeight, {
                    "pose": inScene ? (time => face.bmo.sceneAt(time, from)) : face.poseAt,
                    "t": x, "th": th, "dt": 1 / (face.rateAt(x) || 12), "scene": inScene, "fz": ct.fz, "u": ct.u, "mo": hu >= 0 ? face.actHold : null,
                    "key": (inScene ? "s" : "i") + th + (from ? ":" + from.turn : ""),
                    // the lines boil when the drawing changes
                    "boil": face.boil, "seed": face.poseRate > 0 ? (Math.round(th * 24) + Math.floor(ct.u * 12)) % 5 : face.pose % 5
                });
            } else {
                const o = face.poseNow();
                face.bmo.frame(o, width, height, face.sheetWidth, face.sheetHeight);
                o.boil = face.boil;
                o.seed = face.pose % 5;
                face.bmo.draw(ctx, o);
            }
            face.paintMs = Date.now() - t0;
        }
    }

    // Press on him and drag to turn him; a press that hardly moves is a click
    MouseArea {
        id: grab
        property bool dragging: false
        property bool over: false
        property point from
        // the pointer's last place and time, for its speed
        property point last
        property real lastAt: 0
        // where the rubber band stood at the press, so a grab mid-spring does not jump
        property real yaw0: 0
        property real pitch0: 0

        function atanh(x) {
            x = Math.max(-0.999, Math.min(0.999, x));
            return 0.5 * Math.log((1 + x) / (1 - x));
        }

        anchors.fill: parent
        enabled: !face.scene
        hoverEnabled: true
        cursorShape: dragging ? Qt.ClosedHandCursor : over ? Qt.OpenHandCursor : Qt.ArrowCursor
        onPressed: mouse => {
            const id = face.hit(mouse.x, mouse.y);
            if (!id) {
                mouse.accepted = false;
                return;
            }
            from = Qt.point(mouse.x, mouse.y);
            last = from;
            lastAt = Date.now();
            yaw0 = atanh(face.yawOff / face.yawMax);
            pitch0 = atanh(face.pitchOff / face.pitchMax);
            face.pressed = id === "body" ? "" : id;
        }
        onPositionChanged: mouse => {
            over = !!face.hit(mouse.x, mouse.y);
            if (!pressed)
                return;
            const dx = mouse.x - from.x, dy = mouse.y - from.y;
            if (!dragging && Math.hypot(dx, dy) < 5)
                return;
            // a hard pull while he moves knocks him over, toward the pull
            const now = Date.now(), dt = Math.max(1, now - lastAt), sp = Math.hypot(mouse.x - last.x, mouse.y - last.y) / dt * 1000;
            last = Qt.point(mouse.x, mouse.y);
            lastAt = now;
            if (face.canFall() && Math.hypot(dx, dy) > 40 && sp > 900) {
                dragging = false;
                face.pressed = "";
                face.fall(dx, dy);
                return;
            }
            dragging = true;
            face.pressed = "";
            // the rubber band: the further the pull, the less he gives
            face.yawOff = face.yawMax * Math.tanh(yaw0 + dx / 450);
            face.pitchOff = face.pitchMax * Math.tanh(pitch0 + dy / 160);
            face.yawVel = 0;
            face.pitchVel = 0;
        }
        onReleased: mouse => {
            if (!dragging)
                face.poke(face.hit(mouse.x, mouse.y) || "body");
            dragging = false;
        }
        onCanceled: {
            dragging = false;
            face.pressed = "";
        }
    }
}

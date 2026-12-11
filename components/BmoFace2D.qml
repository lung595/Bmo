import QtQuick

// The open Island's face, drawn like the show in 2D: flat fills, black ink,
// poses held on twos. The box is projected, so it turns in volume, never like a card.
Item {
    id: face

    // The Island's controller, told the size of the sheet; null in a preview
    property var controller: null
    // Poses per second: 12 holds each pose two frames, like the show; a scene runs at 24
    property int poseRate: scene ? 24 : 12
    // Line wobble in pixels at each pose
    property real boil: 0.5
    // Seconds of the idle loop, advanced one pose at a time
    property real t: 0
    property int pose: 0
    // The scene playing ("swap"), its clock, and the pass shown: blocking holds each key pose
    property string scene: ""
    property real sceneT: 0
    property bool blocking: true
    // false freezes the clocks (previews and video frames set t or sceneT themselves)
    property bool playing: true

    readonly property int sheetWidth: 320
    readonly property int sheetHeight: 360
    implicitWidth: sheetWidth
    implicitHeight: sheetHeight

    signal sceneFinished()
    // after each paint, for video frames
    signal painted()

    // The drawing, kept in this file rather than an imported .js: QML caches an import
    // by URL, and the daemon reloads this file with a fresh query at each opening
    readonly property var bmo: (function () {
        // Bmo drawn like the show, in 2D: flat fills, black ink, round caps.
        // draw(ctx, o) takes a pose: ox, oy, s (canvas origin and pixels per unit), yaw, pitch
        // (camera); pos, turn, lean, pivot, sq, bob (body); armL/armR, legL/legR; screen;
        // hatch; props; fx; boil and seed. The box is a real rounded box seen in
        // orthographic projection, so it turns in volume, never like a card.

        // ARM_Y: the arm sockets, at the middle of the O, this high above the box's bottom
        var W = 0.667, H = 1.0, D = 0.5, LEG = 0.22, ARM_Y = 0.17, RND = 0.035, KEY_RAISE = 0.018;
        var C = { ink: "#1c1c1c", top: "#7fdcc2", front: "#64c4a7", side: "#4fa58c", back: "#58aa8f",
                  screen: "#d3f6d8", screenOff: "#1b3631", limb: "#5aa0ad", dpad: "#f6d824", tri: "#33d3e3",
                  green: "#2fe244", red: "#eb2160", blue: "#2a33b8", slot: "#103d2e", letter: "#14231d",
                  mouth: "#1f7a52", vent: "#0f3a2c", hole: "#113328", batt: "#262a4d", copper: "#d38c4c",
                  silver: "#c5cbce", star: "#ffe34d", spark: "#fff7a8", noise: "#eef7f0" };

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
                facing: function (n) { return rv(n)[2] > 0.001; }
            };
        }

        // The body: squash and stretch (sq), lean about a line along x at height 0 and
        // depth pivot (the back by default, so a fall lands on the back), turn about y, then pos
        function bodyXf(o) {
            var sq = o.sq || 1, k = 1 / Math.sqrt(sq), lean = o.lean || 0, turn = o.turn || 0;
            var P = o.pos || [0, 0, 0], pz = o.pivot === undefined ? -D / 2 : o.pivot;
            var cl = Math.cos(lean), sl = Math.sin(lean), ct = Math.cos(turn), st = Math.sin(turn);
            var r = function (v, z0) {
                var y1 = v[1] * cl - (v[2] - z0) * sl, z1 = v[1] * sl + (v[2] - z0) * cl + z0;
                return [v[0] * ct + z1 * st, y1, -v[0] * st + z1 * ct];
            };
            return {
                pt: function (q) { var w = r([q[0] * k, q[1] * sq, q[2] * k], pz); return [P[0] + w[0], P[1] + w[1], P[2] + w[2]]; },
                dir: function (n) { return r(n, 0); }
            };
        }

        function poly(ctx, pts, fill, ink, lw) {
            ctx.beginPath();
            ctx.moveTo(pts[0][0], pts[0][1]);
            for (var i = 1; i < pts.length; i++)
                ctx.lineTo(pts[i][0], pts[i][1]);
            ctx.closePath();
            if (fill) { ctx.fillStyle = fill; ctx.fill(); }
            if (ink) { ctx.strokeStyle = C.ink; ctx.lineWidth = lw; ctx.lineJoin = "round"; ctx.stroke(); }
        }
        function stroke(ctx, path, width, color, cap) {
            ctx.lineCap = cap || "round"; ctx.lineJoin = "round"; ctx.lineWidth = width; ctx.strokeStyle = color;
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

        function fxDraw(ctx, v, s, ink, f) {
            var c = v.p(f.p);
            if (f.kind === "speed") {
                // three short lines trailing behind a moving thing
                var d = norm(sub(v.p(a3(f.p, f.dir)), c)), n = [-d[1], d[0]];
                for (var i = -1; i <= 1; i++) {
                    var st = add(sub(c, mul(d, s * 0.08 + Math.abs(i) * s * 0.02)), mul(n, i * s * 0.035));
                    line(ctx, st, sub(st, mul(d, s * (0.1 - Math.abs(i) * 0.03))), ink, C.ink);
                }
            } else if (f.kind === "stars") {
                for (var j = 0; j < 3; j++) {
                    var t = f.phase + j * 2 * Math.PI / 3, q = add(c, [Math.cos(t) * s * 0.2, Math.sin(t) * s * 0.06]), r = s * 0.035, pts = [];
                    for (var k = 0; k < 8; k++)
                        pts.push(add(q, mul([Math.cos(k * Math.PI / 4 - Math.PI / 2), Math.sin(k * Math.PI / 4 - Math.PI / 2)], k % 2 ? r * 0.42 : r)));
                    poly(ctx, pts, C.star, true, ink * 0.8);
                }
            } else if (f.kind === "spark") {
                var sp = [], R = s * 0.11 * f.size;
                for (var m = 0; m < 16; m++)
                    sp.push(add(c, mul([Math.cos(m * Math.PI / 8), Math.sin(m * Math.PI / 8)], m % 2 ? R * 0.4 : R)));
                poly(ctx, sp, C.spark, true, ink);
            } else if (f.kind === "burst") {
                // short lines around a point: a click, a snap
                for (var b = 0; b < 6; b++) {
                    var u = [Math.cos(b * Math.PI / 3 + 0.3), Math.sin(b * Math.PI / 3 + 0.3)];
                    line(ctx, add(c, mul(u, s * 0.07)), add(c, mul(u, s * 0.12)), ink, C.ink);
                }
            } else if (f.kind === "arcs") {
                // the whoosh of a quick turn
                for (var a = 0; a < 2; a++)
                    stroke(ctx, function (g) {
                        g.ellipse(c[0] - s * (0.42 + a * 0.08), c[1] - s * (0.12 + a * 0.05), s * (0.84 + a * 0.16), s * (0.24 + a * 0.1));
                    }, ink, C.ink);
            }
        }

        function draw(ctx, o) {
            var v = view(o), xf = bodyXf(o), s = o.s, ink = Math.max(1.6, s * 0.006), aw = s * 0.036;
            var B = LEG + (o.bob || 0), x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, yc = B + H / 2;
            var L = function (q) { return v.p(xf.pt(q)); };
            var up = function (n) { return v.facing(xf.dir(n)); };
            var bodyDepth = v.depth(xf.pt([0, yc, 0]));
            var sc = o.screen || {}, hatch = o.hatch || 0;

            // An arm's pose, in one of three forms: a, bend, tilt (swing in the side plane, for
            // the idle); wr and hd (wrist and hand direction in the body's frame); w and hd (the
            // same in the world, to reach something on the ground)
            function armPts(sx) {
                var q = (sx > 0 ? o.armR : o.armL) || {}, sock = [sx * W / 2, B + ARM_Y, 0], bW, c2W;
                var c1W = xf.pt([sock[0] + sx * 0.08, sock[1] + 0.01, 0.03]);
                if (q.w) {
                    bW = q.w;
                    c2W = s3(bW, m3(n3(q.hd), 0.15));
                } else if (q.wr) {
                    bW = xf.pt(q.wr);
                    c2W = xf.pt(s3(q.wr, m3(n3(q.hd), 0.15)));
                } else {
                    var a = q.a === undefined ? 0.45 : q.a, b2 = a + (q.bend || 0);
                    // a raised arm stretches like a rubber hose and swings out to the side, clear of the box
                    var reach = 0.27 + 0.14 * Math.max(0, Math.sin(a / 2) - Math.sin(0.225)), lift = Math.max(0, -Math.cos(a));
                    var wr = [sock[0] + sx * Math.sin(a) * reach, sock[1] - Math.cos(a) * reach, 0.1 - 0.16 * lift];
                    bW = xf.pt(wr);
                    c2W = xf.pt([wr[0] - sx * Math.sin(b2) * 0.15, wr[1] + Math.cos(b2) * 0.15, wr[2]]);
                }
                return { a: L(sock), c1: v.p(c1W), c2: v.p(c2W), b: v.p(bW), tilt: (q.tilt || 0) * sx };
            }
            function drawArm(sx) {
                // tilt turns the forearm's last stretch, so the hand follows the curve with no joint
                var p = armPts(sx), c2 = add(p.b, rot(sub(p.c2, p.b), p.tilt)), dir = norm(sub(p.b, c2));
                var f = function (g) { g.moveTo(p.a[0], p.a[1]); g.bezierCurveTo(p.c1[0], p.c1[1], c2[0], c2[1], p.b[0], p.b[1]); };
                // both outlines before both fills, so the hand and the arm read as one shape;
                // a flat end on the arm, a round root in the O
                poly(ctx, circle(p.a[0], p.a[1], aw / 2 + ink), C.ink, false);
                stroke(ctx, f, aw + 2 * ink, C.ink, "butt");
                hand(ctx, "ink", p.b, dir, aw, ink);
                poly(ctx, circle(p.a[0], p.a[1], aw / 2), C.limb, false);
                stroke(ctx, f, aw, C.limb, "butt");
                hand(ctx, "fill", p.b, dir, aw, ink);
            }
            // A leg like the show's: a gently bent tube down to the ankle, then a short boot of
            // a foot pointing forward, a little wider than the leg, with a round toe and heel
            function drawLeg(sx) {
                var q = (sx > 0 ? o.legR : o.legL) || [0, 0], lift = q[0], fwd = q[1], hx = sx * W / 4;
                var lw = aw * 1.05, fw = lw * 1.2, r = fw / 2 / s, ay = lift + 2 * r;
                var a = L([hx, B + 0.05, 0]), c1 = L([hx, (B + ay) / 2, fwd * 0.3 - 0.025]), c2 = L([hx, ay + 0.05, fwd]), b = L([hx, ay, fwd]);
                var heel = L([hx, lift + r, fwd - 0.012]), toe = L([hx, lift + r * 1.1, fwd + 0.095]);
                var leg = function (g) { g.moveTo(a[0], a[1]); g.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], b[0], b[1]); };
                var foot = function (g) { g.moveTo(heel[0], heel[1]); g.lineTo(toe[0], toe[1]); };
                stroke(ctx, leg, lw + 2 * ink, C.ink);
                stroke(ctx, foot, fw + 2 * ink, C.ink);
                poly(ctx, circle(toe[0], toe[1], fw * 0.62 + ink), C.ink, false);
                stroke(ctx, leg, lw, C.limb);
                stroke(ctx, foot, fw, C.limb);
                poly(ctx, circle(toe[0], toe[1], fw * 0.62), C.limb, false);
            }
            function drawProp(pr) { battery(ctx, v, s, ink, pr.p, pr.ax); }

            var props = (o.props || []).filter(function (pr) { return pr.p; });
            var behind = props.filter(function (pr) { return v.depth(pr.p) < bodyDepth; });
            var before = props.filter(function (pr) { return v.depth(pr.p) >= bodyDepth; });
            behind.forEach(drawProp);

            // Far limbs first, the box hides their roots; an arm can ask to be in front (over)
            var nearSide = up([1, 0, 0]) ? 1 : -1;
            var overOf = function (sx) { var q = (sx > 0 ? o.armR : o.armL) || {}; return q.over === undefined ? sx === nearSide : q.over; };
            if (!overOf(-nearSide)) drawArm(-nearSide);
            if (!overOf(nearSide)) drawArm(nearSide);
            drawLeg(-nearSide);
            drawLeg(nearSide);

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
            vis.forEach(function (f) {
                poly(ctx, f.pts, f.col, true, ink * 1.15);
                if (f.id === "front") front(f);
                else if (f.id === "back") back(f);
                else if (f.id === "right" || f.id === "left") side(f.id === "right" ? 1 : -1);
            });

            function front(f) {
                var F = function (pts, dz) { return pts.map(function (q) { return L(onFace(f, q[0], q[1] + 0, dz)); }); };
                // a button stands a little proud of the face: its side wall in a darker tone
                var raised = function (pts, col) {
                    var n = 4, k;
                    for (k = 0; k <= n; k++) poly(ctx, F(pts, KEY_RAISE * k / n), null, true, ink * 1.6);
                    for (k = 0; k < n; k++) poly(ctx, F(pts, KEY_RAISE * k / n), shade(col, 0.6), false);
                    poly(ctx, F(pts, KEY_RAISE), col, true, ink * 0.8);
                };
                poly(ctx, F(rrect(-0.02, 0.24, 0.46, 0.38, 0.05)), sc.off ? C.screenOff : C.screen, true, ink);
                if (sc.static) {
                    for (var i = 0; i < 9; i++) {
                        var h = hash3(i, o.seed || 0, 3.1, 7.7), y = 0.07 + 0.34 * h[0], xa = -0.23 + 0.3 * h[1];
                        stroke(ctx, function (g) { var q = F([[xa, y], [Math.min(0.19, xa + 0.06 + 0.2 * h[0] * h[1]), y]]); g.moveTo(q[0][0], q[0][1]); g.lineTo(q[1][0], q[1][1]); }, ink * 1.2, C.noise);
                    }
                } else if (!sc.off)
                    screenFace(F);
                poly(ctx, F(rrect(-0.12, -0.04, 0.3, 0.025, 0.004)), C.slot, true, ink * 0.8);
                raised(circle(0.22, -0.04, 0.018), C.blue);
                var cx0 = -0.17, cy0 = -0.16, a1 = 0.065, b1 = 0.022;
                raised([[cx0 - b1, cy0 + a1], [cx0 + b1, cy0 + a1], [cx0 + b1, cy0 + b1], [cx0 + a1, cy0 + b1], [cx0 + a1, cy0 - b1], [cx0 + b1, cy0 - b1], [cx0 + b1, cy0 - a1], [cx0 - b1, cy0 - a1], [cx0 - b1, cy0 - b1], [cx0 - a1, cy0 - b1], [cx0 - a1, cy0 + b1], [cx0 - b1, cy0 + b1]], C.dpad);
                raised([[0.06, -0.12], [0.11, -0.12], [0.085, -0.075]], C.tri);
                raised(circle(0.2, -0.14, 0.034), C.green);
                raised(circle(0.1, -0.23, 0.052), C.red);
                raised(rrect(-0.2, -0.36, 0.09, 0.026, 0.013), C.blue);
                raised(rrect(-0.07, -0.36, 0.09, 0.026, 0.013), C.blue);
            }

            // The screen's face: eyes open, wide, half (tired), closed (content); mouth smile,
            // open, o (surprised), flat
            function screenFace(F) {
                var eyes = sc.eyes || "open", mouth = sc.mouth || "smile", k, t, sm = [];
                var path = function (pts) { return function (g) { var q = F(pts); g.moveTo(q[0][0], q[0][1]); q.forEach(function (r) { g.lineTo(r[0], r[1]); }); }; };
                [-0.1, 0.06].forEach(function (ex) {
                    var pts = [];
                    if (eyes === "closed") {
                        for (k = 0; k <= 8; k++) { t = Math.PI * (1 + k / 8); pts.push([ex + 0.026 * Math.cos(t), 0.27 + 0.018 * Math.sin(t)]); }
                        stroke(ctx, path(pts), ink, C.ink);
                    } else if (eyes === "half") {
                        for (k = 0; k <= 8; k++) { t = Math.PI * (1 + k / 8); pts.push([ex + 0.016 * Math.cos(t), 0.262 + 0.014 * Math.sin(t)]); }
                        poly(ctx, F(pts), C.ink, false);
                        stroke(ctx, path([[ex - 0.026, 0.264], [ex + 0.026, 0.264]]), ink, C.ink);
                    } else if (o.blink || sc.blink)
                        stroke(ctx, path([[ex - 0.02, 0.265], [ex + 0.02, 0.265]]), ink, C.ink);
                    else if (eyes === "wide")
                        poly(ctx, F(circle(ex, 0.275, 0.019, 0.026)), C.ink, false);
                    else
                        poly(ctx, F(circle(ex, 0.27, 0.014, 0.02)), C.ink, false);
                });
                if (mouth === "open") {
                    // a D-shaped open mouth, flat on top
                    for (k = 0; k <= 12; k++) { t = Math.PI * (1 + k / 12); sm.push([-0.02 + 0.06 * Math.cos(t), 0.215 + 0.06 * Math.sin(t)]); }
                    poly(ctx, F(sm), C.mouth, true, ink);
                } else if (mouth === "o")
                    poly(ctx, F(circle(-0.02, 0.18, 0.022, 0.028)), C.mouth, true, ink);
                else if (mouth === "flat")
                    stroke(ctx, path([[-0.06, 0.19], [0.02, 0.19]]), ink, C.ink);
                else {
                    for (k = 0; k <= 10; k++) { t = Math.PI * (1.15 + 0.7 * k / 10); sm.push([-0.02 + 0.07 * Math.cos(t), 0.2 + 0.045 * Math.sin(t)]); }
                    stroke(ctx, path(sm), ink, C.ink);
                }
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

            // The back: five vents, the battery hatch (hinged at its bottom edge, 4 screws), a slot
            function back(f) {
                var Bk = function (pts, dz) { return pts.map(function (q) { return L([q[0], q[1], z0 - (dz || 0)]); }); };
                for (var i = -2; i <= 2; i++)
                    poly(ctx, Bk(rrect(i * 0.1, B + 0.81, 0.036, 0.17, 0.018)), C.vent, true, ink * 0.9);
                poly(ctx, Bk(rrect(0, B + 0.16, 0.2, 0.03, 0.012)), C.slot, true, ink * 0.8);
                var hx = 0.16, hy0 = B + 0.3, hy1 = B + 0.62;
                if (hatch > 0.02) {
                    poly(ctx, Bk(rrect(0, (hy0 + hy1) / 2, 2 * hx, hy1 - hy0, 0.02)), C.hole, true, ink);
                    line(ctx, L([-hx + 0.02, B + 0.46, z0 + 0.01]), L([hx - 0.02, B + 0.46, z0 + 0.01]), ink * 1.4, C.slot);
                    (o.props || []).forEach(function (pr) { if (pr.slot) battery(ctx, v, s, ink, xf.pt(pr.slot), xf.dir([1, 0, 0])); });
                }
                // the hatch swings out and down about its bottom edge
                var ch = Math.cos(hatch), shh = Math.sin(hatch);
                var Hp = function (pts) { return pts.map(function (q) { var dy = q[1] - hy0; return L([q[0], hy0 + dy * ch, z0 - dy * shh - 0.002]); }); };
                poly(ctx, Hp(rrect(0, (hy0 + hy1) / 2, 2 * hx, hy1 - hy0, 0.02)), hatch < Math.PI / 2 ? C.back : shade(C.back, 0.72), true, ink);
                if (hatch < Math.PI / 2)
                    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
                        poly(ctx, Hp(circle(c[0] * (hx - 0.03), (hy0 + hy1) / 2 + c[1] * ((hy1 - hy0) / 2 - 0.03), 0.011)), C.ink, false);
                    });
            }

            if (overOf(-nearSide)) drawArm(-nearSide);
            if (overOf(nearSide)) drawArm(nearSide);
            before.forEach(drawProp);
            (o.fx || []).forEach(function (f) { fxDraw(ctx, v, s, ink, f); });
        }

        // Where the near wrist lands on the canvas, for framing close-ups
        function nearWrist(o) {
            var v = view(o), xf = bodyXf(o), sx = v.facing(xf.dir([1, 0, 0])) ? 1 : -1;
            return v.p(xf.pt([sx * (W / 2 + Math.sin(0.45) * 0.27), LEG + ARM_Y - Math.cos(0.45) * 0.27, 0.1]));
        }

        // ---- The battery swap, about 7.5 s: keyed tracks, played smooth or held (blocking)
        var EASE = {
            hold: function () { return 0; },
            lin: function (u) { return u; },
            smooth: function (u) { return u * u * (3 - 2 * u); },
            "in": function (u) { return u * u; },
            out: function (u) { return 1 - (1 - u) * (1 - u); },
            back: function (u) { var w = u - 1; return 1 + 2.70158 * w * w * w + 1.70158 * w * w; }
        };
        function mix(a, b, e) {
            if (typeof a === "number") return a + (b - a) * e;
            // a state (the screen's face) switches at its key, it does not blend
            if (!Array.isArray(a)) return e < 1 ? a : b;
            return a.map(function (x, i) { return x + (b[i] - x) * e; });
        }
        // keys: [time, value, ease to the next key]; blocking holds each key until the next
        function key(keys, t, blocking, conv) {
            conv = conv || function (x) { return x; };
            if (t <= keys[0][0]) return conv(keys[0][1]);
            for (var i = 0; i < keys.length - 1; i++) {
                var a = keys[i], b = keys[i + 1];
                if (t < b[0]) {
                    var e = blocking ? 0 : EASE[a[2] || "smooth"]((t - a[0]) / (b[0] - a[0]));
                    var va = conv(a[1]), vb = conv(b[1]);
                    if (va.p) return { p: mix(va.p, vb.p, e), hd: mix(va.hd, vb.hd, e) };
                    return mix(va, vb, e);
                }
            }
            return conv(keys[keys.length - 1][1]);
        }
        var PI = Math.PI, SWAP_LENGTH = 7.5;
        // Where Bmo stands in the Island, and where he sets the new batteries down
        var HOME = [-0.05, 0, -0.3], SPOT_R = [0.55, 0.0375, -0.1], SPOT_L = [-0.65, 0.0375, -0.1];
        var IDLE_R = { p: [0.451, 0.147, 0.1], hd: [0.435, -0.9, 0] }, IDLE_L = { p: [-0.451, 0.147, 0.1], hd: [-0.435, -0.9, 0] };
        function W_(p, hd) { return { w: true, p: a3(p, [0, 0.035, 0]), hd: hd }; }
        var SWAP = {
            pos: [[0, [0, 0, 0]], [0.55, [0, 0, 0], "out"], [0.7, [0, 0, -0.08]], [1.4, [0, 0, -0.08]], [1.55, [0, 0, 0]], [1.88, [0, 0, 0], "out"],
                  [1.97, [0, 0.06, 0], "in"], [2.08, [0, 0, 0]], [3.55, [0, 0, 0]], [3.85, [0, 0, 0.06]], [5.55, [0, 0, 0.06], "out"],
                  [5.8, [0, 0.32, 0.06], "in"], [6.0, [0, 0, 0.06]], [6.4, [0, 0, 0.06]], [7.2, [0, 0, 0]]],
            turn: [[0, 0], [1.8, 0, "out"], [1.88, -0.18, "in"], [2.06, PI + 0.12], [2.18, PI], [5.6, PI], [6.0, 2 * PI]],
            lean: [[0, 0.1], [0.32, 0.1, "back"], [0.45, 0], [0.6, -0.12], [0.95, -0.12, "out"], [1.05, -0.02], [1.3, 0], [1.5, 0.18], [1.65, 0.18], [1.78, 0],
                   [2.7, 0], [2.78, -0.1], [2.9, 0.03], [3.0, 0], [3.08, -0.1], [3.2, 0.03], [3.3, 0, "hold"], [3.6, 0], [3.68, 0.05], [3.76, -0.05],
                   [3.84, 0.04], [3.9, 0, "in"], [4.2, -PI / 2, "out"], [4.28, -PI / 2 + 0.1, "in"], [4.36, -PI / 2, "hold"], [5.55, -PI / 2, "out"],
                   [5.85, 0.08], [6.0, 0], [6.15, -0.05], [6.35, 0]],
            sq: [[0, 1], [0.95, 1, "out"], [1.05, 0.9], [1.2, 1.04], [1.35, 1], [1.5, 1], [1.62, 0.92], [1.78, 1], [4.2, 1, "out"], [4.24, 0.9], [4.4, 1],
                 [5.45, 1], [5.55, 0.86, "out"], [5.7, 1.15], [5.95, 1.0, "in"], [6.0, 0.86, "out"], [6.15, 1.05], [6.3, 1]],
            bob: [[0, -0.025], [0.32, -0.025, "back"], [0.45, 0], [1.5, 0], [1.62, -0.06], [1.75, 0]],
            legR: [[0, [0, 0]], [0.58, [0, 0], "out"], [0.64, [0.07, -0.05], "in"], [0.72, [0, 0]], [3.65, [0, 0]], [3.72, [0.05, 0.03]], [3.8, [0, 0]],
                   [5.62, [0, 0]], [5.75, [0.05, 0.04]], [5.95, [0, 0]]],
            legL: [[0, [0, 0]], [0.64, [0, 0], "out"], [0.7, [0.06, -0.05], "in"], [0.78, [0, 0]], [3.72, [0, 0]], [3.8, [0.05, 0.03]], [3.88, [0, 0]],
                   [5.66, [0, 0]], [5.8, [0.05, 0.04]], [6.0, [0, 0]]],
            armR: [[0, { p: [0.4, 0.1, 0.08], hd: [0.15, -1, 0] }], [0.32, { p: [0.4, 0.1, 0.08], hd: [0.15, -1, 0] }, "back"], [0.45, IDLE_R, "out"],
                   [0.62, { p: [0.36, 1.32, 0.18], hd: [-0.1, 1, 0.1] }], [0.98, { p: [0.36, 1.36, 0.18], hd: [-0.1, 1, 0.1] }, "out"],
                   [1.05, { p: [0.33, 1.18, 0.22], hd: [-0.2, 1, 0.2] }], [1.15, { p: [0.33, 1.24, 0.22], hd: [-0.2, 1, 0.2] }],
                   [1.35, { p: [0.24, 0.75, 0.42], hd: [-0.5, 0.3, 1] }], [1.45, { p: [0.24, 0.75, 0.42], hd: [-0.5, 0.3, 1] }],
                   [1.6, W_(SPOT_R, [0.2, -1, 0])], [1.68, W_(SPOT_R, [0.2, -1, 0])], [1.8, IDLE_R], [1.95, { p: [0.7, 0.5, 0.15], hd: [1, 0.3, 0] }],
                   [2.12, IDLE_R], [2.22, { p: [0.1, 0.66, -0.34], hd: [-0.5, -0.2, -0.6] }], [2.42, { p: [0.1, 0.25, -0.62], hd: [-0.4, -0.6, -0.6] }],
                   [2.52, { p: [0.06, 0.78, -0.33], hd: [-0.3, -0.2, 1] }], [2.6, { p: [0.06, 0.76, -0.3], hd: [-0.3, 0, 1] }],
                   [2.68, { p: [0.25, 0.8, -0.6], hd: [0.3, 0.3, -1] }], [2.78, { p: [0.42, 1.45, -0.25], hd: [0.2, 1, -0.2] }],
                   [2.9, { p: [0.5, 1.1, 0.0], hd: [0.4, 0.6, 0] }], [3.1, IDLE_R], [3.4, IDLE_R, "hold"], [3.6, IDLE_R],
                   [3.68, { p: [0.55, 0.45, 0.05], hd: [1, 0.2, 0] }], [3.76, { p: [0.5, 0.2, 0.1], hd: [0.6, -0.8, 0] }],
                   [3.9, { p: [0.52, 0.3, 0.05], hd: [0.8, -0.5, 0] }, "hold"], [4.2, { p: [0.52, 0.3, 0.05], hd: [0.8, -0.5, 0] }],
                   [4.28, { p: [0.56, 0.5, 0.0], hd: [1, 0.2, 0] }], [4.4, { p: [0.52, 0.36, 0.02], hd: [1, 0, 0] }, "hold"],
                   [4.62, { p: [0.52, 0.36, 0.02], hd: [1, 0, 0] }], [4.8, W_(SPOT_L, [-0.3, -1, 0])], [4.88, W_(SPOT_L, [-0.3, -1, 0])],
                   [5.02, { p: [0.1, 0.66, -0.27], hd: [-1, 0, 0.3] }, "in"], [5.1, { p: [0.52, 0.36, 0.02], hd: [1, 0, 0] }],
                   [5.55, { p: [0.52, 0.36, 0.02], hd: [1, 0, 0] }], [5.8, { p: [0.45, 1.25, 0.1], hd: [0.2, 1, 0] }],
                   [6.0, { p: [0.55, 0.5, 0.1], hd: [0.6, -0.6, 0] }], [6.3, { p: [0.5, 0.62, 0.15], hd: [0.5, 0.3, 0.2] }],
                   [7.0, { p: [0.5, 0.62, 0.15], hd: [0.5, 0.3, 0.2] }], [7.5, IDLE_R]],
            armL: [[0, { p: [-0.4, 0.1, 0.08], hd: [-0.15, -1, 0] }], [0.32, { p: [-0.4, 0.1, 0.08], hd: [-0.15, -1, 0] }, "back"], [0.45, IDLE_L, "out"],
                   [0.66, { p: [-0.36, 1.3, 0.18], hd: [0.1, 1, 0.1] }], [1.08, { p: [-0.36, 1.36, 0.18], hd: [0.1, 1, 0.1] }, "out"],
                   [1.15, { p: [-0.33, 1.18, 0.22], hd: [0.2, 1, 0.2] }], [1.25, { p: [-0.33, 1.24, 0.22], hd: [0.2, 1, 0.2] }],
                   [1.38, { p: [-0.24, 0.75, 0.42], hd: [0.5, 0.3, 1] }], [1.45, { p: [-0.24, 0.75, 0.42], hd: [0.5, 0.3, 1] }],
                   [1.6, W_(SPOT_L, [-0.2, -1, 0])], [1.68, W_(SPOT_L, [-0.2, -1, 0])], [1.8, IDLE_L], [1.95, { p: [-0.7, 0.5, 0.15], hd: [-1, 0.3, 0] }],
                   [2.12, IDLE_L], [2.8, IDLE_L], [2.9, { p: [-0.06, 0.6, -0.33], hd: [0.3, 0, 1] }], [2.95, { p: [-0.06, 0.6, -0.3], hd: [0.3, 0, 1] }],
                   [3.02, { p: [-0.25, 0.62, -0.6], hd: [-0.3, 0.3, -1] }], [3.1, { p: [-0.42, 1.45, -0.25], hd: [-0.2, 1, -0.2] }],
                   [3.22, { p: [-0.5, 1.1, 0], hd: [-0.4, 0.6, 0] }], [3.4, IDLE_L, "hold"], [3.6, IDLE_L], [3.7, { p: [-0.55, 0.45, 0.05], hd: [-1, 0.2, 0] }],
                   [3.8, { p: [-0.5, 0.2, 0.1], hd: [-0.6, -0.8, 0] }], [3.9, { p: [-0.52, 0.3, 0.05], hd: [-0.8, -0.5, 0] }, "hold"],
                   [4.2, { p: [-0.52, 0.3, 0.05], hd: [-0.8, -0.5, 0] }], [4.28, { p: [-0.56, 0.5, 0], hd: [-1, 0.2, 0] }],
                   [4.4, { p: [-0.52, 0.36, 0.02], hd: [-1, 0, 0] }, "hold"], [4.62, { p: [-0.52, 0.36, 0.02], hd: [-1, 0, 0] }],
                   [4.8, W_(SPOT_R, [0.3, -1, 0])], [4.88, W_(SPOT_R, [0.3, -1, 0])], [5.02, { p: [-0.1, 0.66, -0.27], hd: [1, 0, 0.3] }, "in"],
                   [5.1, { p: [-0.52, 0.36, 0.02], hd: [-1, 0, 0] }], [5.55, { p: [-0.52, 0.36, 0.02], hd: [-1, 0, 0] }],
                   [5.8, { p: [-0.45, 1.25, 0.1], hd: [-0.2, 1, 0] }], [6.0, { p: [-0.55, 0.5, 0.1], hd: [-0.6, -0.6, 0] }],
                   [6.3, { p: [-0.5, 0.62, 0.15], hd: [-0.5, 0.3, 0.2] }], [7.0, { p: [-0.5, 0.62, 0.15], hd: [-0.5, 0.3, 0.2] }], [7.5, IDLE_L]],
            hatch: [[0, 0], [2.22, 0], [2.42, 1.85], [5.0, 1.85], [5.05, 0]],
            // the camera follows the fall: the scene slides up and right while he lies on the ground
            cam: [[0, [0, 0]], [3.95, [0, 0]], [4.3, [0.36, -0.62]], [5.55, [0.36, -0.62]], [5.95, [0, 0]]],
            screen: [[0, { eyes: "half", mouth: "flat" }], [0.35, { eyes: "open", mouth: "flat" }], [0.55, { eyes: "wide", mouth: "o" }],
                     [1.05, { eyes: "open", mouth: "open" }], [1.7, { eyes: "open", mouth: "smile" }], [3.4, { off: true }],
                     [5.2, { off: true, static: true }], [5.6, { eyes: "wide", mouth: "open" }], [6.2, { eyes: "closed", mouth: "smile" }],
                     [7.5, { eyes: "open", mouth: "smile" }]]
        };
        // Each battery's story: [from, mode, arg] in time order. Modes: drop (falls into a
        // hand), hand, ground (lies at a spot), slot (in the compartment), throw (flies off), gone
        var PROPS = [
            { story: [[0, "gone"], [0.55, "drop", "R"], [1.05, "hand", "R"], [1.62, "ground", SPOT_R], [4.85, "hand", "L"], [5.03, "gone"]] },
            { story: [[0, "gone"], [0.65, "drop", "L"], [1.15, "hand", "L"], [1.62, "ground", SPOT_L], [4.85, "hand", "R"], [5.03, "gone"]] },
            { story: [[0, "slot", [0, 0.76, -0.2]], [2.6, "hand", "R"], [2.76, "throw", [0.9, 3.2, 1.6]], [3.6, "gone"]] },
            { story: [[0, "slot", [0, 0.6, -0.2]], [2.94, "hand", "L"], [3.09, "throw", [-0.9, 3.0, 1.6]], [3.9, "gone"]] }
        ];

        function bodyAt(t, blocking) {
            var g = function (k) { return key(SWAP[k], t, blocking); };
            return { pos: a3(HOME, g("pos")), turn: g("turn"), lean: g("lean"), sq: g("sq"), bob: g("bob"), legR: g("legR"), legL: g("legL") };
        }
        function armAt(side, t, blocking, xf) {
            // keys in the body's frame or the world, mixed in the world at time t
            var k = key(SWAP[side === "R" ? "armR" : "armL"], t, blocking, function (q) { return q.w ? q : { p: xf.pt(q.p), hd: xf.dir(n3(q.hd)) }; });
            return { w: k.p, hd: k.hd };
        }
        function handAt(side, t, blocking) {
            var b = bodyAt(t, blocking), xf = bodyXf(b), a = armAt(side, t, blocking, xf);
            return { p: a3(a.w, m3(n3(a.hd), 0.05)), across: xf.dir([1, 0, 0]) };
        }

        function sceneAt(t, blocking) {
            var o = bodyAt(t, blocking), xf = bodyXf(o);
            o.armR = armAt("R", t, blocking, xf);
            o.armL = armAt("L", t, blocking, xf);
            // when the arms reach round to the back they are drawn over it
            if (t > 2.15 && t < 3.3) { o.armR.over = true; o.armL.over = true; }
            o.hatch = key(SWAP.hatch, t, blocking);
            o.cam = key(SWAP.cam, t, blocking);
            o.screen = key(SWAP.screen, t, true);
            o.fx = [];
            o.props = PROPS.map(function (pr) {
                var st = pr.story, i = 0;
                while (i + 1 < st.length && t >= st[i + 1][0]) i++;
                var m = st[i], t0 = m[0], next = st[i + 1] ? st[i + 1][0] : t0 + 1, u = Math.min(1, (t - t0) / (next - t0));
                if (m[1] === "gone") return {};
                if (m[1] === "slot") return { slot: m[2] };
                if (m[1] === "ground") return { p: m[2], ax: n3([0.35, 0, 1]) };
                if (m[1] === "hand") { var h = handAt(m[2], t, blocking); return { p: h.p, ax: h.across }; }
                if (m[1] === "drop") {
                    // falls from above the Island into the hand it is caught by, faster and faster
                    var hd = handAt(m[2], next, blocking), q = a3(hd.p, [0.05, 1.7 * (1 - u * u), 0]);
                    o.fx.push({ kind: "speed", p: q, dir: [0, -1, 0] });
                    return { p: q, ax: n3([Math.cos(t * 9), 0.25, Math.sin(t * 9)]) };
                }
                // throw: flies from where the hand let go, over the shoulder, spinning
                var h0 = handAt(st[i - 1][2], t0, blocking), dt = t - t0, vel = m[2];
                var p = a3(a3(h0.p, m3(vel, dt)), [0, -4.9 * dt * dt, 0]);
                o.fx.push({ kind: "speed", p: p, dir: n3(a3(vel, [0, -9.8 * dt, 0])) });
                return { p: p, ax: n3([Math.cos(t * 14), Math.sin(t * 14), 0.3]) };
            });
            if (t > 1.88 && t < 2.1) o.fx.push({ kind: "arcs", p: xf.pt([0, LEG + 0.5, 0]) });
            if (t > 4.2 && t < 4.95) o.fx.push({ kind: "stars", p: xf.pt([0, LEG + 0.75, 0.45]), phase: t * 7 });
            if (t > 5.02 && t < 5.14) o.fx.push({ kind: "burst", p: xf.pt([0, LEG + 0.46, -0.3]) });
            if (t > 5.6 && t < 5.76) o.fx.push({ kind: "spark", p: xf.pt([-0.02, LEG + 0.74, 0.3]), size: 1 - (t - 5.6) * 3 });
            return o;
        }

        return { "draw": draw, "nearWrist": nearWrist, "sceneAt": sceneAt, "home": HOME, "swapLength": SWAP_LENGTH };
    })()

    function redraw() {
        canvas.requestPaint();
    }

    function play(name) {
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

    // The idle at t seconds: breathing, a blink now and then, a wave every 8 s
    function poseAt(t) {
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

    function poseNow() {
        return scene === "swap" ? bmo.sceneAt(sceneT, blocking) : poseAt(t);
    }

    Timer {
        interval: Math.round(1000 / face.poseRate)
        running: face.visible && face.playing
        repeat: true
        onTriggered: {
            if (face.scene) {
                face.sceneT += interval / 1000;
                if (face.sceneT >= face.bmo.swapLength) {
                    face.scene = "";
                    face.t = 0;
                    face.sceneFinished();
                }
            } else {
                face.t += interval / 1000;
            }
            face.pose++;
            canvas.requestPaint();
        }
    }

    Canvas {
        id: canvas
        anchors.fill: parent
        onPainted: face.painted()
        onPaint: {
            const ctx = getContext("2d");
            ctx.reset();
            const o = face.poseNow();
            const k = Math.min(width / face.sheetWidth, height / face.sheetHeight);
            o.yaw = -0.45;
            o.pitch = 0.3;
            o.s = 190 * k;
            const cam = o.cam || [0, 0];
            o.ox = width / 2 - 17 * k + cam[0] * o.s;
            o.oy = height / 2 + 108 * k + cam[1] * o.s;
            o.boil = face.boil;
            o.seed = face.pose % 5;
            face.bmo.draw(ctx, o);
        }
    }
}

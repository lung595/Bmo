.pragma library
// Bmo drawn like the show, in 2D: flat fills, black ink, round caps.
// draw(ctx, o) takes a pose: ox, oy, s (canvas origin at the feet, pixels per
// metre-ish unit), yaw, pitch, bob, armL/armR { a, bend, tilt }, blink, mouth,
// boil and seed.
// The box is a real box seen in orthographic projection, so it turns in
// volume; the limbs are rubber-hose strokes; the details are drawn on the
// faces through the same projection.

var W = 0.667, H = 1.0, D = 0.5, LEG = 0.27;
var C = { ink: "#1c1c1c", top: "#7fdcc2", front: "#64c4a7", side: "#4fa58c", screen: "#d3f6d8",
          limb: "#5aa0ad", dpad: "#f6d824", tri: "#33d3e3", green: "#2fe244", red: "#eb2160",
          blue: "#2a33b8", slot: "#103d2e", letter: "#14231d", mouth: "#1f7a52" };

function hash3(x, y, z, s) {
    var a = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.3) * 43758.5453;
    var b = Math.sin(x * 269.5 + y * 183.3 + z * 246.1 + s * 7.9) * 43758.5453;
    return [a - Math.floor(a), b - Math.floor(b)];
}

function view(o) {
    var cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), cp = Math.cos(o.pitch), sp = Math.sin(o.pitch);
    return {
        // 3D (x right, y up, z toward the viewer) to canvas pixels
        p: function (v) {
            var x1 = v[0] * cy + v[2] * sy, z1 = -v[0] * sy + v[2] * cy;
            // boil: each point wobbles a little at each pose, the same for every shape that shares it
            var k = (o.boil || 0) * 2, h = hash3(v[0], v[1], v[2], o.seed || 0);
            return [o.ox + o.s * x1 + k * (h[0] - 0.5), o.oy - o.s * (v[1] * cp - z1 * sp) + k * (h[1] - 0.5)];
        },
        facing: function (n) {
            var z1 = -n[0] * sy + n[2] * cy;
            return n[1] * sp + z1 * cp > 0.001;
        }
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

// Quadratic/cubic helpers in screen space
function stroke(ctx, path, width, color) {
    ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = width; ctx.strokeStyle = color;
    ctx.beginPath();
    path(ctx);
    ctx.stroke();
}
function sub(a, b) { return [a[0] - b[0], a[1] - b[1]]; }
function add(a, b) { return [a[0] + b[0], a[1] + b[1]]; }
function mul(a, k) { return [a[0] * k, a[1] * k]; }
function norm(a) { var l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; }
function rot(a, t) { var c = Math.cos(t), s = Math.sin(t); return [a[0] * c - a[1] * s, a[0] * s + a[1] * c]; }

// One limb: a rubber-hose cubic from a to b, ink then fill
function limb(ctx, a, c1, c2, b, w, ink) {
    var f = function (g) { g.moveTo(a[0], a[1]); g.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], b[0], b[1]); };
    stroke(ctx, f, w + 2 * ink, C.ink);
    stroke(ctx, f, w, C.limb);
}

// The hand, as the user drew it: the arm keeps its width to the end, and the end
// splits into three short round lobes, the middle one a little longer, with two
// short lines between them. phase "ink" draws the outline, "fill" the colour and lines.
function hand(ctx, phase, w, dir, aw, ink) {
    // round lobes spaced a little less than their width: clear notches, no wider than the arm
    var n = [-dir[1], dir[0]], fw = aw * 0.37, i, fingers = [];
    for (i = -1; i <= 1; i++) {
        var base = add(add(w, mul(n, i * aw * 0.31)), mul(dir, -aw * 0.4));
        fingers.push({ base: base, tip: add(base, mul(dir, aw * (i === 0 ? 0.78 : 0.62))) });
    }
    var draw1 = function (f, width, col) { stroke(ctx, function (g) { g.moveTo(f.base[0], f.base[1]); g.lineTo(f.tip[0], f.tip[1]); }, width, col); };
    if (phase === "ink") {
        fingers.forEach(function (f) { draw1(f, fw + 2 * ink, C.ink); });
        return;
    }
    fingers.forEach(function (f) { draw1(f, fw, C.limb); });
    for (i = 0; i < 2; i++) {
        var a = fingers[i], b = fingers[i + 1];
        var top = add(mul(add(a.tip, b.tip), 0.5), mul(dir, -aw * 0.1)), low = add(top, mul(dir, -aw * 0.3));
        stroke(ctx, function (g) { g.moveTo(top[0], top[1]); g.lineTo(low[0], low[1]); }, ink * 0.8, C.ink);
    }
}

// Where the near wrist lands on the canvas, for framing close-ups
function nearWrist(o) {
    var v = view(o), sx = v.facing([1, 0, 0]) ? 1 : -1;
    return v.p([sx * (W / 2 + Math.sin(0.45) * 0.3), LEG + 0.2 - Math.cos(0.45) * 0.3, 0.1]);
}

function draw(ctx, o) {
    var v = view(o), s = o.s, ink = Math.max(1.6, s * 0.006), aw = s * 0.042;
    var B = LEG + (o.bob || 0), x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, y0 = B, y1 = B + H;
    var P = function (x, y, z) { return v.p([x, y, z]); };

    // Far limbs first, the box hides their roots
    var farSide = v.facing([1, 0, 0]) ? -1 : 1;
    // An arm's pose: a, the angle from hanging (0) to raised (about 2.7); bend, how far
    // the forearm lags behind; tilt, the hand's turn at the wrist (radians on screen)
    function armPts(sx) {
        var q = (sx > 0 ? o.armR : o.armL) || {}, a = q.a === undefined ? 0.45 : q.a, b2 = a + (q.bend || 0);
        var sock = [sx * W / 2, B + 0.2, 0];
        // a raised arm stretches like a rubber hose and swings out to the side, clear of the box
        var reach = 0.32 + 0.14 * Math.max(0, Math.sin(a / 2) - Math.sin(0.225)), lift = Math.max(0, -Math.cos(a));
        var wr = [sock[0] + sx * Math.sin(a) * reach, sock[1] - Math.cos(a) * reach, 0.1 - 0.16 * lift];
        return { a: v.p(sock), c1: v.p([sock[0] + sx * 0.13, sock[1] + 0.02 * Math.sin(a), 0.03]),
                 c2: v.p([wr[0] - sx * Math.sin(b2) * 0.15, wr[1] + Math.cos(b2) * 0.15, 0.08]), b: v.p(wr), tilt: (q.tilt || 0) * sx };
    }
    function legPts(sx) {
        var hip = [sx * W / 4, B + 0.05, 0];
        var toe = [sx * W / 4, 0.025, 0.085];
        return { a: v.p(hip), c1: v.p([hip[0], 0.06, 0]), c2: v.p([hip[0], 0.0, 0.0]), b: v.p(toe) };
    }
    function drawArm(sx) {
        var p = armPts(sx), dir = rot(norm(sub(p.b, p.c2)), p.tilt);
        var f = function (g) { g.moveTo(p.a[0], p.a[1]); g.bezierCurveTo(p.c1[0], p.c1[1], p.c2[0], p.c2[1], p.b[0], p.b[1]); };
        // both outlines before both fills, so the hand and the arm read as one shape
        stroke(ctx, f, aw + 2 * ink, C.ink);
        hand(ctx, "ink", p.b, dir, aw, ink);
        stroke(ctx, f, aw, C.limb);
        hand(ctx, "fill", p.b, dir, aw, ink);
    }
    function drawLeg(sx) {
        var p = legPts(sx);
        limb(ctx, p.a, p.c1, p.c2, p.b, aw * 1.05, ink);
    }
    drawArm(farSide);
    drawLeg(farSide);
    drawLeg(-farSide);

    // The box: visible faces, each with its own flat tone
    var faces = [
        { n: [0, 0, 1], pts: [[x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [x0, y0, z1]], col: C.front },
        { n: [0, 0, -1], pts: [[x1, y1, z0], [x0, y1, z0], [x0, y0, z0], [x1, y0, z0]], col: C.side },
        { n: [1, 0, 0], pts: [[x1, y1, z1], [x1, y1, z0], [x1, y0, z0], [x1, y0, z1]], col: C.side },
        { n: [-1, 0, 0], pts: [[x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [x0, y0, z0]], col: C.side },
        { n: [0, 1, 0], pts: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], col: C.top }
    ];
    faces.forEach(function (f) {
        if (v.facing(f.n))
            poly(ctx, f.pts.map(function (q) { return v.p(q); }), f.col, true, ink * 1.15);
    });

    // Front details, in face metres from the face centre (x right, y up)
    if (v.facing([0, 0, 1])) {
        var cy = B + H / 2;
        var F = function (pts) { return pts.map(function (q) { return v.p([q[0], cy + q[1], z1]); }); };
        poly(ctx, F(rrect(-0.02, 0.24, 0.46, 0.38, 0.05)), C.screen, true, ink);
        // the face on the screen: two eyes, a smile
        [-0.1, 0.06].forEach(function (ex) {
            if (o.blink)
                stroke(ctx, function (g) { var q = F([[ex - 0.02, 0.265], [ex + 0.02, 0.265]]); g.moveTo(q[0][0], q[0][1]); g.lineTo(q[1][0], q[1][1]); }, ink, C.ink);
            else
                poly(ctx, F(circle(ex, 0.27, 0.014, 0.02)), C.ink, false);
        });
        var sm = [], k, t;
        if (o.mouth === "open") {
            // a D-shaped open mouth, flat on top
            for (k = 0; k <= 12; k++) { t = Math.PI * (1 + k / 12); sm.push([-0.02 + 0.06 * Math.cos(t), 0.215 + 0.06 * Math.sin(t)]); }
            poly(ctx, F(sm), C.mouth, true, ink);
        } else {
            for (k = 0; k <= 10; k++) { t = Math.PI * (1.15 + 0.7 * k / 10); sm.push([-0.02 + 0.07 * Math.cos(t), 0.2 + 0.045 * Math.sin(t)]); }
            stroke(ctx, function (g) { var q = F(sm); g.moveTo(q[0][0], q[0][1]); q.forEach(function (r) { g.lineTo(r[0], r[1]); }); }, ink, C.ink);
        }
        poly(ctx, F(rrect(-0.12, -0.04, 0.3, 0.025, 0.004)), C.slot, true, ink * 0.8);
        poly(ctx, F(circle(0.22, -0.04, 0.018)), C.blue, true, ink * 0.8);
        var cx0 = -0.17, cy0 = -0.16, a1 = 0.065, b1 = 0.022;
        poly(ctx, F([[cx0 - b1, cy0 + a1], [cx0 + b1, cy0 + a1], [cx0 + b1, cy0 + b1], [cx0 + a1, cy0 + b1], [cx0 + a1, cy0 - b1], [cx0 + b1, cy0 - b1], [cx0 + b1, cy0 - a1], [cx0 - b1, cy0 - a1], [cx0 - b1, cy0 - b1], [cx0 - a1, cy0 - b1], [cx0 - a1, cy0 + b1], [cx0 - b1, cy0 + b1]]), C.dpad, true, ink * 0.8);
        poly(ctx, F([[0.06, -0.12], [0.11, -0.12], [0.085, -0.075]].map(function (q) { return [q[0], q[1]]; })), C.tri, true, ink * 0.8);
        poly(ctx, F(circle(0.2, -0.14, 0.034)), C.green, true, ink * 0.8);
        poly(ctx, F(circle(0.1, -0.23, 0.052)), C.red, true, ink * 0.8);
        poly(ctx, F(rrect(-0.2, -0.36, 0.09, 0.026, 0.013)), C.blue, true, ink * 0.8);
        poly(ctx, F(rrect(-0.07, -0.36, 0.09, 0.026, 0.013)), C.blue, true, ink * 0.8);
    }

    // Side details: speaker holes and BMO, drawn in the side face's frame
    [1, -1].forEach(function (sx) {
        if (!v.facing([sx, 0, 0]))
            return;
        var X = sx * W / 2;
        var S = function (pts) { return pts.map(function (q) { return v.p([X, q[1], q[0]]); }); };
        [[-0.045, 0.93], [0.045, 0.93], [-0.08, 0.885], [0.0, 0.885], [0.08, 0.885], [-0.045, 0.84], [0.045, 0.84]].forEach(function (h) {
            poly(ctx, S(circle(h[0] * sx, B + h[1], 0.013)), C.ink, false);
        });
        // B, M, O down the side, letter tops toward the back; the arm leaves the O
        [["B", 0.62], ["M", 0.42], ["O", 0.2]].forEach(function (l) {
            var o0 = v.p([X, B + l[1], 0]), ou = v.p([X, B + l[1], -sx]), ov = v.p([X, B + l[1] - 1, 0]);
            ctx.save();
            // one unit of the frame is a centimetre, so the font size is a real pixel size
            ctx.setTransform((ou[0] - o0[0]) / 100, (ou[1] - o0[1]) / 100, (ov[0] - o0[0]) / 100, (ov[1] - o0[1]) / 100, o0[0], o0[1]);
            ctx.rotate(Math.PI / 2);
            ctx.fillStyle = C.letter;
            ctx.font = "bold 21px sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(l[0], 0.0, 0.0);
            ctx.restore();
        });
    });

    // Near limbs last
    drawArm(-farSide);
}

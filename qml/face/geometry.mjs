// Small maths for the drawing: a hash for the line boil, a colour shade, 2D and 3D vectors, easing and the
// outlines of rounded rectangles, circles and ellipses (lists of points).

function hash3(x, y, z, s) {
    var a = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.3) * 43758.5453;
    var b = Math.sin(x * 269.5 + y * 183.3 + z * 246.1 + s * 7.9) * 43758.5453;
    return [a - Math.floor(a), b - Math.floor(b)];
}
// a few colours and a few factors, asked again at every frame: each answer is kept
var shades = {};
function shade(hex, k) {
    var key = hex + "|" + k,
        hit = shades[key];
    if (hit !== undefined)
        return hit;
    var n = parseInt(hex.slice(1), 16);
    var c = function (x) {
        x = Math.round(Math.min(255, x * k));
        return (x < 16 ? "0" : "") + x.toString(16);
    };
    return (shades[key] = "#" + c((n >> 16) & 255) + c((n >> 8) & 255) + c(n & 255));
}

// 2D (screen) and 3D helpers
function sub(a, b) {
    return [a[0] - b[0], a[1] - b[1]];
}
function add(a, b) {
    return [a[0] + b[0], a[1] + b[1]];
}
function mul(a, k) {
    return [a[0] * k, a[1] * k];
}
function norm(a) {
    var l = Math.hypot(a[0], a[1]) || 1;
    return [a[0] / l, a[1] / l];
}
function rot(a, t) {
    var c = Math.cos(t),
        s = Math.sin(t);
    return [a[0] * c - a[1] * s, a[0] * s + a[1] * c];
}
function a3(a, b) {
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function s3(a, b) {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function m3(a, k) {
    return [a[0] * k, a[1] * k, a[2] * k];
}
function n3(a) {
    var l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
}

function clamp(x, a, b) {
    return x < a ? a : x > b ? b : x;
}
function sstep(x) {
    x = clamp(x, 0, 1);
    return x * x * (3 - 2 * x);
}
function lerp(a, b, k) {
    return a + (b - a) * k;
}
function mix3(a, b, k) {
    return a.map(function (x, i) {
        return x + (b[i] - x) * k;
    });
}
function dist3(a, b) {
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

// Points of a rounded rectangle centred at (cx, cy) in a face's 2D frame
// the corners' and the circle's angles, worked out once (the same numbers as at each call)
var RCOS = [],
    RSIN = [],
    CCOS = [],
    CSIN = [];
for (let c = 0; c < 4; c++)
    for (let k = 0; k <= 5; k++) {
        const a = ((c + k / 5) * Math.PI) / 2;
        RCOS.push(Math.cos(a));
        RSIN.push(Math.sin(a));
    }
for (let k = 0; k < 24; k++) {
    CCOS.push(Math.cos((k / 24) * 2 * Math.PI));
    CSIN.push(Math.sin((k / 24) * 2 * Math.PI));
}
function rrect(cx, cy, w, h, r) {
    var pts = [],
        i = 0,
        corners = [
            [cx + w / 2 - r, cy + h / 2 - r],
            [cx - w / 2 + r, cy + h / 2 - r],
            [cx - w / 2 + r, cy - h / 2 + r],
            [cx + w / 2 - r, cy - h / 2 + r],
        ];
    for (let c = 0; c < 4; c++)
        for (let k = 0; k <= 5; k++, i++)
            pts.push([corners[c][0] + r * RCOS[i], corners[c][1] + r * RSIN[i]]);
    return pts;
}
function circle(cx, cy, rx, ry) {
    var pts = [];
    for (let k = 0; k < 24; k++)
        pts.push([cx + rx * CCOS[k], cy + (ry || rx) * CSIN[k]]);
    return pts;
}
// An ellipse on screen: centre c, radius ra along the unit vector e, rb across it
function ellipse(c, e, ra, rb) {
    var n = [-e[1], e[0]],
        pts = [];
    for (let k = 0; k < 20; k++) {
        const t = (k / 20) * 2 * Math.PI;
        pts.push(add(c, add(mul(e, ra * Math.cos(t)), mul(n, rb * Math.sin(t)))));
    }
    return pts;
}
function hull(pts) {
    var p = pts.slice().sort(function (a, b) {
        return a[0] - b[0] || a[1] - b[1];
    });
    var cr = function (o, a, b) {
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    };
    var lo = [],
        up = [],
        i;
    for (i = 0; i < p.length; i++) {
        while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p[i]) <= 0) lo.pop();
        lo.push(p[i]);
    }
    for (i = p.length - 1; i >= 0; i--) {
        while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p[i]) <= 0) up.pop();
        up.push(p[i]);
    }
    up.pop();
    lo.pop();
    return lo.concat(up);
}

export {
    a3,
    add,
    circle,
    clamp,
    dist3,
    ellipse,
    hash3,
    hull,
    lerp,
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
};

// The ink and the paint: BMO's colours, and the strokes and fills everything is drawn with. In Spider-Verse a
// colour plate is drawn flat in one colour (MONO), and a glitch swaps the whole palette (C) for another
// dimension's; both are set here, and every module that paints reads them live.
import { norm, shade, sub } from "./geometry.mjs";

// biome-ignore format: tables of keys and data read best as rows
var C = { ink: "#1c1c1c", top: "#7fdcc2", front: "#64c4a7", side: "#4fa58c", back: "#58aa8f",
          screen: "#d3f6d8", screenOff: "#1b3631", limb: "#5aa0ad", dpad: "#f6d824", tri: "#33d3e3",
          green: "#2fe244", red: "#eb2160", blue: "#2a33b8", slot: "#103d2e", letter: "#14231d",
          mouth: "#1f7a52", vent: "#0f3a2c", hole: "#113328", batt: "#262a4d", copper: "#d38c4c",
          silver: "#c5cbce", noise: "#eef7f0", dust: "#cfd6d2", glow: "#f4fff6" };

// comic: a colour while a plate is drawn, and then every fill and line is flat in it
var MONO = null,
    CA_R = "#ff3355",
    CA_C = "#1fdcee";
function poly(ctx, pts, fill, ink, lw) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    if (fill) {
        ctx.fillStyle = MONO || fill;
        ctx.fill();
    }
    if (ink) {
        ctx.strokeStyle = MONO || C.ink;
        ctx.lineWidth = lw;
        ctx.lineJoin = "round";
        ctx.stroke();
    }
}
function stroke(ctx, path, width, color, cap) {
    ctx.lineCap = cap || "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = width;
    ctx.strokeStyle = MONO || color;
    ctx.beginPath();
    path(ctx);
    ctx.stroke();
}
function line(ctx, a, b, width, color, cap) {
    stroke(
        ctx,
        function (g) {
            g.moveTo(a[0], a[1]);
            g.lineTo(b[0], b[1]);
        },
        width,
        color,
        cap,
    );
}

// comic: Ben-Day dots inside the outline pts, on a 45 degree grid that starts at org;
// size(x, y) gives each dot's share of rmax
function dots(ctx, pts, org, pitch, rmax, color, size) {
    var lo = [1e9, 1e9],
        hi = [-1e9, -1e9],
        hh = pitch * 0.7071,
        a,
        b,
        x,
        y,
        r;
    pts.forEach(function (p) {
        lo[0] = Math.min(lo[0], p[0]);
        lo[1] = Math.min(lo[1], p[1]);
        hi[0] = Math.max(hi[0], p[0]);
        hi[1] = Math.max(hi[1], p[1]);
    });
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    pts.forEach(function (p) {
        ctx.lineTo(p[0], p[1]);
    });
    ctx.closePath();
    ctx.clip();
    ctx.beginPath();
    var a0 = Math.floor((lo[0] - org[0]) / hh),
        a1 = Math.ceil((hi[0] - org[0]) / hh),
        b0 = Math.floor((lo[1] - org[1]) / hh),
        b1 = Math.ceil((hi[1] - org[1]) / hh);
    for (a = a0; a <= a1; a++)
        for (b = b0; b <= b1; b++) {
            if ((a + b) & 1) continue;
            x = org[0] + a * hh;
            y = org[1] + b * hh;
            r = rmax * size(x, y);
            if (r >= 0.35) ctx.ellipse(x - r, y - r, 2 * r, 2 * r);
        }
    ctx.fillStyle = MONO || color;
    ctx.fill();
    ctx.restore();
}
// comic: a row of dots along a limb's shadow side (the light comes from the upper left)
function limbTone(ctx, pts, aw) {
    var step = aw * 0.62,
        r = Math.max(0.6, aw * 0.15),
        at = step / 2,
        i;
    ctx.beginPath();
    for (i = 1; i < pts.length; i++) {
        var d = sub(pts[i], pts[i - 1]),
            len = Math.hypot(d[0], d[1]);
        if (len < 1e-6) continue;
        var e = [d[0] / len, d[1] / len],
            sg = (-e[1] * 0.45 + e[0] * 0.9 > 0 ? 1 : -1) * aw * 0.2;
        for (; at < len; at += step)
            ctx.ellipse(
                pts[i - 1][0] + e[0] * at - e[1] * sg - r,
                pts[i - 1][1] + e[1] * at + e[0] * sg - r,
                2 * r,
                2 * r,
            );
        at -= len;
    }
    ctx.fillStyle = shade(C.limb, 0.7);
    ctx.fill();
}
// comic: a smear, the hand stretched back along the way it came (tr: old to new), thin at the old end
function ribbon(ctx, tr, aw, ink) {
    var pts = [],
        n = tr.length,
        i,
        j;
    for (i = 0; i < n - 1; i++) {
        var p0 = tr[Math.max(i - 1, 0)],
            p1 = tr[i],
            p2 = tr[i + 1],
            p3 = tr[Math.min(i + 2, n - 1)];
        for (j = 0; j < 4; j++) {
            var u = j / 4,
                u2 = u * u,
                u3 = u2 * u;
            pts.push(
                [0, 1].map(function (c) {
                    return (
                        0.5 *
                        (2 * p1[c] +
                            (p2[c] - p0[c]) * u +
                            (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * u2 +
                            (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * u3)
                    );
                }),
            );
        }
    }
    pts.push(tr[n - 1]);
    var m = pts.length - 1,
        left = [],
        right = [];
    for (i = 0; i <= m; i++) {
        var d = norm(sub(pts[Math.min(i + 1, m)], pts[Math.max(i - 1, 0)])),
            hw = (aw / 2) * (0.5 + 0.5 * Math.pow(i / m, 0.7));
        left.unshift([pts[i][0] - d[1] * hw, pts[i][1] + d[0] * hw]);
        // a round tail
        if (!i)
            for (j = 1; j < 6; j++) {
                var ca = Math.cos((Math.PI * j) / 6),
                    sa = Math.sin((Math.PI * j) / 6);
                right.push([pts[0][0] + hw * (-d[1] * ca - d[0] * sa), pts[0][1] + hw * (d[0] * ca - d[1] * sa)]);
            }
        right.push([pts[i][0] + d[1] * hw, pts[i][1] - d[0] * hw]);
    }
    // open at the hand's end, which the hand covers
    var out = left.concat(right);
    stroke(
        ctx,
        function (g) {
            g.moveTo(out[0][0], out[0][1]);
            out.forEach(function (p) {
                g.lineTo(p[0], p[1]);
            });
        },
        2 * ink,
        C.ink,
    );
    poly(ctx, out, C.limb, false);
}

// the palette of another dimension, for a glitch
var ALT = (function () {
    var a = {},
        k,
        d = {
            ink: "#1a0633",
            top: "#ff9bd2",
            front: "#ff5fae",
            side: "#c9308a",
            back: "#dd4497",
            screen: "#fff27a",
            screenOff: "#35104d",
            glow: "#fffbe6",
            limb: "#ffd23f",
            dpad: "#22e0ee",
            tri: "#ffffff",
            green: "#7a5cff",
            red: "#20dff0",
            blue: "#fff27a",
            letter: "#3a0b52",
            slot: "#5b1466",
            vent: "#5b1466",
            hole: "#35104d",
            batt: "#fff27a",
            copper: "#20dff0",
            silver: "#ffffff",
        };
    for (k in C) a[k] = d[k] || C[k];
    return a;
})();

// the default palette, which the lettering always uses
var C0 = C;

export function setMono(color) {
    MONO = color || null;
}
export function setPalette(palette) {
    C = palette;
}

export { ALT, C, C0, CA_C, CA_R, dots, limbTone, line, MONO, poly, ribbon, stroke };

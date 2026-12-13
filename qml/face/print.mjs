// The printed page of Spider-Verse mode: Ben-Day dots as tiles on the sheet's own grid, the paper's grain, the
// gutters between panels, and the balloons with their hand lettering. All of it is drawn by comic.mjs.
import { clamp, hash3 } from "./geometry.mjs";
import { C0, CA_C, CA_R } from "./ink.mjs";
import { CAP_ADV, CAP_SPACE, caps, capsWidth, spell } from "./lettering.mjs";

var PAPER = "#fffdf3";

// One period of a screen of dots at 45 degrees, T pixels wide, as a picture: a dot at each corner and one in the
// middle, r = f * T. Drawn twice as fine as the canvas and painted at half size, so the dots stay sharp on a
// dense display. Kept in the face's cache: a tile is a few hundred pixels, set once
function tile(ctx, cache, T, color, f, alpha) {
    if (!cache.tiles) cache.tiles = {};
    var tiles = cache.tiles,
        key = T + color + f + "/" + alpha,
        im = tiles[key];
    if (im) return im;
    var S = 2 * T,
        n = parseInt(color.slice(1), 16),
        r = f * S,
        d,
        x,
        y,
        i,
        a;
    im = ctx.createImageData(S, S);
    d = im.data;
    for (y = 0; y < S; y++)
        for (x = 0; x < S; x++) {
            const px = x + 0.5,
                py = y + 0.5;
            a = clamp(
                r +
                    0.5 -
                    Math.min(
                        Math.hypot(px, py),
                        Math.hypot(px - S, py),
                        Math.hypot(px, py - S),
                        Math.hypot(px - S, py - S),
                        Math.hypot(px - S / 2, py - S / 2),
                    ),
                0,
                1,
            );
            i = 4 * (y * S + x);
            d[i] = (n >> 16) & 255;
            d[i + 1] = (n >> 8) & 255;
            d[i + 2] = n & 255;
            d[i + 3] = Math.round(255 * a * alpha);
        }
    tiles[key] = im;
    return im;
}

// Ben-Day dots inside an outline (canvas pixels, clockwise), less the holes (the other way round). The screen is
// tied to the sheet (G.org, a whole pixel) and never to what moves on it, so the dots do not swim; off shifts the
// whole plate, out of register
function tint(ctx, G, color, f, alpha, outline, holes, off) {
    var ox = G.org[0] + (off ? off[0] : 0),
        oy = G.org[1] + (off ? off[1] : 0);
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(0.5, 0.5);
    ctx.beginPath();
    [outline].concat(holes || []).forEach(function (pts) {
        ctx.moveTo(2 * (pts[0][0] - ox), 2 * (pts[0][1] - oy));
        for (var i = 1; i < pts.length; i++) ctx.lineTo(2 * (pts[i][0] - ox), 2 * (pts[i][1] - oy));
        ctx.closePath();
    });
    ctx.fillStyle = ctx.createPattern(tile(ctx, G.cache, G.T, color, f, alpha), "repeat");
    ctx.fill();
    ctx.restore();
}

// The paper's grain: specks that never move, pale and dark, over the whole sheet (sheet pixels)
var GRAIN = (function () {
    var out = [[], []];
    for (var i = 0; i < 230; i++) {
        var h = hash3(i, 4.2, 7.7, 1.9),
            g = hash3(i, 9.1, 2.3, 5.5);
        out[i % 3 ? 0 : 1].push([8 + 304 * h[0], 8 + 344 * h[1], 0.7 + 0.9 * g[0], 0.7 + 0.9 * g[1]]);
    }
    return out;
})();
function grain(ctx) {
    ["#ffffff", "#1c1c1c"].forEach(function (col, j) {
        ctx.beginPath();
        GRAIN[j].forEach(function (s) {
            ctx.rect(s[0], s[1], s[2], s[3]);
        });
        ctx.globalAlpha = j ? 0.13 : 0.26;
        ctx.fillStyle = col;
        ctx.fill();
    });
    ctx.globalAlpha = 1;
}

// The sheet of paper (sheet pixels) and the panels printed on it: what is outside the sheet is cleared, the paper
// shows between the panels as white gutters, and each panel gets its inked border, heavier at the right and bottom
var SHEET = [
    [1, 1],
    [319, 1],
    [319, 359],
    [1, 359],
];
function gutters(ctx, panels) {
    var trace = function (pts) {
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.closePath();
    };
    var back = function (pts) {
        return pts.slice().reverse();
    };
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    trace([
        [-4000, -4000],
        [4000, -4000],
        [4000, 4000],
        [-4000, 4000],
    ]);
    trace(back(SHEET));
    ctx.fillStyle = "#000000";
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    trace(SHEET);
    panels.forEach(function (p) {
        trace(back(p));
    });
    ctx.fillStyle = PAPER;
    ctx.fill();
    ctx.lineJoin = "miter";
    ctx.lineCap = "square";
    ctx.strokeStyle = C0.ink;
    panels.forEach(function (p) {
        ctx.beginPath();
        trace(p);
        ctx.lineWidth = 2.6;
        ctx.stroke();
        // the brush pressed harder on the way down and back
        ctx.beginPath();
        ctx.moveTo(p[1][0] + 0.7, p[1][1] + 6);
        ctx.lineTo(p[2][0] + 0.7, p[2][1] + 0.7);
        ctx.lineTo(p[3][0] + 6, p[3][1] + 0.7);
        ctx.lineWidth = 3.6;
        ctx.stroke();
    });
}

// A line's words on want rows (more when maxW needs them), evened out so no row is much longer than the others.
// ww: the words' widths, gap: a space's. Rows of word indices
function wrap(ww, gap, maxW, want) {
    var rows = function (lim) {
        var out = [[0]],
            w = ww[0];
        for (var i = 1; i < ww.length; i++)
            if (w + gap + ww[i] > lim) {
                out.push([i]);
                w = ww[i];
            } else {
                out[out.length - 1].push(i);
                w += gap + ww[i];
            }
        return out;
    };
    var best = rows(maxW),
        n = Math.max(best.length, want || 1),
        total = ww.reduce(function (s, w) {
            return s + w + gap;
        }, -gap);
    for (var lim = total / n; lim < maxW; lim += 3) {
        var r = rows(lim);
        if (r.length <= n) return r;
    }
    return best;
}

// A balloon laid out for its line: the rows, the capitals' height and the half-axes of its oval, sized to the text
// with room around it. maxW: the widest a row may be; a line too long for three rows is lettered smaller
function balloonLayout(ctx, text, maxW, size) {
    // French sets a space before ! ? : ; which must not start a row
    var words = String(text)
        .trim()
        .split(/\s+/)
        .reduce(function (out, w) {
            if (out.length && /^[!?:;»]+$/.test(w)) out[out.length - 1] += " " + w;
            else out.push(w);
            return out;
        }, []);
    var drawn = words.every(function (w) {
        return spell(w);
    });
    var lay = function (sz) {
        var u = sz / 6;
        ctx.font = "bold " + Math.round(sz * 1.36) + "px sans-serif";
        var width = function (s) {
            return drawn ? capsWidth(spell(s)) * u : ctx.measureText(s.toUpperCase()).width;
        };
        var gap = drawn ? (CAP_SPACE + 2 * CAP_ADV) * u : ctx.measureText(" ").width;
        var ww = words.map(width),
            total = ww.reduce(function (s, w) {
                return s + w + gap;
            }, -gap);
        // a balloon reads best about three times as wide as it is high
        var rows = wrap(ww, gap, maxW, Math.round(Math.sqrt(total / (5.3 * sz)))).map(function (r) {
            var s = r
                .map(function (i) {
                    return words[i];
                })
                .join(" ");
            return { text: s.toUpperCase(), sp: drawn ? spell(s) : null, w: width(s) };
        });
        return { rows: rows, size: sz };
    };
    var L = lay(size);
    if (L.rows.length > 3) L = lay(size * 0.84);
    var wide = L.rows.reduce(function (m, r) {
        return Math.max(m, r.w);
    }, 0);
    // a word wider than the room: the whole line smaller
    if (wide > maxW) {
        L = lay((L.size * maxW) / wide);
        wide = maxW;
    }
    L.drawn = drawn;
    L.lineH = L.size * 1.56;
    L.a = Math.max(24, (wide / 2) * 1.14 + 11);
    L.b = ((L.rows.length - 1) * L.lineH + L.size) * 0.61 + 9;
    return L;
}

// A balloon, its middle at x, y (sheet pixels): an oval drawn by hand (it wobbles a little, n names the drawing),
// inked thick and heavier at the lower right, on white paper, its colour plates a hair out of register; the tail
// curves to tip. think: a thought, a cloud with small rounds for a tail
function balloon(ctx, L, x, y, tip, pop, n, think) {
    var a = L.a,
        b = L.b,
        tx = (tip[0] - x) / pop,
        ty = (tip[1] - y) / pop,
        E = 2 / 2.7,
        N = 40,
        h = hash3(n, a, 5.3, 1.7),
        g = hash3(n, b, 2.9, 6.1),
        i;
    // a point of the oval at the angle th, q of the way out
    var at = function (th, q) {
        var c = Math.cos(th),
            s = Math.sin(th);
        return [a * q * Math.sign(c) * Math.abs(c) ** E, b * q * Math.sign(s) * Math.abs(s) ** E];
    };
    var shapes = [];
    if (think) {
        for (i = 0; i < 12; i++) {
            const p = at((i / 12) * 2 * Math.PI, 0.86),
                r = 8 + (i & 1) * 1.6;
            shapes.push(function (q) {
                q.ellipse(p[0] - r, p[1] - r, 2 * r, 2 * r);
            });
        }
        shapes.push(function (q) {
            q.ellipse(-a * 0.86, -b * 0.86, a * 1.72, b * 1.72);
        });
        var e = at(Math.atan2(ty / b, tx / a), 1);
        [0.4, 0.78].forEach(function (u, j) {
            var r = 4.4 - 1.7 * j;
            shapes.push(function (q) {
                q.ellipse(e[0] + (tx - e[0]) * u - r, e[1] + (ty - e[1]) * u - r, 2 * r, 2 * r);
            });
        });
    } else {
        var pts = [];
        for (i = 0; i < N; i++) {
            const th = (i / N) * 2 * Math.PI;
            pts.push(
                at(
                    th,
                    1 +
                        0.022 * Math.sin(2 * th + 6.3 * h[0]) +
                        0.016 * Math.sin(3 * th + 6.3 * h[1]) +
                        0.009 * Math.sin(5 * th + 6.3 * g[0]),
                ),
            );
        }
        shapes.push(function (q) {
            // a smooth closed curve through the points' middles
            q.moveTo((pts[N - 1][0] + pts[0][0]) / 2, (pts[N - 1][1] + pts[0][1]) / 2);
            for (var j = 0; j < N; j++) {
                var p = pts[j],
                    p1 = pts[(j + 1) % N];
                q.quadraticCurveTo(p[0], p[1], (p[0] + p1[0]) / 2, (p[1] + p1[1]) / 2);
            }
            q.closePath();
        });
        // the tail: from two points a little inside the oval, its sides curving the same way to the tip
        var a0 = Math.atan2(ty / b, tx / a),
            e0 = at(a0, 1),
            len = Math.hypot(tx - e0[0], ty - e0[1]) || 1,
            half = 7 / Math.max(8, Math.hypot(a * Math.sin(a0), b * Math.cos(a0))),
            b1 = at(a0 - half, 0.84),
            b2 = at(a0 + half, 0.84),
            bend = 0.2 * len * (tx >= e0[0] ? 1 : -1),
            nx = (-(ty - e0[1]) / len) * bend,
            ny = ((tx - e0[0]) / len) * bend;
        shapes.push(function (q) {
            q.moveTo(b1[0], b1[1]);
            q.quadraticCurveTo((b1[0] + tx) / 2 + nx, (b1[1] + ty) / 2 + ny, tx, ty);
            q.quadraticCurveTo((b2[0] + tx) / 2 + nx * 0.5, (b2[1] + ty) / 2 + ny * 0.5, b2[0], b2[1]);
            q.closePath();
        });
    }
    // each shape on its own: two that wind opposite ways would leave a hole where they overlap
    var put = function (dx, dy, color, lw) {
        ctx.save();
        ctx.translate(dx, dy);
        shapes.forEach(function (sh) {
            ctx.beginPath();
            sh(ctx);
            if (lw) {
                ctx.lineWidth = lw;
                ctx.strokeStyle = color;
                ctx.stroke();
            } else {
                ctx.fillStyle = color;
                ctx.fill();
            }
        });
        ctx.restore();
    };
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(pop, pop);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    put(-1.5, -0.3, CA_C, 4.6);
    put(1.4, -0.9, CA_R, 4.6);
    put(1.5, 2.1, C0.ink, 5);
    put(0, 0, C0.ink, 4.6);
    put(0, 0, PAPER);
    L.rows.forEach(function (r, j) {
        var ry = (j - (L.rows.length - 1) / 2) * L.lineH + 0.5;
        if (L.drawn) caps(ctx, r.sp, 0, ry, L.size, C0.ink, j + L.rows.length);
        else {
            ctx.font = "bold " + Math.round(L.size * 1.36) + "px sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = C0.ink;
            ctx.fillText(r.text, 0, ry);
        }
    });
    ctx.restore();
}

export { balloon, balloonLayout, grain, gutters, PAPER, tint, wrap };

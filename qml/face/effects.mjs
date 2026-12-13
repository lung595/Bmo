// Effects around BMO: puffs of dust, the fart's gas cloud, the stars of a dizzy fall.
import { circle } from "./geometry.mjs";
import { C, MONO } from "./ink.mjs";
import { smooth } from "./motion.mjs";

// A puff of dust (or of col): three round lobes under one outline, a (opacity) fades it
function fxDraw(ctx, v, s, ink, f) {
    var c = v.p(f.p),
        R = s * f.size;
    var lobes = [
        [0, 0, 1],
        [-0.85, 0.3, 0.7],
        [0.8, 0.35, 0.62],
    ];
    // each pass one path, so a fading puff is one even tint; it loses its outline as it fades
    var blob = function (grow, col) {
        ctx.beginPath();
        lobes.forEach(function (l) {
            circle(c[0] + l[0] * R, c[1] + l[1] * R, l[2] * R + grow).forEach(function (p, i) {
                if (i) ctx.lineTo(p[0], p[1]);
                else ctx.moveTo(p[0], p[1]);
            });
            ctx.closePath();
        });
        ctx.fillStyle = MONO || col;
        ctx.fill();
    };
    ctx.globalAlpha = f.a === undefined ? 1 : f.a;
    if (f.note) {
        // a music note (1: a quaver, 2: two beamed), black ink round it like the rest
        noteShape(ctx, c, R, f.note, ink * 0.8, MONO || C.ink);
        noteShape(ctx, c, R, f.note, 0, MONO || f.col);
        ctx.globalAlpha = 1;
        return;
    }
    if (f.gas) {
        // a gas cloud in volume: more lumps, a darker belly, a light top, and smell lines
        lobes = [
            [0, 0, 1],
            [-0.85, 0.3, 0.7],
            [0.8, 0.35, 0.62],
            [-0.4, -0.55, 0.62],
            [0.45, -0.5, 0.55],
        ];
        if (ctx.globalAlpha === 1) blob(ink * 0.8, C.ink);
        blob(0, Qt.darker(f.col, 1.35));
        var dark = lobes;
        lobes = dark.map(function (l) {
            return [l[0] - 0.06, l[1] - 0.14, l[2] * 0.86];
        });
        blob(0, f.col);
        lobes = dark
            .slice(0, 1)
            .concat(dark.slice(3))
            .map(function (l) {
                return [l[0] - 0.28 * l[2], l[1] - 0.4 * l[2], l[2] * 0.3];
            });
        blob(0, Qt.lighter(f.col, 1.25));
        // three wavy lines rising off the top, drawn in the cloud's dark tint
        ctx.strokeStyle = MONO || Qt.darker(f.col, 1.6);
        ctx.lineWidth = Math.max(1, ink * 0.7);
        ctx.lineCap = "round";
        [-0.6, 0, 0.6].forEach(function (dx, i) {
            var x0 = c[0] + dx * R,
                y0 = c[1] - R * 1.25 - (i === 1 ? R * 0.25 : 0);
            ctx.beginPath();
            for (var k = 0; k <= 8; k++) {
                var px = x0 + Math.sin((k / 8) * Math.PI * 2 + i) * R * 0.12,
                    py = y0 - (k / 8) * R * 0.8;
                if (k) ctx.lineTo(px, py);
                else ctx.moveTo(px, py);
            }
            ctx.stroke();
        });
    } else {
        if (ctx.globalAlpha === 1) blob(ink * 0.8, C.ink);
        blob(0, f.col || C.dust);
    }
    ctx.globalAlpha = 1;
}

// A music note at c, R its size: the heads tilted, the stems up, the flag (or the beam of two); grow: the ink's
// width round it
function noteShape(ctx, c, R, kind, grow, col) {
    var heads =
            kind === 2
                ? [
                      [-0.85, 0.3],
                      [0.85, 0],
                  ]
                : [[0, 0]],
        tilt = -0.4;
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    ctx.lineCap = "round";
    ctx.lineWidth = R * 0.3 + 2 * grow;
    ctx.beginPath();
    heads.forEach(function (h) {
        var hx = c[0] + h[0] * R,
            hy = c[1] + h[1] * R;
        for (var k = 0; k <= 16; k++) {
            var a = (k / 16) * 2 * Math.PI,
                ex = (R * 0.62 + grow) * Math.cos(a),
                ey = (R * 0.45 + grow) * Math.sin(a);
            var px = hx + ex * Math.cos(tilt) - ey * Math.sin(tilt),
                py = hy + ex * Math.sin(tilt) + ey * Math.cos(tilt);
            if (k) ctx.lineTo(px, py);
            else ctx.moveTo(px, py);
        }
        ctx.closePath();
    });
    ctx.fill();
    ctx.beginPath();
    var top = heads.map(function (h) {
        var x = c[0] + h[0] * R + R * 0.5,
            y = c[1] + h[1] * R;
        ctx.moveTo(x, y - R * 0.1);
        ctx.lineTo(x, y - R * 2.3);
        return [x, y - R * 2.3];
    });
    if (kind === 2) {
        ctx.moveTo(top[0][0], top[0][1]);
        ctx.lineTo(top[1][0], top[1][1]);
    } else {
        ctx.moveTo(top[0][0], top[0][1]);
        ctx.quadraticCurveTo(top[0][0] + R * 0.95, top[0][1] + R * 0.55, top[0][0] + R * 0.6, top[0][1] + R * 1.4);
    }
    ctx.stroke();
}

// The green cloud out of his back end (rear: just off his back's bottom, in the world): it puffs out, swells,
// drifts up and fades
export function fartCloud(x, rear) {
    const u = (x - 1.1) / 1.1,
        r = rear;
    if (u <= 0 || u >= 1) return [];
    const g = smooth(Math.min(1, u * 3)),
        a = u < 0.5 ? 1 : 1 - (u - 0.5) / 0.5;
    return [
        { p: [r[0] + 0.1 * u, r[1] + 0.12 * u, r[2]], size: 0.05 + 0.09 * g, col: "#a6dd5a", a: a, gas: true },
        { p: [r[0] - 0.08 - 0.06 * u, r[1] + 0.05 + 0.2 * u, r[2]], size: 0.035 * g, col: "#c4ea7c", a: a },
    ];
}

// three stars going round over his head (home: where he stands, y: their height) while he lies dazed, or
// stands dizzy
export function dizzyStars(x, home, y) {
    if (x < 0.75 || x > 2.2) return [];
    const h = home,
        a = 1 - Math.max(0, (x - 1.9) / 0.3);
    return [0, 1, 2].map((i) => {
        const k = x * 5 + i * 2.1;
        return {
            p: [h[0] + 0.2 * Math.cos(k), (y ?? 0.66) + 0.04 * Math.sin(k * 2), h[2] + 0.12 * Math.sin(k)],
            size: 0.022,
            col: "#ffe23d",
            a: a,
        };
    });
}

export { fxDraw };

// Keyframe tracks: keys through clamped cubic splines (slow in and out at each extreme, no overshoot between
// keys) or eased, a step for what switches, and what a pose needs to stand on the ground.
import { ARM_Y, D, H, LEG, W } from "./dimensions.mjs";
import { mix3 } from "./geometry.mjs";
import { bodyXf } from "./projection.mjs";

var EASE = {
    lin: function (u) {
        return u;
    },
    in: function (u) {
        return u * u;
    },
    out: function (u) {
        return 1 - (1 - u) * (1 - u);
    },
};
// the slope at a key from its two neighbours: flat at an extreme, never past the keys
function tang(vm, v0, v1, tm, t0, t1) {
    if (tm === t0 || t1 === t0) return 0;
    var d0 = (v0 - vm) / (t0 - tm),
        d1 = (v1 - v0) / (t1 - t0);
    if (d0 * d1 <= 0) return 0;
    var mm = (v1 - vm) / (t1 - tm);
    return (mm > 0 ? 1 : -1) * Math.min(Math.abs(mm), 3 * Math.abs(d0), 3 * Math.abs(d1));
}
function herm(vm, v0, v1, v2, tm, t0, t1, t2, t) {
    if (typeof v0 !== "number") {
        if (Array.isArray(v0))
            return v0.map(function (x, i) {
                return herm(vm[i], x, v1[i], v2[i], tm, t0, t1, t2, t);
            });
        return {
            p: herm(vm.p, v0.p, v1.p, v2.p, tm, t0, t1, t2, t),
            hd: herm(vm.hd, v0.hd, v1.hd, v2.hd, tm, t0, t1, t2, t),
        };
    }
    var h = t1 - t0,
        u = (t - t0) / h,
        u2 = u * u,
        u3 = u2 * u;
    return (
        (2 * u3 - 3 * u2 + 1) * v0 +
        (u3 - 2 * u2 + u) * h * tang(vm, v0, v1, tm, t0, t1) +
        (3 * u2 - 2 * u3) * v1 +
        (u3 - u2) * h * tang(v0, v1, v2, t0, t1, t2)
    );
}
function mixv(a, b, e) {
    if (typeof a === "number") return a + (b - a) * e;
    if (Array.isArray(a)) return mix3(a, b, e);
    return { p: mix3(a.p, b.p, e), hd: mix3(a.hd, b.hd, e) };
}
// keys: [time, value, ease to the next key (a name in EASE; none: the spline)];
// conv turns a key's value into what is mixed
function track(keys, t, conv) {
    var n = keys.length,
        i = 0;
    var g = function (j) {
        return conv ? conv(keys[j][1]) : keys[j][1];
    };
    if (t <= keys[0][0]) return g(0);
    if (t >= keys[n - 1][0]) return g(n - 1);
    while (t >= keys[i + 1][0]) i++;
    var im = Math.max(i - 1, 0),
        i2 = Math.min(i + 2, n - 1);
    if (keys[i][2]) return mixv(g(i), g(i + 1), EASE[keys[i][2]]((t - keys[i][0]) / (keys[i + 1][0] - keys[i][0])));
    return herm(g(im), g(i), g(i + 1), g(i2), keys[im][0], keys[i][0], keys[i + 1][0], keys[i2][0], t);
}
// How far his lowest point (box corners, soles, wrists) is above the ground, for a pose with pos at height 0
// (a foot the pose gives in the world counts where it is)
// how far a leg swings out in front (0 under the hip, 1 straight out): legsL/legsR, else legs
function legK(o, sx) {
    var k = sx > 0 ? o.legsR : o.legsL;
    return k === undefined ? o.legs || 0 : k;
}
function lowest(o) {
    var xf = bodyXf(o),
        B = LEG + (o.bob || 0),
        lo = 1e9,
        at = function (q) {
            lo = Math.min(lo, xf.pt(q)[1]);
        };
    [-1, 1].forEach(function (sx) {
        [B, B + H].forEach(function (y) {
            at([(sx * W) / 2, y, -D / 2]);
            at([(sx * W) / 2, y, D / 2]);
        });
        var kl = legK(o, sx),
            f = sx > 0 ? o.footR : o.footL;
        // a foot given in the world is where it stands (his knees bend over it), not under its hip
        if (f) lo = Math.min(lo, f.p[1]);
        else {
            at([(sx * W) / 4, kl * B, kl * (D / 2 + LEG * 1.2)]);
            at([(sx * W) / 4, kl * (B + 0.09), (1 - kl) * 0.09 + kl * (D / 2 + LEG * 1.2)]);
        }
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

// The idle's arm (angle a, bend) as a wrist and a hand direction in the body's frame
function idleArm(sx, a, bend) {
    var reach = 0.27 + 0.14 * Math.max(0, Math.sin(a / 2) - Math.sin(0.225)),
        b2 = a + (bend || 0);
    return {
        p: [
            sx * (W / 2 + Math.sin(a) * reach),
            LEG + ARM_Y - Math.cos(a) * reach,
            0.1 - 0.16 * Math.max(0, -Math.cos(a)),
        ],
        hd: [sx * Math.sin(b2), -Math.cos(b2), 0],
    };
}

// Eases for the QML side's moves: a smoothstep, and one that overshoots past 1, then settles
function smooth(u) {
    return u * u * (3 - 2 * u);
}
function backOut(u) {
    const v = u - 1;
    return 1 + 2.70158 * v * v * v + 1.70158 * v * v;
}

export { backOut, EASE, idleArm, legK, lowest, smooth, step, track };

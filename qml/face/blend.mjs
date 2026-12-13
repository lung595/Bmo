// From one pose to the next with no snap. When what BMO does changes at once (a move starts, is cut by another
// or ends, a fall, a scene, the seat), the new pose is drawn from where he was: delta() takes what the old pose
// had over the new one at that moment, and shift() adds it back to the poses that follow, fading. So the new
// move plays whole, only the gap between the two melts. Turns go the short way round, an arm keeps its length
// (it swings about its socket, whatever form the pose gives it in), a foot turns with the box.
import { ARM_Y, D, LEG, W } from "./dimensions.mjs";
import { legK, lowest } from "./motion.mjs";
import { bodyXf } from "./projection.mjs";

const TAU = 2 * Math.PI;
const CAM0 = [0, 0, 0, 1, 0.3, 0, 0];
// a pose's numbers and what each is when the pose leaves it out
const NUMBERS = { lean: 0, sq: 1, sz: 1, bob: 0, shadow: 0, camTilt: 0, fc: 0 };
const TURNS = ["turn", "flip", "roll"];

// The angle a as its turn nearest to b: one goes to the other the short way round
export function near(a, b = 0) {
    return a - TAU * Math.round((a - b) / TAU);
}
const sub = (a, b) => a.map((x, i) => x - b[i]);
const add = (a, d, k) => a.map((x, i) => x + d[i] * k);
function unit(v, or) {
    const l = Math.hypot(v[0], v[1], v[2]);
    return l > 1e-6 ? [v[0] / l, v[1] / l, v[2] / l] : or;
}
const pivot = (o) => o.pv || [0, o.pivot === undefined ? -D / 2 : o.pivot];
const socket = (o, sx) => [(sx * W) / 2, LEG + (o.bob || 0) + ARM_Y, 0];

// An arm about its socket, in the body's frame: a its raise in the side plane, rho how far the wrist is from the
// socket there, z its depth, bend the hand's turn from the arm, hz how much the hand points forward, tilt
function arm(o, sx, xf) {
    const q = (sx > 0 ? o.armR : o.armL) || {};
    if (!q.w && !q.wr) {
        const a = q.a === undefined ? 0.45 : q.a;
        return {
            plain: true,
            a: a,
            rho: 0.27 + 0.14 * Math.max(0, Math.sin(a / 2) - Math.sin(0.225)),
            z: 0.1 - 0.16 * Math.max(0, -Math.cos(a)),
            bend: q.bend || 0,
            hz: 0,
            tilt: q.tilt || 0,
        };
    }
    const T = q.w ? xf.inv(q.w) : q.wr,
        hd = unit(q.w ? xf.invDir(q.hd) : q.hd, [0, -1, 0]),
        d = sub(T, socket(o, sx));
    // an arm up and a little inward is past straight up, not below his feet
    let a = Math.atan2(sx * d[0], -d[1]);
    if (a < -Math.PI / 2) a += TAU;
    return {
        a: a,
        rho: Math.hypot(d[0], d[1]),
        z: d[2],
        bend: near(Math.atan2(sx * hd[0], -hd[1]) - a),
        hz: hd[2],
        tilt: q.tilt || 0,
    };
}
const ARM = ["a", "rho", "z", "bend", "hz", "tilt"];

// A foot in the body's frame (a pose gives its own in the world), else where it stands under its hip, as
// body.mjs draws it: carried there, a foot turns with the box, so it never cuts across under him
function foot(o, sx, xf) {
    const q = sx > 0 ? o.footR : o.footL;
    if (q)
        return {
            p: xf.inv(q.p),
            f: unit(xf.invDir(q.f), [0, 0, 1]),
            u: unit(xf.invDir(q.u || [0, 1, 0]), [0, 1, 0]),
            knee: q.knee || 0,
            out: q.out || 0,
        };
    const kl = legK(o, sx),
        B = LEG + (o.bob || 0);
    return {
        p: [(sx * W) / 4, kl * B, kl * (D / 2 + LEG * 1.2)],
        f: unit([0, kl, 1 - kl]),
        u: unit([0, 1 - kl, -kl]),
        knee: 0,
        out: 0,
    };
}

// What the pose A has over the pose B: add it to B and it is A
export function delta(A, B) {
    const xa = bodyXf(A),
        xb = bodyXf(B),
        d = { n: {}, arm: {}, foot: {} };
    for (const c of TURNS) d.n[c] = near((A[c] || 0) - (B[c] || 0));
    for (const c in NUMBERS) d.n[c] = (A[c] ?? NUMBERS[c]) - (B[c] ?? NUMBERS[c]);
    d.pos = sub(A.pos || [0, 0, 0], B.pos || [0, 0, 0]);
    d.pv = sub(pivot(A), pivot(B));
    d.shift = sub(A.shift || [0, 0], B.shift || [0, 0]);
    d.cam = A.cam || B.cam ? sub(A.cam || CAM0, B.cam || CAM0) : null;
    d.legs = [-1, 1].map((sx) => legK(A, sx) - legK(B, sx));
    for (const sx of [-1, 1]) {
        const a = arm(A, sx, xa),
            b = arm(B, sx, xb);
        d.arm[sx] = { plain: a.plain };
        for (const c of ARM) d.arm[sx][c] = a[c] - b[c];
        // two feet under their hips follow the box: nothing to carry
        const fa = foot(A, sx, xa),
            fb = foot(B, sx, xb);
        d.foot[sx] = (sx > 0 ? A.footR || B.footR : A.footL || B.footL)
            ? {
                  p: sub(fa.p, fb.p),
                  f: sub(fa.f, fb.f),
                  u: sub(fa.u, fb.u),
                  knee: fa.knee - fb.knee,
                  out: fa.out - fb.out,
              }
            : null;
    }
    return d;
}

// The pose o with k (1 to 0) of a delta added: a new pose, o is left as it is
export function shift(o, d, k) {
    if (!d || k <= 0) return o;
    const out = Object.assign({}, o),
        xo = bodyXf(o);
    for (const c of TURNS) out[c] = (o[c] || 0) + d.n[c] * k;
    for (const c in NUMBERS) out[c] = (o[c] ?? NUMBERS[c]) + d.n[c] * k;
    out.pos = add(o.pos || [0, 0, 0], d.pos, k);
    out.pv = add(pivot(o), d.pv, k);
    out.shift = add(o.shift || [0, 0], d.shift, k);
    if (d.cam) out.cam = add(o.cam || CAM0, d.cam, k);
    out.legsL = legK(o, -1) + d.legs[0] * k;
    out.legsR = legK(o, 1) + d.legs[1] * k;
    const xf = bodyXf(out),
        world = [out.pos];
    for (const sx of [-1, 1]) {
        const f = d.foot[sx];
        if (f) {
            const at = foot(o, sx, xo);
            out[sx > 0 ? "footR" : "footL"] = Object.assign({}, sx > 0 ? o.footR : o.footL, {
                p: xf.pt(add(at.p, f.p, k)),
                f: xf.dir(unit(add(at.f, f.f, k), at.f)),
                u: xf.dir(unit(add(at.u, f.u, k), at.u)),
                knee: at.knee + f.knee * k,
                out: at.out + f.out * k,
            });
            world.push(out[sx > 0 ? "footR" : "footL"].p);
        }
        const q = (sx > 0 ? o.armR : o.armL) || {},
            b = arm(o, sx, xo),
            da = d.arm[sx],
            name = sx > 0 ? "armR" : "armL";
        if (b.plain && da.plain) {
            // two arms given by their angles stay so: the very same drawing at both ends
            out[name] = Object.assign({}, q, {
                a: b.a + da.a * k,
                bend: b.bend + da.bend * k,
                tilt: b.tilt + da.tilt * k,
            });
            continue;
        }
        const c = {};
        for (const n of ARM) c[n] = b[n] + da[n] * k;
        const S = socket(out, sx),
            wr = [S[0] + sx * Math.sin(c.a) * c.rho, S[1] - Math.cos(c.a) * c.rho, c.z],
            hz = Math.max(-1, Math.min(1, c.hz)),
            flat = Math.sqrt(1 - hz * hz),
            hd = [sx * Math.sin(c.a + c.bend) * flat, -Math.cos(c.a + c.bend) * flat, hz];
        out[name] = q.w ? { w: xf.pt(wr), hd: xf.dir(hd) } : { wr: wr, hd: hd, tilt: c.tilt };
        if (q.w) world.push(out[name].w);
    }
    // never into the ground on the way: he and what the pose gives in the world go up by what is under it
    const lo = lowest(out);
    if (lo < 0) for (const p of world) p[1] -= lo;
    return out;
}

// k of the way from the pose B back to the pose A (1: A, 0: B itself)
export function mix(A, B, k) {
    return k <= 0 ? B : shift(B, delta(A, B), k);
}

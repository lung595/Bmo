// The realistic-motion prototype (Face.realism): weight, balance and a living body for BMO's moves, with no
// state so a drawing can be made at any time. keyPose() plays a move's keys like poses.mjs does, but standing
// he keeps his feet where they are and his hips go the other way from his top (his weight stays over his feet,
// the lean starts from the hips and the box follows on a spring), his feet step when he turns, his arms trail
// and swing with what the body does; in the air or lying he is free as before. Its own keys (MOVES, fallKeys)
// add what the plain ones lack: a wind-up, a fall that speeds up, a squash at the hit, a bounce, a settle.
// idle() plants the idle the same way (and the lean to listen, the pose while he thinks, the pick-up by the
// pointer); follow() makes the box and the hands trail the hips in the dance and on the skateboard.
import { D, H, LEG, W } from "./dimensions.mjs";
import { mix3, n3 } from "./geometry.mjs";
import { EASE, idleArm, legK, lowest, smooth, step, track } from "./motion.mjs";
import { MOODS, tracksOf as plainTracks } from "./poses.mjs";
import { bodyXf } from "./projection.mjs";
import { HOME } from "./swap.mjs";

const TAU = 2 * Math.PI,
    P = Math.PI / 2;
// a straight leg, from the hip to the ankle, and the ankle's height over the sole (as body.mjs draws them)
const LEG_MAX = LEG + 0.035,
    ANKLE = 0.019;
// how much of the top's lean the hips take back (1: his middle stays right over his feet), and the most they move
const BALANCE = 0.75,
    HIP_MAX = 0.12;
// a turn under this is a twist over planted feet; over it his feet step round
const STEP_MIN = 0.25;

function clamp(x, a, b) {
    return x < a ? a : x > b ? b : x;
}
function s01(u) {
    return smooth(clamp(u, 0, 1));
}
function rotY(t, v) {
    const c = Math.cos(t),
        s = Math.sin(t);
    return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}
// the angle's distance from a whole number of turns
function near(a) {
    return a - TAU * Math.round(a / TAU);
}

// A damped spring's answer to a track, with no state: the track's last moments weighed by the spring's
// impulse response (w rad/s, damping ratio z), so what follows it lags, overshoots a little and settles
const TAP = 0.03;
function taps(w, z, n) {
    const wd = w * Math.sqrt(1 - z * z),
        h = [];
    let sum = 0;
    for (let i = 0; i < n; i++) {
        h.push(Math.exp(-z * w * (i + 0.5) * TAP) * Math.sin(wd * (i + 0.5) * TAP));
        sum += h[i];
    }
    return h.map((v) => v / sum);
}
const BOX_SPRING = taps(24, 0.5, 12),
    ARM_SPRING = taps(18, 0.4, 16);
function sprung(keys, x, h) {
    let s = 0;
    for (let i = 0; i < h.length; i++) s += h[i] * track(keys, x - (i + 0.5) * TAP);
    return s;
}
// a track's speed over its last w seconds: smooth even where a key stops it dead (a hit)
function vel(keys, x, w) {
    return keys ? (track(keys, x) - track(keys, x - w)) / w : 0;
}

// The hips' own channels a key may have besides poses.mjs's: dip (the hips lower, the knees bend), sway (to
// his right) and fwd (to his front), in body heights; and ease, how he comes into the key ("in": faster and
// faster, a fall; "out": slowing, a rise), one name for all its numbers or one by number ({ lift: "in" }).
// hop: the height his middle flies at, from where it is when he stands: a throw's parabola (up "out", down
// "in"); the ground stops him wherever it is under him, so below 0 it only lets him lie (lift, the gap under
// his lowest point, stays for the small bounces)
// the eases a key may name (motion.mjs)
const EASES = Object.keys(EASE);
const EXTRA = { dip: [-0.05, 0.16], sway: [-0.45, 0.45], fwd: [-0.45, 0.45], hop: [-0.6, 0.6] };

// Keys to tracks, as poses.mjs's tracksOf (the same checks: a bad message never breaks the drawing), plus the
// hips' channels, the eases and where his feet step
export function tracksOf(keys, own) {
    const K = plainTracks(keys, own);
    if (!K) return null;
    K.real = true;
    const ks = [];
    let last = -1;
    for (const k of own ? keys : keys.slice(0, 24))
        if (k && typeof k.t === "number" && k.t >= 0 && k.t > last && (own || k.t <= 8)) {
            ks.push(k);
            last = k.t;
        }
    for (const c in EXTRA) {
        const pts = ks.filter((k) => Number.isFinite(k[c])).map((k) => [k.t, clamp(k[c], EXTRA[c][0], EXTRA[c][1])]);
        if (pts.length) K[c] = (pts[0][0] > 0 ? [[0, 0]] : []).concat(pts, [[K.len, 0]]);
    }
    for (const k of ks) {
        if (!k.ease) continue;
        for (const c in K) {
            const e = typeof k.ease === "string" ? k.ease : k.ease[c];
            if (c === "mood" || !Array.isArray(K[c]) || !EASES.includes(e)) continue;
            const i = K[c].findIndex((p) => p[0] === k.t);
            if (i > 0) K[c][i - 1][2] = e;
        }
    }
    K.feet = steps(K.turn);
    return K;
}

// Where his feet stand while he turns: each turn of more than STEP_MIN is two steps, the foot on the turn's
// side first, to where the turn comes to rest (so an overshoot is a twist over planted feet). Per foot (his
// left, his right): a, the stance's turn, and h, the foot's height in its step
function steps(pts) {
    if (!pts) return null;
    const feet = [0, 1].map(() => ({ a: [[0, 0]], h: [[0, 0]] }));
    const push = (list, t, v) => list.push([Math.max(t, list[list.length - 1][0] + 0.001), v]);
    let at = 0;
    for (let i = 1; i < pts.length; i++) {
        if (Math.abs(pts[i][1] - pts[i - 1][1]) <= STEP_MIN) continue;
        let j = i;
        while (j + 1 < pts.length && Math.abs(pts[j + 1][1] - pts[j][1]) <= STEP_MIN) j++;
        const to = pts[j][1],
            d = to - at,
            t0 = pts[i - 1][0],
            len = Math.max(pts[i][0] - t0, 0.12),
            lead = d > 0 ? 1 : 0;
        if (Math.abs(d) < 0.02) continue;
        [lead, 1 - lead].forEach((f, n) => {
            // one after the other: a foot is always on the ground
            const a = t0 + len * (n ? 0.5 : 0),
                b = t0 + len * (n ? 1 : 0.5);
            push(feet[f].a, a, at);
            push(feet[f].a, b, to);
            push(feet[f].h, a, 0);
            push(feet[f].h, (a + b) / 2, clamp(0.02 + 0.03 * Math.abs(d), 0.02, 0.055));
            push(feet[f].h, b, 0);
        });
        at = to;
    }
    return feet;
}

function boxLow(xf, B) {
    let lo = 1e9;
    for (const x of [-W / 2, W / 2])
        for (const y of [B, B + H]) for (const z of [-D / 2, D / 2]) lo = Math.min(lo, xf.pt([x, y, z])[1]);
    return lo;
}

// An arm whose wrist would go into the ground turns to the nearest angle that keeps it out
function armsClear(o, xf) {
    [-1, 1].forEach((sx) => {
        const c = sx > 0 ? "armR" : "armL",
            q = o[c];
        if (!q || q.a === undefined) return;
        const high = (a) => xf.pt(idleArm(sx, a, q.bend).p)[1] >= 0.02;
        if (high(q.a)) return;
        for (let d = 0.15; d < 3.4; d += 0.15)
            for (const to of [q.a + d, q.a - d]) {
                if (to < -0.3 || to > 3.1 || !high(to)) continue;
                // between the last angle in the ground and this one: the edge
                let bad = to > q.a ? to - 0.15 : to + 0.15,
                    ok = to;
                for (let n = 0; n < 5; n++) {
                    const mid = (bad + ok) / 2;
                    if (high(mid)) ok = mid;
                    else bad = mid;
                }
                o[c] = Object.assign({}, q, { a: ok });
                return;
            }
    });
}

// The idle's slow shift of his weight from one leg to the other (the hips' sway, in body heights): he stays
// a while on each
function weight(t) {
    return 0.04 * Math.tanh(2.2 * Math.sin((TAU * t) / 11));
}

// Puts the pose o on its feet. base: the turn the face adds after (his rest turn and the drag). R: g (1
// standing, 0 in the air or lying: free), roll and lean (the box's), rollLead and leanLead (what the hips
// answer: the lean before the spring), sway, fwd, dip, lift, hop, vx, vz (the hips' speed, the top trails it),
// footA and footH (each foot's stance turn from base, and its height)
function stand(o, base, R) {
    const g = R.g,
        T = o.turn + base,
        B = LEG + (o.bob || 0);
    // standing he rocks about his hips; in the air he turns about his middle
    o.fc = LEG + (1 - g) * (H / 2);
    o.pv = [LEG, 0];
    const hip = (lean) => HIP_MAX * Math.tanh((BALANCE * Math.sin(lean) * (H / 2)) / HIP_MAX);
    const bx = g * hip(R.rollLead) + R.sway,
        bz = -g * hip(R.leanLead) + R.fwd;
    o.roll = R.roll + g * clamp(0.2 * R.vx, -0.07, 0.07);
    o.lean = R.lean - g * clamp(0.2 * R.vz, -0.07, 0.07);
    const sh = rotY(T, [bx, 0, bz]);
    o.pos = [HOME[0] + sh[0], 0, HOME[2] + sh[2]];
    const oo = Object.assign({}, o, { turn: T });
    // lying, he rests on his box and his feet: his arms stay out of the ground (armsClear), they do not lift him
    const air = Math.max(R.lift - lowest(Object.assign({}, oo, { armL: undefined, armR: undefined })), R.hop ?? -9);
    if (g < 0.001) {
        o.pos[1] = air;
        oo.pos = o.pos;
        armsClear(o, bodyXf(oo));
        return;
    }
    const xf = bodyXf(oo),
        feet = [];
    // the hips come down until no leg is longer than a leg
    let y = -R.dip;
    [-1, 1].forEach((sx, i) => {
        const st = base + R.footA[i],
            p = rotY(st, [(sx * W) / 4, 0, 0]),
            at = [HOME[0] + p[0], R.footH[i], HOME[2] + p[2]],
            hp = xf.pt([(sx * W) / 4, B + 0.05, 0]);
        const far = (hp[0] - at[0]) * (hp[0] - at[0]) + (hp[2] - at[2]) * (hp[2] - at[2]);
        y = Math.min(y, at[1] + ANKLE + Math.sqrt(Math.max(0, LEG_MAX * LEG_MAX - far)) - hp[1]);
        feet.push({ at: at, st: st });
    });
    // the box never goes into the ground
    y = Math.max(y, -boxLow(xf, B));
    o.pos[1] = g * y + (1 - g) * air;
    oo.pos = o.pos;
    const xf2 = bodyXf(oo);
    if (g < 0.999) armsClear(o, xf2);
    [-1, 1].forEach((sx, i) => {
        const kl = legK(o, sx),
            f = feet[i];
        // free, the foot hangs under its hip (as body.mjs draws it with none given)
        const free = xf2.pt([(sx * W) / 4, kl * B, kl * (D / 2 + LEG * 1.2)]);
        o[sx > 0 ? "footR" : "footL"] = {
            p: mix3(free, f.at, g),
            f: n3(mix3(xf2.dir(n3([0, kl, 1 - kl])), rotY(f.st, [0, 0, 1]), g)),
            u: n3(mix3(xf2.dir(n3([0, 1 - kl, -kl])), [0, 1, 0], g)),
        };
    });
}

// A move's tracks K (tracksOf) at x seconds on the idle pose o, t seconds into the idle; base as stand()'s,
// up as idle()'s
export function keyPose(o, K, x, base, t, up) {
    const at = (c, d) => (K[c] ? track(K[c], x) : d);
    const flip = at("flip", 0),
        rollK = at("roll", 0),
        leanK = at("lean", 0),
        lift = at("lift", 0),
        hop = at("hop", -9),
        legs = at("legs", 0);
    // on his feet: not in the air, not turned over, not sitting
    const g =
        (1 - s01(lift / 0.04)) *
        (1 - s01(hop / 0.08)) *
        (1 - s01((Math.abs(near(flip)) - 0.3) / 0.8)) *
        (1 - s01((Math.abs(near(rollK)) - 0.3) / 0.8)) *
        (1 - s01(legs / 0.5));
    o.turn += at("turn", 0);
    o.flip = flip;
    o.sq = at("sq", 1);
    o.legs = legs;
    // the arms come after the body on a soft spring, the forearm trailing; they float up when he drops, fly
    // out when he spins, and swing against a roll
    const vy = vel(K.lift, x, 0.1) + vel(K.hop, x, 0.1) - vel(K.dip, x, 0.1),
        vr = vel(K.roll, x, 0.1),
        vt = vel(K.turn, x, 0.12);
    [-1, 1].forEach((sx) => {
        const c = sx > 0 ? "armR" : "armL",
            cur = o[c] || {},
            a =
                (K[c] ? sprung(K[c], x, ARM_SPRING) : (cur.a ?? 0.45)) +
                clamp(-0.45 * vy, -0.35, 0.8) +
                clamp(sx * 0.07 * vr, -0.5, 0.5) +
                clamp(0.06 * Math.abs(vt), 0, 0.6);
        o[c] = Object.assign({}, K[c] ? { bend: 0.15 - clamp(0.07 * vel(K[c], x, 0.08), -0.5, 0.5) } : cur, {
            a: clamp(a, -0.3, 3.1),
        });
    });
    Object.assign(o.screen, MOODS[step(K.mood, x)] || {});
    stand(o, base, {
        g: g,
        // the hips answer the lean at once, the box follows on its spring: the lean starts from below
        roll: K.roll ? rollK + g * (sprung(K.roll, x, BOX_SPRING) - rollK) : 0,
        lean: K.lean ? leanK + g * (sprung(K.lean, x, BOX_SPRING) - leanK) : 0,
        rollLead: rollK,
        leanLead: leanK,
        sway: at("sway", 0) + g * (up ?? 1) * weight(t),
        fwd: at("fwd", 0),
        dip: at("dip", 0),
        lift: lift,
        hop: hop,
        vx: vel(K.sway, x, 0.1),
        vz: vel(K.fwd, x, 0.1),
        footA: K.feet ? [track(K.feet[0].a, x), track(K.feet[1].a, x)] : [0, 0],
        footH: K.feet ? [track(K.feet[0].h, x), track(K.feet[1].h, x)] : [0, 0],
    });
    o.real = true;
    // his shadow comes in and goes with the move
    o.shadow = smooth(Math.min(1, x / 0.25, (K.len - x) / 0.25));
}

// The idle pose o (t seconds in) on planted feet: his sway is a twist over them, his weight shifts from a leg
// to the other. A: the lean to listen (attendStep), G: the pointer's hold (grabStep), yaw: the drag's turn,
// T: the pose while he thinks (attendStep too), up: how long he has stood (0 just up from a dance, a seat or
// the board: his weight is still in the middle; 1 after a moment)
const CHIN = [0.19, LEG + 0.2, D / 2 + 0.07];
export function idle(o, t, base, A, G, yaw, T, up) {
    const aw = A ? A.w : 0,
        top = A ? A.top : 0,
        th = T ? T.w : 0,
        thTop = T ? T.top : 0,
        thArm = T ? clamp(T.arm, 0, 1) : 0,
        ws = (up ?? 1) * (1 - thArm) * weight(t),
        held = G ? G.arm : 0,
        g = G ? 1 - s01(G.lift / 0.03) : 1;
    // listening: he leans to the chat he faces, his head cocked, a hand up by his ear
    if (A && Math.abs(A.arm) > 0.001)
        o.armR = { a: (o.armR.a ?? 0.45) + (2.3 - 0.45) * A.arm, bend: (o.armR.bend || 0) + 0.55 * A.arm };
    // thinking: his weight on his right leg, the box cocked and leaning back, a hand at his chin, his eyes up
    // one way then the other, his free foot tapping now and then
    let tap = 0;
    if (thArm > 0.001) {
        const I = idleArm(1, o.armR.a ?? 0.45, o.armR.bend);
        o.armR = { wr: mix3(I.p, CHIN, thArm), hd: n3(mix3(I.hd, [-0.4, 0.9, -0.1], thArm)), tilt: 0 };
        o.armL = Object.assign({}, o.armL, { a: (o.armL.a ?? 0.45) - 0.2 * thArm });
        const p = t % 3.4;
        tap = thArm * 0.024 * (p < 1.2 ? Math.max(0, Math.sin(TAU * 2.5 * p)) : 0);
        if (thArm > 0.5) {
            // up to one side, a quick look to the other every few seconds
            const side = 2 * s01(((t % 5.2) - 2.6) / 0.14) - 1 - 2 * s01(((t % 5.2) - 5.06) / 0.14);
            Object.assign(o.screen, { eyes: "open", mouth: "flat", look: [0.03 * side, -0.02] });
        }
    }
    // held: startled, his arms out
    if (held > 0.001)
        for (const c of ["armL", "armR"])
            if (!o[c].wr) o[c] = Object.assign({}, o[c], { a: clamp((o[c].a ?? 0.45) + 1.2 * held, -0.3, 3.1) });
    if (G && (G.held || G.air)) Object.assign(o.screen, MOODS.surprised);
    o.sq = (o.sq || 1) * (G ? G.sq : 1);
    stand(o, base, {
        g: g,
        roll: (o.roll || 0) + 0.9 * ws - 0.05 * top + thTop * (0.1 + 0.014 * Math.sin((TAU * t) / 3.4)),
        lean: (o.lean || 0) + 0.17 * top - 0.07 * thTop,
        rollLead: -0.05 * aw + 0.1 * th,
        leanLead: 0.17 * aw - 0.07 * th,
        sway: g * ws,
        fwd: 0,
        dip: (G ? G.dip : 0) + 0.012 * Math.max(0, aw) + 0.2 * Math.abs(ws) + 0.01 * Math.max(0, th),
        lift: G ? G.lift : 0,
        vx: 0,
        vz: 0,
        footA: G ? [G.fy[0] - yaw, G.fy[1] - yaw] : [0, 0],
        footH: [(G ? G.fh[0] : 0) + tap, G ? G.fh[1] : 0],
    });
}

// Rising out of his seat into a move (poses.mjs's rise; w and u as it takes them): his feet swing in from where
// they lay and are planted under him before he is up, so he stands up on them
export function riseFeet(o, base, w, u) {
    if (!o.footL || !o.footR) return;
    const k = w * (1 - s01(u)),
        e = s01((k - 0.3) / 0.6),
        xf = bodyXf(Object.assign({}, o, { turn: o.turn + base })),
        B = LEG + (o.bob || 0);
    [-1, 1].forEach((sx) => {
        const c = sx > 0 ? "footR" : "footL",
            kl = legK(o, sx),
            f = o[c],
            p = mix3(f.p, xf.pt([(sx * W) / 4, kl * B, kl * (D / 2 + LEG * 1.2)]), e);
        p[1] += 0.035 * Math.sin(Math.PI * e);
        o[c] = {
            p: p,
            f: n3(mix3(f.f, xf.dir(n3([0, kl, 1 - kl])), e)),
            u: n3(mix3(f.u, xf.dir(n3([0, 1 - kl, -kl])), e)),
        };
    });
}

// The lean to listen, on a spring so it can turn back at any time: w (the hips, first), top (the box, after)
// and arm (the hand, last). It starts the other way for a moment: the wind-up
export function attendInit() {
    return { on: false, since: 9, w: 0, v: 0, top: 0, arm: 0 };
}
export function attendStep(S, dt, on) {
    if (on !== S.on) {
        S.on = on;
        S.since = 0;
    }
    S.since += dt;
    const to = on ? (S.since < 0.12 ? -0.25 : 1) : S.since < 0.1 ? 1.15 : 0;
    // 14 rad/s, damping ratio 0.55: past the pose by about a tenth, then back
    S.v += (196 * (to - S.w) - 15.4 * S.v) * dt;
    S.w += S.v * dt;
    S.top += (S.w - S.top) * Math.min(1, dt / 0.09);
    S.arm += (Math.max(0, S.w) - S.arm) * Math.min(1, dt / 0.16);
}

// The pointer picks him up and lets him go: lift (off the ground), sq and dip (the landing's squash, the
// knees taking it), arm (startled), and his feet: fy, each foot's turn (they trail in the air, and step
// after his turn on the ground), fh its height
export function grabInit() {
    return {
        held: false,
        air: false,
        lift: 0,
        vy: 0,
        sq: 1,
        vs: 0,
        dip: 0,
        vd: 0,
        arm: 0,
        va: 0,
        wait: 0,
        fy: [0, 0],
        fh: [0, 0],
        st: null,
        last: 0,
    };
}
export function grabStep(S, dt, held, yaw, yawVel) {
    S.held = held;
    if (held) {
        // a spring to the hand, a little off the ground
        S.vy += (260 * (0.075 - S.lift) - 19 * S.vy) * dt;
        S.lift = Math.max(0, S.lift + S.vy * dt);
        S.air = true;
    } else if (S.air) {
        // let go: he falls faster and faster
        S.vy -= 7.5 * dt;
        S.lift += S.vy * dt;
        if (S.lift <= 0) {
            // the ground stops him: the squash and the knees take the speed he had
            S.vs += 4.6 * S.vy;
            S.vd -= 1.5 * S.vy;
            S.lift = 0;
            S.vy = 0;
            S.air = false;
            S.wait = 0.16;
        }
    }
    S.wait = Math.max(0, S.wait - dt);
    S.vs += (900 * (1 - S.sq) - 21 * S.vs) * dt;
    S.sq += S.vs * dt;
    S.vd += (484 * -S.dip - 22 * S.vd) * dt;
    S.dip += S.vd * dt;
    // the arms: up while he is held, higher as he drops, then down past rest and back
    S.va += (225 * ((held ? 1 : S.air ? 1.35 : 0) - S.arm) - 12 * S.va) * dt;
    S.arm += S.va * dt;
    if (S.air) {
        for (const i of [0, 1]) S.fy[i] += (yaw - S.fy[i]) * Math.min(1, dt / (i ? 0.09 : 0.06));
        S.fh = [0, 0];
        S.st = null;
        return;
    }
    const s = S.st;
    if (s) {
        s.u = Math.min(1, s.u + dt / 0.13);
        S.fy[s.i] = s.from + (s.to - s.from) * smooth(s.u);
        S.fh[s.i] = s.h * Math.sin(Math.PI * s.u);
        if (s.u >= 1) {
            S.last = s.i;
            S.st = null;
        }
        return;
    }
    // a foot too far from his turn steps after it, the other one next
    const e = [Math.abs(yaw - S.fy[0]), Math.abs(yaw - S.fy[1])],
        i = e[S.last] > e[1 - S.last] + 0.05 ? S.last : 1 - S.last;
    if (S.wait <= 0 && (e[i] > 0.3 || (Math.abs(yawVel) < 0.6 && e[i] > 0.03)))
        S.st = {
            i: i,
            u: 0,
            from: S.fy[i],
            to: yaw + clamp(yawVel * 0.08, -0.3, 0.3),
            h: clamp(0.015 + 0.05 * e[i], 0.015, 0.05),
        };
}
// he hangs or has just landed: his turn back waits; and something of the two still moves (full paint rate)
export function grabHolds(S) {
    return S.air || S.wait > 0;
}
export function busy(A, G) {
    return (
        G.air ||
        G.st !== null ||
        Math.abs(G.vs) + Math.abs(G.vd) + Math.abs(G.va) + Math.abs(A.v) > 0.02 ||
        Math.abs(A.w - A.arm) > 0.01
    );
}

// The dance and the skateboard: the box trails what the hips do, he stretches as he flies and squashes as the
// ground stops him, his hands trail. p1 and p2: the same pose LAG and 2 LAG seconds earlier
export const LAG = 0.05;
export function follow(o, p1, p2) {
    if (!o.pos || !p1.pos || !p2.pos) return;
    const hy = (q) => q.pos[1] + (q.bob || 0),
        vx = (o.pos[0] - p1.pos[0]) / LAG,
        vz = (o.pos[2] - p1.pos[2]) / LAG,
        vy = (hy(o) - hy(p1)) / LAG,
        acc = (vy - (hy(p1) - hy(p2)) / LAG) / LAG;
    // the hips' speed in his own frame (x to his right, z to his front)
    const c = Math.cos(o.turn),
        s = Math.sin(o.turn),
        bx = vx * c - vz * s,
        bz = vx * s + vz * c;
    o.roll = (o.roll || 0) + clamp(0.09 * bx, -0.08, 0.08);
    o.lean = (o.lean || 0) - clamp(0.07 * bz, -0.06, 0.06);
    o.sq = clamp((o.sq || 1) * (1 + clamp(0.05 * Math.abs(vy), 0, 0.06) - clamp(0.003 * acc, 0, 0.1)), 0.7, 1.3);
    for (const k of ["armL", "armR"]) {
        const q = o[k];
        if (q?.wr)
            o[k] = Object.assign({}, q, {
                wr: [
                    q.wr[0] - clamp(0.03 * bx, -0.04, 0.04),
                    q.wr[1] - clamp(0.04 * vy, -0.05, 0.05),
                    q.wr[2] - clamp(0.03 * bz, -0.04, 0.04),
                ],
            });
        else if (q?.a !== undefined) o[k] = Object.assign({}, q, { a: clamp(q.a - 0.35 * vy, -0.3, 3.1) });
    }
}

// The named moves played with weight (the others keep moves.mjs's keys, and still get keyPose's balance): the
// same lengths and the same moments (the faces of the gags, the comic freeze frames) as moves.mjs's
// biome-ignore format: tables of keys and data read best as rows
export const MOVES = {
    // hey: winds up away from the viewer, whips round past him and settles; breathes in, back and down, then
    // throws the HEY ! at him, arms flying, and holds
    "hey": [{ "t": 0.12, "turn": 0.12, "dip": 0.035, "sq": 0.96, "armL": 0.3, "armR": 0.3 },
            { "t": 0.32, "turn": -1.02, "dip": 0, "sq": 1.04, "armL": 0.8, "armR": 0.8 },
            { "t": 0.46, "turn": -0.86, "sq": 0.98, "armL": 0.4, "armR": 0.4 },
            { "t": 0.6, "turn": -0.9, "sq": 1, "roll": 0, "lean": 0 },
            { "t": 1.12, "turn": -0.9, "lean": 0, "dip": 0, "sq": 1 },
            { "t": 1.26, "lean": -0.1, "dip": 0.04, "sq": 0.94, "armL": 0.25, "armR": 0.25 },
            { "t": 1.36, "lean": 0.17, "dip": 0, "sq": 1.08, "roll": 0.1, "armL": 1.5, "armR": 1.9, "ease": "out" },
            { "t": 1.5, "lean": 0.11, "sq": 0.98, "roll": 0.08, "armL": 1.2, "armR": 1.6 },
            { "t": 1.62, "lean": 0.12, "sq": 1 },
            { "t": 1.9, "turn": -0.9, "roll": 0.07, "lean": 0.1, "armL": 1.1, "armR": 1.5 }],
    // rizz: a small wind-up, the pivot past the viewer and back, then as the face lands he drops back into the
    // cool lean, hips first, a hand on his hip
    "rizz": [{ "t": 0.12, "turn": 0.07, "dip": 0.03, "sq": 0.97 },
             { "t": 0.3, "turn": -0.4, "dip": 0, "sq": 1.02 },
             { "t": 0.44, "turn": -0.3 },
             { "t": 0.55, "turn": -0.32, "roll": 0, "lean": 0 },
             { "t": 0.68, "lean": -0.13, "roll": 0.1, "sq": 0.97, "dip": 0.02, "armL": 0.3, "armR": 0.85 },
             { "t": 0.84, "lean": -0.08, "roll": 0.07, "sq": 1.01, "dip": 0.01 },
             { "t": 1.5, "lean": -0.09, "roll": 0.075, "sq": 1, "armR": 0.8 },
             { "t": 2.1, "turn": -0.32, "roll": 0.06, "lean": -0.07, "dip": 0.01, "armL": 0.3, "armR": 0.85 }],
    // looks one way then the other: each time a small wind-up, his feet step round, he cranes to see
    "look_around": [{ "t": 0.12, "turn": 0.1, "dip": 0.02 },
                    { "t": 0.42, "turn": -0.92, "dip": 0, "lean": 0.12, "roll": -0.05, "armL": 0.7, "armR": 0.5 },
                    { "t": 0.58, "turn": -0.8, "lean": 0.1 },
                    { "t": 1.0, "turn": -0.84, "lean": 0.11, "roll": -0.04, "dip": 0 },
                    { "t": 1.14, "turn": -0.95, "dip": 0.025, "lean": 0.03 },
                    { "t": 1.58, "turn": 0.92, "dip": 0, "lean": 0.14, "roll": 0.05, "armL": 0.5, "armR": 0.8 },
                    { "t": 1.74, "turn": 0.8, "lean": 0.11 },
                    { "t": 2.2, "turn": 0.85, "lean": 0.13, "roll": 0.04, "mood": "surprised" },
                    { "t": 2.45, "turn": 0.9, "lean": -0.05, "sq": 1.04 },
                    { "t": 2.7, "turn": 0, "lean": 0, "roll": 0, "sq": 1, "mood": "happy" }],
    // spin: winds up the other way, knees bent, then round once on his feet in quick steps, the foot on the
    // turn's side first each time, his arms flung out; he goes past the turn (a twist over planted feet), and
    // comes back
    "spin": [{ "t": 0.15, "turn": -0.24, "dip": 0.05, "sq": 0.94, "armL": 0.9, "armR": 0.25 },
             { "t": 0.34, "turn": 1.57, "dip": 0.02, "sq": 1.03, "armL": 0.6, "armR": 0.9 },
             { "t": 0.5, "turn": 3.14, "dip": 0.03, "sq": 1 },
             { "t": 0.66, "turn": 4.71, "dip": 0.02 },
             { "t": 0.84, "turn": 6.5, "dip": 0.045, "sq": 0.95, "roll": -0.05, "armL": 1.1, "armR": 0.7 },
             { "t": 0.98, "turn": 6.25, "dip": 0, "sq": 1.03, "roll": 0.02 },
             { "t": 1.1, "turn": 6.283, "sq": 1, "roll": 0 }],
    "backflip": flipKeys(-1),
    "frontflip": flipKeys(1),
};
// A flip (s: 1 forward, -1 backward): the crouch on bent knees, arms back; he explodes up stretched, arms
// thrown; his middle flies a throw's parabola (hop) while he turns about it, legs tucked; down faster and
// faster, feet first; the knees take the landing, squashed, a little past upright; up out of it, arms out
// for his balance
// biome-ignore format: tables of keys and data read best as rows
function flipKeys(s) {
    const up = s < 0 ? 2.9 : 0.3, mood = s < 0 ? "happy" : "surprised";
    return [{ "t": 0.3, "dip": 0.09, "sq": 0.86, "hop": 0, "legs": 0, "flip": -s * 0.14, "armL": 3 - up, "armR": 3 - up },
            { "t": 0.4, "dip": 0, "sq": 1.14, "hop": 0, "legs": 0, "flip": s * 0.2, "armL": up, "armR": up, "mood": mood },
            { "t": 0.56, "legs": 0.9 },
            { "t": 0.76, "hop": 0.2, "flip": s * 3.2, "sq": 1, "armL": 2.3, "armR": 2.3, "ease": { "hop": "out" } },
            { "t": 0.93, "legs": 0.9 },
            { "t": 1.07, "legs": 0 },
            { "t": 1.12, "hop": 0, "legs": 0, "flip": s * 6.12, "sq": 1.08, "armL": 2.6, "armR": 2.6, "mood": "happy", "ease": { "hop": "in" } },
            { "t": 1.19, "dip": 0.09, "sq": 0.84, "flip": s * 6.38, "armL": 0.9, "armR": 0.9 },
            { "t": 1.36, "dip": 0, "sq": 1.05, "flip": s * 6.22, "armL": 1.7, "armR": 1.7 },
            { "t": 1.6, "sq": 1, "flip": s * 6.283, "armL": 0.45, "armR": 0.45 }];
}

// The falls, as acts.mjs's fallKeys (s: the side of the pull; the hit at the same time, up again at the same
// time) with weight: he tips slowly, arms windmilling, then faster and faster; the hit squashes him for a few
// frames, he bounces once, his legs and arms keep going and flop; he lies there; to get up he winds up the
// other way, rocks onto his feet past upright, knees bent, and settles
// biome-ignore format: tables of keys and data read best as rows
export function fallKeys(kind, s) {
    // the bounce after a hit at t on the channel c (its value lying: v), then lying still until t1
    const thud = (t, c, v, back) => [{ "t": t + 0.04, "sq": 0.8 },
                                     { "t": t + 0.14, "sq": 1.07, "lift": 0.05, [c]: v - back, "ease": { "lift": "out" } },
                                     { "t": t + 0.26, "sq": 0.93, "lift": 0, [c]: v, "ease": { "lift": "in" } },
                                     { "t": t + 0.38, "sq": 1.02, "armL": 2.5, "armR": 2.5 },
                                     { "t": t + 0.5, "sq": 1, "mood": "tired" }];
    // up from lying on c at v, between t and t + 0.8: the wind-up (further over by w), the swing onto his
    // feet past upright (to end + over), back, and still
    const up = (t, c, v, w, end, over) => [{ "t": t + 0.18, [c]: v + w, "sq": 0.97, "armL": 2.95, "armR": 2.95 },
                                           { "t": t + 0.48, [c]: end + over, "lift": 0, "legs": 0, "dip": 0.06, "sq": 0.93, "armL": 1.3, "armR": 1.3, "sway": 0, "fwd": 0 },
                                           { "t": t + 0.64, [c]: end - over * 0.35, "dip": 0, "sq": 1.04, "armL": 0.8, "armR": 0.8 },
                                           { "t": t + 0.8, [c]: end, "sq": 1, "armL": 0.45, "armR": 0.45 }];
    switch (kind) {
    case "back": return [{ "t": 0.15, "flip": -0.16, "sq": 1.03, "armL": 2.2, "armR": 1.6, "mood": "surprised" },
                         { "t": 0.4, "flip": -P, "lift": 0, "sq": 0.84, "legs": 0.3, "fwd": -0.14, "armL": 2.9, "armR": 2.9, "ease": "in" }]
                 .concat(thud(0.4, "flip", -P, -0.1), [{ "t": 0.56, "legs": 0.75 }, { "t": 1.0, "legs": 0.1 },
                         { "t": 1.5, "flip": -P, "lift": 0, "sq": 1, "legs": 0.1, "fwd": -0.14, "armL": 2.4, "armR": 2.4, "mood": "tired" },
                         { "t": 1.6, "legs": 0.5 }], up(1.5, "flip", -P, -0.28, 0, 0.16)).sort((a, b) => a.t - b.t);
    case "belly": return [{ "t": 0.15, "flip": 0.16, "sq": 1.03, "armL": 1.6, "armR": 2.2, "mood": "surprised" },
                          { "t": 0.4, "flip": P, "lift": 0, "sq": 0.84, "fwd": 0.14, "armL": 2.7, "armR": 2.7, "ease": "in" }]
                  .concat(thud(0.4, "flip", P, 0.09),
                          [{ "t": 1.5, "flip": P, "lift": 0, "sq": 1, "fwd": 0.14, "armL": 2.4, "armR": 2.4, "mood": "tired" }],
                          up(1.5, "flip", P, 0.06, 0, -0.14));
    case "side": return [{ "t": 0.15, "roll": s * 0.18, "sq": 1.03, "armL": s > 0 ? 1.0 : 2.3, "armR": s > 0 ? 2.3 : 1.0, "mood": "surprised" },
                         { "t": 0.4, "roll": s * P, "lift": 0, "sq": 0.84, "sway": -s * 0.14, "armL": 2.9, "armR": 2.9, "ease": "in" }]
                 .concat(thud(0.4, "roll", s * P, s * 0.1),
                         [{ "t": 1.5, "roll": s * P, "lift": 0, "sq": 1, "sway": -s * 0.14, "armL": 2.4, "armR": 2.4, "mood": "tired" }],
                         up(1.5, "roll", s * P, s * 0.24, 0, -s * 0.15));
    // he is thrown up, rolls over once about his middle as it flies its parabola, legs tucked (he goes
    // through upright lower than he stands), and lands on his side
    case "roll": return [{ "t": 0.07, "roll": s * 0.12, "hop": 0, "legs": 0, "sq": 1.04, "armL": 2.0, "armR": 2.0, "mood": "surprised" },
                         { "t": 0.25, "roll": s * 2.4, "hop": 0.14, "legs": 0.9, "sq": 1, "sway": -s * 0.06, "ease": { "hop": "out" } },
                         { "t": 0.47, "legs": 0.9 },
                         { "t": 0.55, "roll": s * (TAU + P), "hop": -0.42, "lift": 0, "legs": 0.3, "sq": 0.84, "sway": -s * 0.16, "armL": 2.9, "armR": 2.9, "ease": { "hop": "in" } }]
                 .concat(thud(0.55, "roll", s * (TAU + P), s * 0.08),
                         [{ "t": 0.8, "legs": 0 }, { "t": 1.5, "roll": s * (TAU + P), "hop": -0.42, "lift": 0, "sq": 1, "sway": -s * 0.16, "armL": 2.4, "armR": 2.4, "mood": "tired" }],
                         up(1.5, "roll", s * (TAU + P), s * 0.24, s * TAU, -s * 0.15)).sort((a, b) => a.t - b.t);
    // head first: he wobbles on his head, legs kicking (gag()), topples onto his back and the swing takes him
    // up onto his feet
    case "head": return [{ "t": 0.14, "flip": 0.2, "sq": 1.03, "dip": 0.02, "armL": 2.0, "armR": 2.0, "mood": "surprised" },
                         { "t": 0.4, "flip": Math.PI, "turn": 0.6, "lift": 0, "sq": 0.82, "fwd": 0.1, "armL": 2.9, "armR": 2.9, "ease": "in" },
                         { "t": 0.44, "sq": 0.78 },
                         { "t": 0.54, "sq": 1.08, "lift": 0.04, "roll": 0, "ease": { "lift": "out" } },
                         { "t": 0.64, "sq": 0.94, "lift": 0, "roll": 0.09, "ease": { "lift": "in" } },
                         { "t": 0.8, "sq": 1.01, "roll": -0.07 }, { "t": 0.98, "sq": 1, "roll": 0.05 }, { "t": 1.16, "roll": -0.03 },
                         { "t": 1.35, "flip": Math.PI, "turn": 0.6, "roll": 0, "fwd": 0.1, "mood": "tired" },
                         { "t": 1.5, "flip": Math.PI - 0.1 },
                         { "t": 1.72, "flip": 3 * P - 0.25, "sq": 0.9, "armL": 2.6, "armR": 2.6, "ease": "in" },
                         { "t": 2.0, "flip": TAU + 0.15, "turn": 0.2, "lift": 0, "dip": 0.07, "sq": 0.92, "fwd": 0, "armL": 1.3, "armR": 1.3 },
                         { "t": 2.1, "flip": TAU - 0.05, "dip": 0, "sq": 1.04 },
                         { "t": 2.2, "flip": TAU, "turn": 0, "sq": 1, "armL": 0.45, "armR": 0.45 }];
    // on his back with a big bounce and a small one, stars round his head; up on wobbly legs
    case "dizzy": return [{ "t": 0.15, "flip": -0.16, "sq": 1.03, "armL": 2.2, "armR": 1.6, "mood": "surprised" },
                          { "t": 0.4, "flip": -P, "lift": 0, "sq": 0.82, "legs": 0.3, "fwd": -0.14, "armL": 2.9, "armR": 2.9, "ease": "in" },
                          { "t": 0.44, "sq": 0.78 },
                          { "t": 0.58, "lift": 0.14, "flip": -1.28, "sq": 1.08, "legs": 0.8, "armL": 3.05, "armR": 3.05, "ease": { "lift": "out" } },
                          { "t": 0.74, "lift": 0, "flip": -P, "sq": 0.88, "mood": "dizzy", "ease": { "lift": "in" } },
                          { "t": 0.82, "lift": 0.035, "sq": 1.04, "legs": 0.5, "ease": { "lift": "out" } },
                          { "t": 0.9, "lift": 0, "sq": 0.96, "ease": { "lift": "in" } },
                          { "t": 1.02, "sq": 1, "legs": 0.15, "armL": 2.5, "armR": 2.5 },
                          { "t": 2.0, "flip": -P, "lift": 0, "sq": 1, "legs": 0.1, "fwd": -0.14, "armL": 2.4, "armR": 2.4, "mood": "dizzy" },
                          { "t": 2.18, "flip": -P - 0.26, "legs": 0.85, "sq": 0.97, "armL": 3.0, "armR": 3.0 },
                          { "t": 2.42, "flip": 0.14, "roll": 0.1, "legs": 0, "lift": 0, "dip": 0.06, "sq": 0.93, "fwd": 0, "armL": 1.4, "armR": 1.0 },
                          { "t": 2.56, "flip": -0.04, "roll": -0.08, "dip": 0, "sq": 1.03, "armL": 0.9, "armR": 1.3 },
                          { "t": 2.7, "flip": 0, "roll": 0, "sq": 1, "armL": 0.45, "armR": 0.45 }];
    // on his bottom: his feet shoot out from under him, he lands sitting with a small bounce, his arms after;
    // up: he rocks back, pops up off his hands, tucks his legs under and drops onto bent knees
    default: return [{ "t": 0.12, "flip": -0.1, "sq": 1.03, "armL": 1.9, "armR": 1.9, "mood": "surprised" },
                     { "t": 0.24, "lift": 0.14, "legs": 0.6, "flip": -0.16, "ease": { "lift": "out" } },
                     { "t": 0.4, "lift": 0, "legs": 1, "flip": -0.12, "sq": 0.82, "armL": 1.2, "armR": 1.2, "ease": { "lift": "in" } },
                     { "t": 0.44, "sq": 0.78 },
                     { "t": 0.53, "sq": 1.06, "lift": 0.03, "armL": 1.9, "armR": 1.9, "ease": { "lift": "out" } },
                     { "t": 0.63, "sq": 0.95, "lift": 0, "ease": { "lift": "in" } },
                     { "t": 0.75, "sq": 1.01, "armL": 0.7, "armR": 0.7 }, { "t": 0.86, "sq": 1, "flip": -0.05, "mood": "tired" },
                     { "t": 1.5, "lift": 0, "legs": 1, "flip": -0.05, "sq": 1, "armL": 0.6, "armR": 0.6, "mood": "tired" },
                     { "t": 1.66, "flip": -0.16, "sq": 0.9, "armL": 0.2, "armR": 0.2 },
                     { "t": 1.84, "lift": 0.17, "legs": 0.7, "flip": 0.06, "sq": 1.1, "armL": 2.2, "armR": 2.2, "ease": { "lift": "out" } },
                     { "t": 2.04, "lift": 0, "legs": 0, "flip": 0.04, "sq": 1.04, "ease": { "lift": "in" } },
                     { "t": 2.1, "dip": 0.07, "sq": 0.86, "armL": 0.8, "armR": 0.8 },
                     { "t": 2.22, "dip": 0, "sq": 1.04, "flip": 0 },
                     { "t": 2.3, "sq": 1, "armL": 0.45, "armR": 0.45 }];
    }
}

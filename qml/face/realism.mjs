// Weight, balance and a living body for BMO's moves, with no state so a drawing can be made at any time.
// keyPose() plays a move's keys (moves.mjs, acts.mjs's falls, bmo_act's own) like poses.mjs does, but standing
// he keeps his feet where they are and his hips go the other way from his top (his weight stays over his feet,
// the lean starts from the hips and the box follows on a spring), his feet step when he turns, his arms trail
// and swing with what the body does; in the air or lying he is free. The keys bring the rest: a wind-up, a
// fall that speeds up, a squash at the hit, a bounce, a settle.
// idle() plants the idle the same way (and the lean to listen, the pose while he thinks, the pick-up by the
// pointer). The dance (dance.mjs) and the skateboard (skate.mjs) have their own weight.
import { D, H, LEG, W } from "./dimensions.mjs";
import { mix3, n3 } from "./geometry.mjs";
import { EASE, idleArm, legK, lowest, smooth, step, track } from "./motion.mjs";
import { MOODS, tracksOf as plainTracks } from "./poses.mjs";
import { bodyXf } from "./projection.mjs";
import { HOME } from "./swap.mjs";

const TAU = 2 * Math.PI;
// a straight leg, from the hip to the ankle, and the ankle's height over the sole (as body.mjs draws them)
const LEG_MAX = LEG + 0.042,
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
    const high = (c, t) => (K[c] ? track(K[c], t) : 0) > 0.06;
    K.feet = steps(K.turn, (t) => high("lift", t) || high("hop", t));
    // he turns over in it: its arms are given at the wrist (armsClear)
    K.over = ["flip", "roll"].some((c) => K[c] && K[c].some((p) => Math.abs(p[1]) > 1));
    return K;
}

// Where his feet stand while he turns: each turn of more than STEP_MIN is two steps, the foot on the turn's
// side first, to where the turn comes to rest (so an overshoot is a twist over planted feet). Per foot (his
// left, his right): a, the stance's turn, and h, the foot's height in its step. air(t): he is off the ground
function steps(pts, air) {
    if (!pts) return null;
    // (a move that starts turned, a fall out of another move: his feet are under him as it starts)
    let at = pts[0][0] <= 0 ? pts[0][1] : 0;
    const feet = [0, 1].map(() => ({ a: [[0, at]], h: [[0, 0]] }));
    const push = (list, t, v) => list.push([Math.max(t, list[list.length - 1][0] + 0.001), v]);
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
        // a turn off the ground (a jump that spins him, a fall): no steps, his feet go round with him
        let up = false;
        for (let t = t0; !up && t <= pts[i][0]; t += 0.02) up = air(t);
        [lead, 1 - lead].forEach((f, n) => {
            // one after the other: a foot is always on the ground
            const a = up ? t0 : t0 + len * (n ? 0.5 : 0),
                b = up ? pts[i][0] : t0 + len * (n ? 1 : 0.5);
            push(feet[f].a, a, at);
            push(feet[f].a, b, to);
            if (up) return;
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

// In a move that turns him over, an arm never goes into the ground: its wrist stops on it and the hand lies
// down. Through the whole move the arms are given at the wrist, at the point their swing puts them, so nothing
// pops as one touches (and blend.mjs carries one form of arm from the move's first frame to its last)
function armsClear(o, xf, up) {
    // (upright his arms swing free: a hand that brushes the ground in a crouch is left alone)
    const floor = 0.02 - 0.4 * up;
    [-1, 1].forEach((sx) => {
        const c = sx > 0 ? "armR" : "armL",
            q = o[c];
        if (!q || q.a === undefined) return;
        const I = idleArm(sx, q.a, q.bend),
            p = xf.pt([I.p[0], I.p[1] + (o.bob || 0), I.p[2]]),
            deep = Math.max(0, floor - p[1]);
        const hd = xf.dir(I.hd),
            w = [p[0], p[1] + deep, p[2]],
            wr = xf.inv(w),
            // the hand's tip stays over the ground too: the hand lies down as the wrist comes to it
            tip = xf.inv([w[0] + hd[0], w[1] + Math.max(hd[1], (floor - 0.01 - w[1]) / 0.1), w[2] + hd[2]]);
        o[c] = { wr: wr, hd: n3([tip[0] - wr[0], tip[1] - wr[1], tip[2] - wr[2]]), tilt: q.tilt || 0 };
    });
}

// The idle's slow shift of his weight from one leg to the other (the hips' sway, in body heights): he stays
// a while on each
export function weight(t) {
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
    // (leaving the ground and coming back to it, his hop is whole: the throw's parabola down to his feet)
    o.pos[1] = g * (y + Math.max(0, R.hop ?? 0)) + (1 - g) * air;
    oo.pos = o.pos;
    const xf2 = bodyXf(oo);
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

// A move's tracks K (tracksOf) at x seconds on the idle pose o, t seconds into the idle; base as stand()'s
export function keyPose(o, K, x, base, t) {
    const at = (c, d) => (K[c] ? track(K[c], x) : d);
    const flip = at("flip", 0),
        rollK = at("roll", 0),
        leanK = at("lean", 0),
        lift = at("lift", 0),
        hop = at("hop", -9),
        legs = at("legs", 0);
    // on his feet: not in the air, not turned over, not sitting
    const g =
        (1 - s01(lift / 0.08)) *
        (1 - s01(hop / 0.08)) *
        (1 - s01((Math.abs(near(flip)) - 0.2) / 1.1)) *
        (1 - s01((Math.abs(near(rollK)) - 0.2) / 1.1)) *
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
        o[c] = Object.assign({}, K[c] ? { bend: 0.15 - clamp(0.07 * vel(K[c], x, 0.16), -0.5, 0.5) } : cur, {
            // (up to straight overhead, where it slows to a stop: an arm thrown up comes back down with no snap)
            // (and no further in than his side: an arm swung into the box would be cut by it)
            a: Math.max(0.1, a < 2.7 ? a : 2.7 + 0.4 * Math.tanh((a - 2.7) / 0.4)),
        });
    });
    Object.assign(o.screen, MOODS[step(K.mood, x)] || {});
    // standing, his weight is on a leg as in the idle: a move starts from it and ends on it
    const ws = g * weight(t);
    stand(o, base, {
        g: g,
        // the hips answer the lean at once, the box follows on its spring: the lean starts from below
        roll: (K.roll ? rollK + g * (sprung(K.roll, x, BOX_SPRING) - rollK) : 0) + 0.9 * ws,
        lean: K.lean ? leanK + g * (sprung(K.lean, x, BOX_SPRING) - leanK) : 0,
        rollLead: rollK,
        leanLead: leanK,
        sway: at("sway", 0) + ws,
        fwd: at("fwd", 0),
        dip: at("dip", 0) + 0.2 * Math.abs(ws),
        lift: lift,
        hop: hop,
        vx: vel(K.sway, x, 0.1),
        vz: vel(K.fwd, x, 0.1),
        footA: K.feet ? [track(K.feet[0].a, x), track(K.feet[1].a, x)] : [0, 0],
        footH: K.feet ? [track(K.feet[0].h, x), track(K.feet[1].h, x)] : [0, 0],
    });
    if (K.over)
        armsClear(
            o,
            bodyXf(Object.assign({}, o, { turn: o.turn + base })),
            (1 - s01(Math.abs(near(flip)) / 0.3)) * (1 - s01(Math.abs(near(rollK)) / 0.3)),
        );
    o.real = true;
    // his shadow comes in and goes with the move
    o.shadow = smooth(Math.min(1, x / 0.25, (K.len - x) / 0.25));
}

// The idle pose o (t seconds in) on planted feet: his sway is a twist over them, his weight shifts from a leg
// to the other; a pose that lifts the box (a formula's hop, the dance on the spot) takes his feet up with it.
// A: the lean to listen (attendStep), G: the pointer's hold (grabStep), yaw: the drag's turn, T: the pose while
// he thinks (attendStep too)
const CHIN = [0.19, LEG + 0.44, D / 2 + 0.07];
export function idle(o, t, base, A, G, yaw, T) {
    const aw = A ? A.w : 0,
        top = A ? A.top : 0,
        th = T ? T.w : 0,
        thTop = T ? T.top : 0,
        thArm = T ? clamp(T.arm, 0, 1) : 0,
        ws = (1 - thArm) * weight(t),
        // over his breath's rise, the box goes up with his feet under it
        hop = Math.max(0, (o.bob || 0) - 0.008),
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
        // a turn set from outside his clock (a still picture) finds his feet no further behind than they reach
        footA: G ? [clamp(G.fy[0] - yaw, -FOOT_LAG, FOOT_LAG), clamp(G.fy[1] - yaw, -FOOT_LAG, FOOT_LAG)] : [0, 0],
        footH: [(G ? G.fh[0] : 0) + tap + hop, (G ? G.fh[1] : 0) + hop],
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
const FOOT_LAG = 1.1;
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
    }
    // a turn faster than his steps drags his feet round: a leg is never left further behind than it reaches
    for (const i of [0, 1]) S.fy[i] = clamp(S.fy[i], yaw - FOOT_LAG, yaw + FOOT_LAG);
    if (s) return;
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

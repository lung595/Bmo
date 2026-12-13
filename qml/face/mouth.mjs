// His mouth while he speaks, as one drawing with a few measures, so a shape can turn into the next one and the
// sentence's mood can bend them all: rx (half its width), cy (its corners' height), up and dn (how far the upper and
// the lower lip are from the corners' line at the middle: a D is up 0, a round mouth has both, a line has dn = -up),
// p (the lips' curve: 0.5 an ellipse, 1 a parabola), teeth (the band under the upper lip, 0 to 1) and tongue ("low"
// at the bottom, "up" behind the teeth for l and n, "out" between them for th). The screen's units, as body.mjs.
import { HEY_INK } from "./hey-face.mjs";
import { C, poly, stroke } from "./ink.mjs";

// The shapes of the protocol's visemes (rest is the mood's: REST)
// biome-ignore format: a table of shapes reads best as rows
export const SHAPES = {
    closed: { rx: 0.045, cy: 0.204, up: -0.008, dn: 0.008, p: 1, teeth: 0, tongue: "" },
    fv:     { rx: 0.05,  cy: 0.208, up: 0,      dn: 0.027, p: 0.5, teeth: 1.25, tongue: "" },
    open:   { rx: 0.06,  cy: 0.215, up: 0,      dn: 0.06,  p: 0.5, teeth: 1, tongue: "low" },
    mid:    { rx: 0.058, cy: 0.213, up: 0,      dn: 0.044, p: 0.5, teeth: 1, tongue: "low" },
    wide:   { rx: 0.068, cy: 0.211, up: 0,      dn: 0.03,  p: 0.5, teeth: 1, tongue: "" },
    round:  { rx: 0.034, cy: 0.19,  up: 0.03,   dn: 0.036, p: 0.5, teeth: 0, tongue: "" },
    pucker: { rx: 0.023, cy: 0.189, up: 0.019,  dn: 0.023, p: 0.5, teeth: 0, tongue: "" },
    tongue: { rx: 0.056, cy: 0.213, up: 0,      dn: 0.042, p: 0.5, teeth: 1, tongue: "up" },
    th:     { rx: 0.056, cy: 0.211, up: 0,      dn: 0.032, p: 0.5, teeth: 1, tongue: "out" },
};
// His mouth at rest between words, by mood: his smile, a wider one, a droop, a flat line
// biome-ignore format: a table of shapes reads best as rows
export const REST = {
    smile: { rx: 0.0624, cy: 0.1796, up: -0.0246, dn: 0.0246, p: 1, teeth: 0, tongue: "" },
    grin:  { rx: 0.07,   cy: 0.186,  up: -0.031,  dn: 0.031,  p: 1, teeth: 0, tongue: "" },
    droop: { rx: 0.05,   cy: 0.166,  up: 0.017,   dn: -0.017, p: 1, teeth: 0, tongue: "" },
    flat:  { rx: 0.042,  cy: 0.19,   up: 0,       dn: 0,      p: 1, teeth: 0, tongue: "" },
};
// What a mood does to the mouth while it talks: its rest, w (width), lift (the corners go up: a smile's top; down:
// a drooping mouth, arched), open (how wide he opens)
// biome-ignore format: a table of moods reads best as rows
export const MOODS = {
    happy:    { rest: "grin",  w: 1.1,  lift: 0.007,  open: 1 },
    excited:  { rest: "grin",  w: 1.14, lift: 0.008,  open: 1.12 },
    proud:    { rest: "grin",  w: 1.1,  lift: 0.007,  open: 1 },
    question: { rest: "smile", w: 0.96, lift: 0,      open: 1 },
    neutral:  { rest: "smile", w: 1,    lift: 0.002,  open: 1 },
    sad:      { rest: "droop", w: 0.86, lift: -0.011, open: 0.85 },
    sleepy:   { rest: "flat",  w: 0.84, lift: -0.005, open: 0.7 },
};

// The mouth of a viseme in a mood, opened amp (0 to 1) of its full size
export function shape(name, mood, amp) {
    const m = MOODS[mood] || MOODS.neutral;
    if (name === "rest" || !SHAPES[name]) return Object.assign({ name: "rest" }, REST[m.rest]);
    const s = SHAPES[name],
        line = s.dn + s.up < 0.001,
        k = line ? 1 : (amp ?? 1) * m.open,
        lift = s.up > 0.01 ? 0 : m.lift; // a round mouth stays round
    return {
        name: name,
        rx: s.rx * (s.up > 0.01 ? 1 : m.w),
        cy: s.cy + lift,
        up: (line ? s.up : s.up * k) - lift,
        dn: (line ? s.dn : s.dn * k) + lift,
        p: s.p,
        teeth: s.teeth,
        tongue: s.tongue,
    };
}

// From mouth a to mouth b, k of the way: the lips move, the tongue does not (it is there or not)
export function mix(a, b, k) {
    const at = (f) => a[f] + (b[f] - a[f]) * k;
    const to = k < 0.5 ? a : b;
    return {
        name: to.name,
        rx: at("rx"),
        cy: at("cy"),
        up: at("up"),
        dn: at("dn"),
        p: at("p"),
        teeth: at("teeth"),
        tongue: to.tongue,
    };
}

// Draws mouth m: F maps the screen's points to the canvas, ink is the line's width
export function drawLips(ctx, F, m, ink) {
    const N = 12,
        prof = (u) => Math.max(0, 1 - u * u) ** m.p,
        hi = (u) => m.cy + m.up * prof(u),
        lo = (u) => m.cy - m.dn * prof(u),
        us = Array.from({ length: 2 * N + 1 }, (_, i) => i / N - 1),
        band = (top, bottom, from, to) => {
            const xs = us.filter((u) => u >= from && u <= to);
            return xs
                .map((u) => [u * m.rx, top(u)])
                .concat(xs.reverse().map((u) => [u * m.rx, Math.min(top(u), bottom(u))]));
        };
    if (m.up + m.dn < 0.006) {
        // shut: one line, halfway between the lips
        const pts = us.map((u) => [u * m.rx, (hi(u) + lo(u)) / 2]);
        stroke(
            ctx,
            (g) => {
                const q = F(pts);
                g.moveTo(q[0][0], q[0][1]);
                for (const r of q) g.lineTo(r[0], r[1]);
            },
            ink,
            C.ink,
        );
        return;
    }
    const lips = band(hi, lo, -1, 1);
    poly(ctx, F(lips), C.mouth, false);
    // the teeth: a band under the upper lip, cut by the lower one
    const th = 0.013 * m.teeth;
    if (th > 0.001) poly(ctx, F(band(hi, (u) => Math.max(lo(u), hi(u) - th), -1, 1)), C.noise, false);
    if (m.tongue) {
        // the tongue: at the bottom; up, its tip on the teeth; out, over them
        const w = m.tongue === "low" ? 0.63 : 0.5,
            edge = lo(w),
            top = m.tongue === "low" ? edge + 0.2 * m.dn : m.tongue === "up" ? m.cy - th * 0.9 : m.cy - th * 0.45,
            tip = (u) => Math.min(hi(u), edge + (top - edge) * (1 - (u * u) / (w * w)));
        poly(ctx, F(band(tip, lo, -w, w)), HEY_INK.m, false);
    }
    poly(ctx, F(lips), null, true, ink);
}

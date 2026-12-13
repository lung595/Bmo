// His voice's mouth: each spoken sentence comes with its mouth shapes (visemes, where the sound has them) and
// when its sound starts; the face keeps them as tracks on its own clock and asks for the mouth to draw at a time.
// As in a studio the picture is a little ahead of the sound, never behind: a shape is fully there LEAD before its
// sound, the lips closing slowly toward it and popping open. In Spider-Verse the time is the held drawing's: each
// drawing (1/12 s) shows the shape that fills most of the sound it covers, or the lips shut, the teeth on the lip or
// the tongue when one of those falls in it, so they are never skipped; nothing in between.
import { mix, shape } from "./mouth.mjs";

// the mouth is this far ahead of the sound (s): one to two frames of film; on held drawings, one frame
export const LEAD = 0.075;
export const LEAD_HELD = 0.05;
// how long the lips take to close toward a shape, and to open (s)
const CLOSE = 0.085;
const SHUT = 0.04;
const OPEN = 0.035;
const WHOLE = 0.066;
// shapes a held drawing never skips
const SHOWN = { closed: 1, fv: 1, tongue: 1, th: 1 };

// A sentence's track: from (s, the face's clock), len (s), shapes as [ms from its start, shape, how open], its
// mood. Tracks that ended before now are dropped
export function addTrack(tracks, from, shapes, lenMs, now, mood) {
    const keep = tracks.filter((tr) => tr.from + tr.len > now - 1);
    return keep.concat([{ from: from, len: lenMs / 1000, shapes: shapes, mood: mood || "" }]);
}

// A song's note at ms from its sound's start: [start ms, length ms] of the note sung then, or null between notes.
// The song's mouth is a track like a sentence's (its shapes hold each vowel for its note): this tells how long the
// note goes on, for what the face does on a long one
export function noteAt(notes, ms) {
    for (const n of notes) if (ms >= n[0] && ms < n[0] + n[1]) return n;
    return null;
}

// The mouth to draw at time x (mouth.mjs), or null when no sentence plays then. hold: the length of the drawing
// that starts at x (Spider-Verse), 0 when every frame is drawn
export function mouthAt(tracks, x, hold) {
    const lead = hold ? LEAD_HELD : LEAD,
        s = x + lead + (hold || 0) / 2; // the sound's time this picture stands for
    let on = null;
    // smooth, his own smile turns into the mood's mouth just before a sentence, and back after it
    const edge = hold ? 0 : CLOSE;
    for (const tr of tracks) if (s >= tr.from - (hold || CLOSE) && x < tr.from + tr.len + edge) on = tr;
    if (!on) return null;
    const K = on.shapes,
        at = (i) => on.from + K[i][0] / 1000,
        end = (i) => (i + 1 < K.length ? at(i + 1) : on.from + on.len),
        of = (i) => shape(K[i][1], on.mood, K[i][2]);
    const rest = shape("rest", on.mood),
        fade = (k) => (k >= 1 ? rest : mix(shape("rest", ""), rest, Math.max(0, k)));
    if (!K.length || s < at(0)) return fade(edge ? 1 - (at(0) - s) / edge : 1);
    if (x >= on.from + on.len) return fade(1 - (x - on.from - on.len) / edge);
    if (hold) {
        // the drawing covers the sound from a to b
        const a = x + lead,
            b = a + hold;
        let best = 0,
            most = -1;
        for (let i = 0; i < K.length; i++) {
            const over = Math.min(b, end(i)) - Math.max(a, at(i)),
                mid = (at(i) + end(i)) / 2;
            if (SHOWN[K[i][1]] && mid >= a && mid < b) return of(i);
            if (over > most) {
                most = over;
                best = i;
            }
        }
        return of(best);
    }
    let i = 0;
    while (i + 1 < K.length && at(i + 1) <= s) i++;
    // it pops open from its own time on, and closes slowly toward the next shape, there when that one starts
    const gape = (m) => m.up + m.dn,
        ease = (k) => k * k * (3 - 2 * k);
    let m = of(i);
    if (i > 0 && gape(m) > gape(of(i - 1)) && s - at(i) < OPEN) m = mix(of(i - 1), m, ease((s - at(i)) / OPEN));
    if (i + 1 >= K.length) return m;
    // (a shape is whole for two frames first, and the lips shut or meet the teeth fast: a slow one eats the vowel)
    const next = of(i + 1),
        t = Math.min(SHOWN[K[i + 1][1]] ? SHUT : CLOSE, at(i + 1) - at(i) - WHOLE),
        k = 1 - (at(i + 1) - s) / t;
    return t <= 0 || k <= 0 || gape(next) > gape(of(i)) ? m : mix(m, next, ease(k));
}

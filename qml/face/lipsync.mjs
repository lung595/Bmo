// His voice's mouth: each spoken sentence comes with its mouth shapes (visemes) and when its sound starts; the
// face keeps them as tracks on its own clock and asks which shape is on at a time. In Spider-Verse that time is
// the held drawing's, so the mouth snaps at 12 drawings a second like the rest of him.

// The mouth body.mjs draws for each shape: at rest he keeps his smile
export const MOUTHS = { rest: "smile", closed: "closed", open: "open", round: "round", wide: "wide", fv: "fv" };

// A sentence's track: from (s, the face's clock), len (s), shapes as [ms from its start, shape]. Tracks that
// ended before now are dropped; a track that starts before the last one ends cuts it there
export function addTrack(tracks, from, shapes, lenMs, now) {
    const keep = tracks.filter((tr) => tr.from + tr.len > now - 1);
    return keep.concat([{ from: from, len: lenMs / 1000, shapes: shapes }]);
}

// A song's note at ms from its sound's start: [start ms, length ms] of the note sung then, or null between notes.
// The song's mouth is a track like a sentence's (its shapes hold each vowel for its note): this tells how long the
// note goes on, for what the face does on a long one
export function noteAt(notes, ms) {
    for (const n of notes) if (ms >= n[0] && ms < n[0] + n[1]) return n;
    return null;
}

// The mouth at time x, or "" when no sentence plays then
export function mouthAt(tracks, x) {
    let on = null;
    for (const tr of tracks) if (x >= tr.from && x < tr.from + tr.len) on = tr;
    if (!on) return "";
    const ms = (x - on.from) * 1000;
    let shape = "rest";
    for (const s of on.shapes) {
        if (s[0] > ms) break;
        shape = s[1];
    }
    return MOUTHS[shape] || "smile";
}

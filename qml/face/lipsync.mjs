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

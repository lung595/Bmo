// In front of a video his screen is a TV: what it shows (the video's picture or his own face), whether he
// sits, and the old TV's switch between the two. Pure, so node can test it; Face.qml runs it on its clocks.

// Seconds the switch lasts: the picture off then his face on, and his face off then the picture on
export const OFF_LEN = 0.22;
export const ON_LEN = 0.2;

// s: { tv (a video on, playing or paused), playing, acting (a move, a gag, a fall), scene, seated (all the
// way into his seat), up (all the way out of it), held (he speaks or thinks, or did a moment ago), shown (what
// the screen shows now) }.
// "" out of video mode, else "art" or "face": his face whenever he is himself, the picture once he sits and
// watches. Paused, he stands up first and his face comes once he is up: on his way between the two, the screen
// keeps what it shows
export function screenWant(s) {
    if (!s.tv) return "";
    if (s.acting || s.scene || s.held) return "face";
    if (s.playing && s.seated) return "art";
    if (!s.playing && s.up) return "face";
    return s.shown || "face";
}

// He sits facing the video only while it plays and he does nothing else; paused, he stands up
export function seatWant(s) {
    return !!(s.tv && s.playing && !s.acting && !s.scene);
}

function smooth(k) {
    k = Math.max(0, Math.min(1, k));
    return k * k * (3 - 2 * k);
}

// The switch dir ("off": picture to face, "on": face to picture) s seconds in: what shows ("art", "face" or
// "none") and fx, the tube's squeeze about the screen's centre (sx, sy), its glow (0 to 1) and the dark screen
// behind; fx null draws the screen as usual. null once over (the new content, as usual)
export function tubeAt(dir, s) {
    const line = 0.045,
        dot = 0.025;
    if (dir === "off") {
        if (s < 0) return { show: "art", fx: null };
        if (s < 0.08) {
            const e = smooth(s / 0.08);
            return { show: "art", fx: { sx: 1, sy: 1 - (1 - line) * e, glow: e, dark: true } };
        }
        if (s < 0.14)
            return {
                show: "none",
                fx: { sx: 1 - (1 - dot) * smooth((s - 0.08) / 0.06), sy: line, glow: 1, dark: true },
            };
        if (s < 0.17) return { show: "none", fx: { sx: dot, sy: line, glow: 1 - (s - 0.14) / 0.03, dark: true } };
        if (s < OFF_LEN) {
            const e = smooth((s - 0.17) / (OFF_LEN - 0.17));
            return { show: "face", fx: { sx: 1, sy: line + (1 - line) * e, glow: 1 - e, dark: true } };
        }
        return null;
    }
    if (s < 0) return { show: "face", fx: null };
    if (s < 0.04) return { show: "none", fx: { sx: dot, sy: line, glow: s / 0.04, dark: true } };
    if (s < 0.09)
        return { show: "none", fx: { sx: dot + (1 - dot) * smooth((s - 0.04) / 0.05), sy: line, glow: 1, dark: true } };
    if (s < ON_LEN) {
        const e = smooth((s - 0.09) / (ON_LEN - 0.09));
        return { show: "art", fx: { sx: 1, sy: line + (1 - line) * e, glow: 1 - e, dark: true } };
    }
    return null;
}

export function tubeLen(dir) {
    return dir === "off" ? OFF_LEN : dir === "on" ? ON_LEN : 0;
}

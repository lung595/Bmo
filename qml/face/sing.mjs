// BMO sings a song, the daemon's recorded take (daemon/src/sing.ts): he sways side to side on the beat, his arms out,
// shuts his eyes on the long notes, music notes float up beside his head; in Spider-Verse a page lives on the beat at
// the song's big moments while he goes on singing. x: seconds into the song's sound (in Spider-Verse, the held
// drawing's). song: as the daemon sends it: { len (ms), bpm, lead (s before the first note), notes: [[ms, ms]] from the
// sound's start, panels: [[ms, ms, word, size]] }. His mouth is the song's track in lipsync.mjs.
import { H, LEG } from "./dimensions.mjs";
import { noteAt } from "./lipsync.mjs";
import { smooth } from "./motion.mjs";
import { COMIC_PACE } from "./swap-comic.mjs";

// a note this long (ms) shuts his eyes once he has held it a moment
var LONG = 700;
var INKS = ["#ffe23d", "#ff5fae", "#22d4e8"];
var PAGES = [
    { bg: ["#ff5fae", "#f0328c", "#c9207a", "#ffe9f4"], ink: "#ffe23d" },
    { bg: ["#2a33b8", "#3d55e0", "#22d4e8", "#fffbe6"], ink: "#ff2e6e" },
];

// How far into the song's pose (0 to 1): in over the 0.4 s before its sound, out over the 0.5 s after it
export function weight(song, x) {
    var end = song.len / 1000;
    if (!(x > -0.4 && x < end + 0.5)) return 0;
    return smooth(Math.min(1, (x + 0.4) / 0.4, (end + 0.5 - x) / 0.5));
}

// The music notes: one for each note of a beat or more, beside his head (left and right in turn), rising and fading
// for 1.8 s
function notesFx(song, x, pos, w) {
    var out = [],
        ms = x * 1000,
        beat = 60000 / song.bpm;
    song.notes.forEach(function (n, i) {
        var age = (ms - n[0]) / 1000;
        if (n[1] < beat * 0.95 || age < 0 || age > 1.8) return;
        var side = i % 2 ? 1 : -1,
            u = age / 1.8;
        out.push({
            p: [pos[0] + side * (0.44 + 0.12 * u) + 0.04 * Math.sin(age * 5 + i), LEG + H * 0.55 + 0.4 * u, pos[2]],
            size: 0.045,
            col: INKS[i % 3],
            a: w * (u < 0.7 ? 1 : (1 - u) / 0.3),
            note: i % 3 ? 1 : 2,
        });
    });
    return out;
}

// Singing on top of his pose o: the sway, the arms, the eyes, the notes
export function pose(o, song, x) {
    var w = weight(song, x);
    if (w <= 0) return;
    var k = Math.PI * (((x - song.lead) * song.bpm) / 60);
    o.turn += w * 0.14 * Math.sin(k);
    o.roll = (o.roll || 0) + w * 0.045 * Math.sin(k);
    o.bob += w * 0.012 * Math.abs(Math.sin(k));
    var arm = function (cur, s) {
        var a = cur && cur.a !== undefined ? cur.a : 0.45;
        return { a: a + (1.05 + 0.3 * s - a) * w, bend: 0.3 * w * s };
    };
    o.armL = arm(o.armL, Math.sin(k));
    o.armR = arm(o.armR, -Math.sin(k));
    var n = noteAt(song.notes, x * 1000);
    if (w > 0.5 && n && n[1] >= LONG && x * 1000 - n[0] >= 150) {
        o.screen.eyes = "closed";
        o.blink = false;
    }
    o.fx = (o.fx || []).concat(notesFx(song, x, o.pos, w));
}

// Spider-Verse: at one of the song's panels, its page (a comic moment that lives on the beat while he sings on) and
// how far into it at the comic's pace: { mo, u }, else null
export function moment(song, x) {
    var ms = x * 1000,
        ps = song.panels || [];
    for (var i = 0; i < ps.length; i++) {
        var p = ps[i];
        if (ms < p[0] || ms >= p[0] + p[1]) continue;
        var pg = PAGES[i % PAGES.length];
        return {
            mo: {
                bg: pg.bg,
                word: [p[2], 160, 318, p[3] || 44, i % 2 ? 0.07 : -0.07, pg.ink],
                beat: { b: Math.round(((p[0] / 1000 - song.lead) * song.bpm) / 60), bps: song.bpm / 60 },
            },
            u: ((ms - p[0]) / 1000) * COMIC_PACE,
        };
    }
    return null;
}

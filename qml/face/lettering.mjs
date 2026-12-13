import { hash3 } from "./geometry.mjs";
import { C0, CA_C } from "./ink.mjs";

// Comic lettering, drawn as fat strokes so it needs no font: a letter is its width and
// its strokes on a grid 6 high (y down)
// biome-ignore format: tables of keys and data read best as rows
var GLYPH = {
    A: [4, [[0, 6], [2, 0], [4, 6]], [[1, 4], [3, 4]]],
    B: [4, [[0, 3], [3, 3], [4, 2], [4, 1], [3, 0], [0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3]]],
    C: [4, [[4, 1], [3, 0], [1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5]]],
    D: [4, [[0, 0], [0, 6], [3, 6], [4, 5], [4, 1], [3, 0], [0, 0]]],
    E: [3.6, [[3.6, 0], [0, 0], [0, 6], [3.6, 6]], [[0, 3], [3, 3]]],
    F: [4, [[4, 0], [0, 0], [0, 6]], [[0, 3], [3, 3]]],
    G: [4, [[4, 1], [3, 0], [1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 3.3], [2.3, 3.3]]],
    H: [4, [[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3], [4, 3]]],
    I: [0, [[0, 0], [0, 6]]],
    K: [4, [[0, 0], [0, 6]], [[4, 0], [0, 3.5]], [[1.3, 2.6], [4, 6]]],
    L: [3.4, [[0, 0], [0, 6], [3.4, 6]]],
    M: [5, [[0, 6], [0, 0], [2.5, 4], [5, 0], [5, 6]]],
    N: [4, [[0, 6], [0, 0], [4, 6], [4, 0]]],
    O: [4, [[1, 0], [3, 0], [4, 1], [4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0]]],
    P: [4, [[0, 6], [0, 0], [3, 0], [4, 1], [4, 2], [3, 3], [0, 3]]],
    R: [4, [[0, 6], [0, 0], [3, 0], [4, 1], [4, 2], [3, 3], [0, 3]], [[2, 3], [4, 6]]],
    S: [4, [[4, 1], [3, 0], [1, 0], [0, 1], [0, 2], [1, 3], [3, 3], [4, 4], [4, 5], [3, 6], [1, 6], [0, 5]]],
    T: [4, [[0, 0], [4, 0]], [[2, 0], [2, 6]]],
    U: [4, [[0, 0], [0, 5], [1, 6], [3, 6], [4, 5], [4, 0]]],
    V: [4, [[0, 0], [2, 6], [4, 0]]],
    W: [5, [[0, 0], [1, 6], [2.5, 2], [4, 6], [5, 0]]],
    Y: [4, [[0, 0], [2, 3], [4, 0]], [[2, 3], [2, 6]]],
    Z: [4, [[0, 0], [4, 0], [0, 6], [4, 6]]],
    J: [3.6, [[3.6, 0], [3.6, 5], [2.6, 6], [1, 6], [0, 5]]],
    Q: [4, [[1, 0], [3, 0], [4, 1], [4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0]], [[2.4, 4.2], [4.3, 6.4]]],
    X: [4, [[0, 0], [4, 6]], [[4, 0], [0, 6]]],
    0: [3.4, [[1, 0], [2.4, 0], [3.4, 1], [3.4, 5], [2.4, 6], [1, 6], [0, 5], [0, 1], [1, 0], [2.4, 0]]],
    1: [1.6, [[0, 1.2], [1.6, 0], [1.6, 6]]],
    2: [4, [[0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [0, 6], [4, 6]]],
    3: [4, [[0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [3, 3], [1.5, 3]], [[3, 3], [4, 4], [4, 5], [3, 6], [1, 6], [0, 5]]],
    4: [4, [[3, 6], [3, 0], [0, 4], [4, 4]]],
    5: [4, [[4, 0], [0.5, 0], [0, 3], [3, 2.6], [4, 3.6], [4, 5], [3, 6], [1, 6], [0, 5]]],
    6: [4, [[3.6, 0.6], [2.6, 0], [1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [1, 3], [0, 4]]],
    7: [4, [[0, 0], [4, 0], [1.5, 6]]],
    8: [4, [[1, 3], [0, 2], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [3, 3], [1, 3], [0, 4], [0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3]]],
    9: [4, [[4, 2], [3, 3], [1, 3], [0, 2], [0, 1], [1, 0], [3, 0], [4, 1], [4, 5], [3, 6], [1, 6], [0.4, 5.4]]],
    "-": [2.4, [[0, 3], [2.4, 3]]],
    "!": [0, [[0.3, 0], [0, 3.5]], [[-0.1, 5.9], [-0.1, 6]]],
    "?": [3.4, [[0, 1], [1, 0], [2.4, 0], [3.4, 1], [3.4, 2], [1.7, 3.3], [1.7, 4.1]], [[1.6, 5.9], [1.6, 6]]],
    "'": [0, [[0.3, 0], [0, 1.6]]],
    '"': [1.5, [[0.3, 0], [0, 1.6]], [[1.8, 0], [1.5, 1.6]]],
    ",": [0, [[0.1, 5.7], [-0.5, 7.3]]],
    ".": [0, [[-0.1, 5.9], [-0.1, 6]]],
    ":": [0, [[0.1, 2.3], [0.1, 2.4]], [[-0.1, 5.9], [-0.1, 6]]],
    ";": [0, [[0.1, 2.3], [0.1, 2.4]], [[0.1, 5.7], [-0.5, 7.3]]],
    "…": [4.4, [[0, 5.9], [0, 6]], [[2.2, 5.9], [2.2, 6]], [[4.4, 5.9], [4.4, 6]]],
    "%": [4, [[4, 0], [0, 6]], [[0.5, 0.6], [0.5, 1.4]], [[3.5, 4.6], [3.5, 5.4]]],
    "/": [3, [[3, 0], [0, 6]]],
    "+": [3, [[0, 3], [3, 3]], [[1.5, 1.5], [1.5, 4.5]]],
    "(": [1.4, [[1.4, -0.3], [0, 1.5], [0, 4.5], [1.4, 6.3]]],
    ")": [1.4, [[0, -0.3], [1.4, 1.5], [1.4, 4.5], [0, 6.3]]],
    " ": [-0.9]
};
// A balloon's letters carry their accents: the letter under each, and the mark's strokes about the letter's middle
// biome-ignore format: tables of keys and data read best as rows
var MARKED = { "À": "A`", "Â": "A^", "Ä": "A¨", "É": "E´", "È": "E`", "Ê": "E^", "Ë": "E¨", "Î": "I^", "Ï": "I¨", "Ô": "O^",
               "Ö": "O¨", "Ù": "U`", "Û": "U^", "Ü": "U¨", "Ç": "C,", "Ñ": "N~" };
// biome-ignore format: tables of keys and data read best as rows
var MARKS = { "´": [[[-0.5, -0.7], [0.7, -1.8]]], "`": [[[0.5, -0.7], [-0.7, -1.8]]], "^": [[[-1, -0.7], [0, -1.7], [1, -0.7]]],
              "¨": [[[-0.9, -1.3], [-0.9, -1.2]], [[0.9, -1.3], [0.9, -1.2]]], ",": [[[0, 6], [-0.5, 7.4]]],
              "~": [[[-1.2, -0.9], [-0.4, -1.5], [0.4, -0.9], [1.2, -1.5]]] };
// A word's width in the glyphs' units (size / 7.3 a unit)
function textWidth(text) {
    var total = -2.1;
    for (var i = 0; i < text.length; i++) total += (GLYPH[text[i]] || GLYPH[" "])[0] + 2.1;
    return total;
}
// An onomatopoeia: its middle at x, y (sheet pixels), size high, each letter a little
// off its line and bigger than the one before; n names the drawing (the letters shake)
function lettering(ctx, text, x, y, size, rot, fill, n, pop) {
    var u = size / 7.3,
        sw = 1.3,
        adv = 2.1,
        total = -adv,
        i;
    for (i = 0; i < text.length; i++) total += (GLYPH[text[i]] || GLYPH[" "])[0] + adv;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(u * pop, u * pop);
    ctx.lineCap = "square";
    ctx.lineJoin = "miter";
    ctx.miterLimit = 2;
    // a colour plate out of register, a hard shadow, the ink round the letters, their colour, a shine
    [
        [CA_C, sw + 0.75, -0.42],
        [C0.ink, sw + 0.95, 0.6],
        [C0.ink, sw + 0.75, 0],
        [fill, sw, 0],
        ["#ffffff", 0.28, -0.3],
    ].forEach(function (ps) {
        var cx = -total / 2;
        ctx.strokeStyle = ps[0];
        ctx.lineWidth = ps[1];
        for (i = 0; i < text.length; i++) {
            const gl = GLYPH[text[i]] || GLYPH[" "],
                h = hash3(i, n, 7.7, 1.3),
                g = 0.92 + (0.16 * i) / text.length;
            ctx.save();
            ctx.translate(cx + gl[0] / 2 + ps[2], (h[1] - 0.5) * 0.9 + ps[2]);
            ctx.rotate((h[0] - 0.5) * 0.18);
            ctx.scale(g, g);
            ctx.beginPath();
            gl.slice(1).forEach(function (st) {
                // slanted by hand: Qt's transform() would slant against the canvas origin
                ctx.moveTo(st[0][0] - gl[0] / 2 - 0.2 * (st[0][1] - 3), st[0][1] - 3);
                for (let j = 1; j < st.length; j++)
                    ctx.lineTo(st[j][0] - gl[0] / 2 - 0.2 * (st[j][1] - 3), st[j][1] - 3);
            });
            ctx.stroke();
            ctx.restore();
            cx += gl[0] + adv;
        }
    });
    ctx.restore();
}

// A balloon's line as the letters to draw, in capitals: [glyph, its accent's strokes or null] each, or null when a
// character has no glyph here (the balloon then writes the line with a font)
function spell(text) {
    var s = String(text)
            .toUpperCase()
            .replace(/[’‘]/g, "'")
            .replace(/[“”«»]/g, '"')
            .replace(/[—–]/g, "-")
            .replace(/[\xa0\u202f]/g, " ")
            .replace(/Œ/g, "OE")
            .replace(/Æ/g, "AE"),
        out = [];
    for (var i = 0; i < s.length; i++) {
        var m = MARKED[s[i]],
            g = GLYPH[m ? m[0] : s[i]];
        if (!g) return null;
        out.push([g, m ? MARKS[m[1]] : null]);
    }
    return out;
}
// Between a balloon's letters, and a space's own width, in the glyphs' units
var CAP_ADV = 1.8,
    CAP_SPACE = 0.9;
function capsWidth(sp) {
    var total = -CAP_ADV;
    for (var i = 0; i < sp.length; i++) total += (sp[i][0][0] < 0 ? CAP_SPACE : sp[i][0][0]) + CAP_ADV;
    return total;
}
// A balloon's line, lettered by hand with a round pen: sp from spell(), its middle at x, y, its capitals size
// high; each letter sits a hair off its line (seed names the line), and stays there
function caps(ctx, sp, x, y, size, color, seed) {
    var u = size / 6,
        cx = -capsWidth(sp) / 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(u, u);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 1.08;
    ctx.strokeStyle = color;
    ctx.beginPath();
    for (var i = 0; i < sp.length; i++) {
        const g = sp[i][0],
            w = g[0] < 0 ? CAP_SPACE : g[0],
            dy = (hash3(i, seed, 3.1, 8.7)[1] - 0.5) * 0.36,
            at = cx,
            pen = function (st, ox) {
                // slanted a little, as the words are
                ctx.moveTo(at + ox + st[0][0] - 0.13 * (st[0][1] - 3), st[0][1] - 3 + dy);
                for (let j = 1; j < st.length; j++)
                    ctx.lineTo(at + ox + st[j][0] - 0.13 * (st[j][1] - 3), st[j][1] - 3 + dy);
            };
        g.slice(1).forEach(function (st) {
            pen(st, 0);
        });
        (sp[i][1] || []).forEach(function (st) {
            pen(st, w / 2);
        });
        cx += w + CAP_ADV;
    }
    ctx.stroke();
    ctx.restore();
}

export { CAP_ADV, CAP_SPACE, caps, capsWidth, GLYPH, lettering, spell, textWidth };

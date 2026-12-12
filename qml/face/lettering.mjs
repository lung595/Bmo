import { hash3 } from "./geometry.mjs";
import { C0 } from "./ink.mjs";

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
    " ": [-0.9]
};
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
    // a hard shadow, the ink round the letters, their colour, a shine
    [
        [C0.ink, sw + 0.75, 0.55],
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

export { GLYPH, lettering, textWidth };

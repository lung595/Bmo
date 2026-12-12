// The hey face's pixel grids (the mockups are in docs/design/hey-face).

// The hey face, pixel art on the screen: 48 by 40 cells in the screen's greens, three drawings
// (0 neutral; 1 shy, mouth shut; 2 saying hey). 1 and 2 are the reaction still's face cell for
// cell, at one scale so the nose keeps its height; they share all but the mouth's rows. "." is
// the screen itself
// biome-ignore format: tables of keys and data read best as rows
var HEY_W = 48, HEY_INK = { k: "#1c1c1c", l: "#14231d", w: "#ffffff", a: "#eef7f0", g: "#a9e3b4", m: "#5fb784",
                            d: "#1f7a52", v: "#0f3a2c" };
var HEY = (function () {
    var EYE = [".kk.", "kwkk", "kkkk", "kkkk", ".kk."];
    var BROW = ["lllllllll", ".lllllll."];
    var SMILE = ["k........k", "kk......kk", ".kkkkkkkk."];
    var g = [],
        x,
        y;
    for (y = 0; y < 40; y++) g.push(new Array(HEY_W + 1).join(".").split(""));
    var put = function (spr, x0, y0) {
        spr.forEach(function (row, j) {
            row.split("").forEach(function (c, i) {
                if (c !== ".") g[y0 + j][x0 + i] = c;
            });
        });
    };
    put(EYE, 16, 16);
    put(EYE, 29, 16);
    put(BROW, 13, 11);
    put(BROW, 27, 11);
    put(SMILE, 19, 24);
    // a one-cell drop shadow, like an LCD
    for (y = 38; y >= 0; y--)
        for (x = HEY_W - 2; x >= 0; x--)
            if ((g[y][x] === "k" || g[y][x] === "l") && g[y + 1][x + 1] === ".") g[y + 1][x + 1] = "g";
    // worried brows, heavy lids over irises that meet the viewer, the big nose lit from his right
    // biome-ignore format: tables of keys and data read best as rows
    var FACE = [
        "...................d.....d......................",
        ".................kkd.....d......................",
        ".............kkkkkk.......k.....................",
        ".........kkkkkkkkkk.......kkk...................",
        "........kkkkk.............kkkk..................",
        ".......kk..................kkkkkk...............",
        "......k.......................kkkkkkk...........",
        ".................................kkkkkkk........",
        ".....................................kkkk.......",
        "........................................kk......",
        ".......................m.................k......",
        ".........ggggg.........m........................",
        ".......................m........................",
        ".......................d........gggggg..........",
        ".......kkkkkkk.........d......gg......gg........",
        "......kkkkkkkkkkk.m....d........................",
        "......kaaamwvvmak.m....d.....kkkkkk.............",
        "........aammvvma.m.....d....kkkkkkkkk...........",
        ".........ggggggg.ma....d....kmwvvmaaakkk........",
        "................m.a....d.....amvvmaaaaakk.......",
        "................ma.....d......ggggggggg.........",
        "...............maa......d.......................",
        "..............dwwww......d......................",
        ".............d.www....ggggdd....................",
        "............d........gggggggd...................",
        "............d.......ggggggggd...................",
        "............dvvggggggggggggd....................",
        ".............dvmmmmmmmvvvvm.....................",
        "...............ggggggggggg......................",
        "................................................",
        "................................................",
        "................................................"
    ];
    // biome-ignore format: tables of keys and data read best as rows
    var SHY = [
        "................................................",
        "...........k..mmmmmmmmmmmmmmmm..k...............",
        "............kkkkkkkkkkkkkkkkkkkk................",
        "...............gggggggggggggg...................",
        ".................mmmmmmmmmmm....................",
        "................................................",
        "................................................",
        "................................................"
    ];
    // lips apart to one side, the upper teeth only
    // biome-ignore format: tables of keys and data read best as rows
    var SAY = [
        "...............mmmmmmmmmmmmmmm..................",
        "...........kmmmmmmmmkkkkkkkkkkkk................",
        "............kkkkkkkkwwwwwwwwwwwwk...............",
        "..............kwwwwwwwwwwwwwwwwk................",
        "...............kkkkkkkkkkkkkkkk.................",
        "...............ggggggggggggggg..................",
        ".................mmmmmmmmmmmm...................",
        "................................................"
    ];
    return [
        g.map(function (r) {
            return r.join("");
        }),
        FACE.concat(SHY),
        FACE.concat(SAY),
    ];
})();

export { HEY, HEY_INK, HEY_W };

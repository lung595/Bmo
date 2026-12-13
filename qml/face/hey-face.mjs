// The pixel faces' grids: the hey face (the mockups are in docs/design/hey-face) and the rizz face.

// The hey face, pixel art on the screen: 48 by 40 cells in the screen's greens, three drawings
// (0 neutral; 1 shy, mouth shut; 2 saying hey). 1 and 2 are the reaction still's face cell for
// cell, at one scale so the nose keeps its height; they share all but the mouth's rows. "." is
// the screen itself. The rizz gag's two: 3 neutral with his brow raised, 4 the rizz face (the
// user's own drawing)
// biome-ignore format: tables of keys and data read best as rows
var HEY_W = 48, HEY_INK = { k: "#1c1c1c", l: "#14231d", w: "#ffffff", a: "#eef7f0", g: "#a9e3b4", m: "#5fb784",
                            d: "#1f7a52", v: "#0f3a2c" };
var HEY = (function () {
    var EYE = [".kk.", "kwkk", "kkkk", "kkkk", ".kk."];
    var BROW = ["lllllllll", ".lllllll."];
    // the rizz gag's first beat: his brow (the screen's right one) arches up
    var BROW_UP = ["....llll..", "..llllllll", ".lll....ll", "ll........"];
    var SMILE = ["k........k", "kk......kk", ".kkkkkkkk."];
    // the neutral face, its right brow drawn by browR from row browY
    var neutral = function (browR, browY) {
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
        put(browR, 27, browY);
        put(SMILE, 19, 24);
        // a one-cell drop shadow, like an LCD
        for (y = 38; y >= 0; y--)
            for (x = HEY_W - 2; x >= 0; x--)
                if ((g[y][x] === "k" || g[y][x] === "l") && g[y + 1][x + 1] === ".") g[y + 1][x + 1] = "g";
        return g.map(function (r) {
            return r.join("");
        });
    };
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
    // the rizz face: a raised brow, a knowing look, a smirk (docs/design: the user's rizz.txt, cell for cell)
    // biome-ignore format: tables of keys and data read best as rows
    var RIZZ = [
        "vvv.................................dvvvvvvvvvvv",
        "vv.........................kkkkkkkk..dvvmvvvvvvv",
        "vd.......................kkkkkgggg.kkk.dvvvmvvvv",
        "v.......................kkkk.........k..vvvvvvvv",
        "d................g.....kkkk.............dvvmvvvv",
        "...............g.g....kkkk...............vvvvvvv",
        "...............gg.g..kkkk................dvvvvvv",
        "..kk..........ggg...kkkk.........k........ddd.vv",
        "..kkkkkkkk...ggg...kkkk.ggggggkkkk.......d...dvv",
        "....kkkkkkkkk.g....kkkggkkkkkkaaak......d.ggg.dv",
        "....gggggkkkkkk.g..kk.kkkmwvvmagg.......d..mm.dv",
        "..d..ggggggggkk....g..kaammvvmg.........d..g..dv",
        "..d...gggggggg.m...g...ggggggg..........d..g..dd",
        "..d.....kkkkk..mg..g....................d..g..d.",
        "..d..kkamwvvmakmg..g....................d..g..d.",
        "..d.kaaamvvmgd.mg...m...................d..g..d.",
        "..d..gggggggg..dg...m...................d..gmd..",
        "..d...gggg.....dg...m...................d.g..d..",
        "..d............dg...mm..................d...d...",
        "..dg...........dg....dm.................d..d....",
        "..dg...........dg.....dd................ddd.....",
        "...dg..........dg.....gdd.............mg........",
        "...dgg.........dgaw....gdd...........mg.........",
        "...dgg.........d.awwa....d...........mg.........",
        "....dgg........d.aaa.....dg.........mg..........",
        "....dggg.......dmg....gg.dg.........mg..........",
        ".....dggg......dvvmmvvddddgg.......mg...........",
        ".....dgggg......ddddddd............mg...........",
        "......dggg...g...ggggg............m.............",
        ".......dgg...gg...........ddddd...m.............",
        "........dgg..gg......dddddmmmmmd..m.............",
        ".........dg..ggg..dddmmmmmkvvvvk..m.............",
        ".........d....ggddmmkvvvvvgggggd..m.............",
        "..........d....kkvvvggggggggggd...m.........mmd.",
        "...........d...dgggggaaaggggd......m......gdgmm.",
        "............d..dggggaawwaggd.......m.....gdmmgd.",
        "............d...dmgggaaaggd........m....mdgmmdg.",
        ".............d...ddmggggmdd........m...gmmdgmmd.",
        "..............d....dddddddd........m..gdgmmdgmm.",
        "..............d...ggggggggg........m.gmmdgmmdgm."
    ];
    return [neutral(BROW, 11), FACE.concat(SHY), FACE.concat(SAY), neutral(BROW_UP, 7), RIZZ];
})();

export { HEY, HEY_INK, HEY_W };

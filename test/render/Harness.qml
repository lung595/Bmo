import QtQuick
import "../../qml/face/swap-comic.mjs" as SwapComic

// Draws the face at fixed clock times and saves each frame, for the render tests (run.ts).
// Arguments, after `--`: the face's URL and the folder the PNGs go to. Only the face's public
// API is used (the one the chat uses), so the harness outlives a refactor of its insides.
Window {
    id: harness

    readonly property var args: Qt.application.arguments
    readonly property string faceUrl: args[args.length - 2]
    readonly property string outDir: args[args.length - 1]

    // Each case starts from a fresh face; setup puts it in the state to draw
    readonly property var cases: [
        {
            "name": "idle",
            "setup": f => {
                f.t = 0.5;
            }
        },
        {
            "name": "idle-wave",
            "setup": f => {
                f.t = 11.0;
            }
        },
        {
            "name": "dance-talk",
            "setup": f => {
                f.dancing = true;
                f.talking = true;
                f.t = 2.3;
            }
        },
        {
            "name": "backflip",
            "setup": f => {
                f.t = 0.5;
                f.doAct("backflip", "");
                f.clock = 0.75;
            }
        },
        {
            "name": "cartwheel",
            "setup": f => {
                f.t = 0.5;
                f.doAct("cartwheel", "");
                f.clock = 0.8;
            }
        },
        {
            "name": "wave-mood",
            "setup": f => {
                f.t = 0.5;
                f.doAct("wave", "surprised");
                f.clock = 0.6;
            }
        },
        {
            "name": "keys",
            "setup": f => {
                f.t = 0.5;
                f.doAct("", "", [
                    {
                        "t": 0.4,
                        "turn": 1.2,
                        "lean": 0.4,
                        "lift": 0.2,
                        "armL": 2.6,
                        "mood": "wink"
                    }
                ]);
                f.clock = 0.4;
            }
        },
        {
            "name": "hey",
            "setup": f => {
                f.t = 0.5;
                f.doAct("hey", "");
                f.clock = 1.5;
            }
        },
        {
            "name": "fart",
            "setup": f => {
                f.t = 0.5;
                f.doAct("fart", "");
                f.clock = 1.6;
            }
        },
        {
            "name": "fall-dizzy",
            "setup": f => {
                f.t = 0.5;
                f.fall(1, 0, "dizzy");
                f.clock = 1.2;
            }
        },
        {
            "name": "fall-sit",
            "setup": f => {
                f.t = 0.5;
                f.fall(-1, 0, "sit");
                f.clock = 0.5;
            }
        },
        {
            "name": "fall-head",
            "setup": f => {
                f.t = 0.5;
                f.fall(0, 1, "head");
                f.clock = 1.0;
            }
        },
        {
            "name": "swap-walk",
            "setup": f => {
                f.t = 0.5;
                f.play("swap");
                f.sceneT = 2.2;
            }
        },
        {
            "name": "swap-hatch",
            "setup": f => {
                f.t = 0.5;
                f.play("swap");
                f.sceneT = 5.0;
            }
        },
        {
            "name": "swap-lying",
            "setup": f => {
                f.t = 0.5;
                f.play("swap");
                f.sceneT = 7.0;
            }
        },
        {
            "name": "swap-leap",
            "setup": f => {
                f.t = 0.5;
                f.play("swap");
                f.sceneT = 8.9;
            }
        },
        {
            "name": "sv-idle",
            "setup": f => {
                f.comic = true;
                f.poseRate = 12;
                f.t = 1.0;
            }
        },
        {
            "name": "sv-backflip-held",
            "setup": f => {
                f.comic = true;
                f.poseRate = 12;
                f.t = 0.5;
                f.doAct("backflip", "");
                f.clock = 1.2;
            }
        },
        {
            "name": "sv-cartwheel-smear",
            "setup": f => {
                f.comic = true;
                f.poseRate = 12;
                f.t = 0.5;
                f.doAct("cartwheel", "");
                f.clock = 0.55;
            }
        },
        {
            "name": "sv-hey-held",
            "setup": f => {
                f.comic = true;
                f.poseRate = 12;
                f.t = 0.5;
                f.doAct("hey", "");
                f.clock = 1.8;
            }
        },
        {
            "name": "sv-fall-back",
            "setup": f => {
                f.comic = true;
                f.poseRate = 12;
                f.t = 0.5;
                f.fall(1, -1, "back");
                f.clock = 0.8;
            }
        },
        {
            "name": "sv-swap-catch",
            "setup": f => {
                f.comic = true;
                f.poseRate = 12;
                f.t = 0.5;
                f.play("swap");
                f.sceneT = SwapComic.sceneTime(SwapComic.MOMENTS[0].t, 0.92); // qmllint disable missing-property
            }
        },
        {
            "name": "sv-swap-glitch",
            "setup": f => {
                f.comic = true;
                f.poseRate = 12;
                f.t = 0.5;
                f.play("swap");
                f.sceneT = SwapComic.sceneTime(6.6); // qmllint disable missing-property
            }
        },
        {
            "name": "sv-swap-leap",
            "setup": f => {
                f.comic = true;
                f.poseRate = 12;
                f.t = 0.5;
                f.play("swap");
                f.sceneT = SwapComic.sceneTime(SwapComic.MOMENTS[4].t, 0.01); // qmllint disable missing-property
            }
        },
        {
            "name": "sv-swap-throw-held",
            "setup": f => {
                f.comic = true;
                f.poseRate = 12;
                f.t = 0.5;
                f.play("swap");
                f.sceneT = SwapComic.sceneTime(SwapComic.MOMENTS[1].t, 0.88); // qmllint disable missing-property
            }
        }
    ].concat(["closed", "open", "round", "wide", "fv"].map(v => ({
                "name": "talk-" + v,
                "setup": f => {
                    f.t = 0.5;
                    f.speakAt(-0.5, [[0, v]], 2000);
                }
            })), ["closed", "open", "round", "wide", "fv"].map(v => ({
                "name": "sv-talk-" + v,
                "setup": f => {
                    f.comic = true;
                    f.poseRate = 12;
                    f.t = 1.0;
                    f.speakAt(-0.5, [[0, v]], 2000);
                }
            })))
    property int index: -1

    width: 320
    height: 360
    visible: true
    color: "transparent"

    // a fresh face, frozen, set up for the case and painted
    function start(face) {
        face.playing = false;
        cases[index].setup(face);
        face.painted.connect(settle.restart);
        face.redraw();
    }
    function save(face, file) {
        face.grabToImage(r => {
            r.saveToFile(file);
            next();
        });
    }
    function next() {
        index++;
        if (index >= cases.length) {
            Qt.quit();
            return;
        }
        loader.source = "";
        loader.source = faceUrl;
    }

    Loader {
        id: loader
        anchors.fill: parent
        onLoaded: harness.start(item)
    }
    // the threaded canvas hands its picture to the scene graph a little after it painted
    Timer {
        id: settle
        interval: 150
        onTriggered: {
            const name = harness.cases[harness.index].name;
            harness.save(loader.item, harness.outDir + "/" + name + ".png");
        }
    }
    Component.onCompleted: next()
}

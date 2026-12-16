import QtQuick

// Times the face's drawing, for scripts/perf/face-bench.ts: each case from a fresh face, frozen, 90 steps of
// 1/30 s each with a paint after each. Prints one JSON line per case: the paint's JS (paintMs) and the time from
// requestPaint to the painted signal (the whole picture, the canvas's thread included).
Window {
    id: bench

    readonly property var args: Qt.application.arguments
    readonly property string faceUrl: args[args.length - 1]
    readonly property int frames: 90

    // each pose in both looks; Spider-Verse draws at its own rate (poseRate 12)
    readonly property var poses: [
        {
            "name": "rest",
            "setup": f => {
                f.t = 0.5;
            }
        },
        {
            "name": "talk",
            "setup": f => {
                f.t = 0.5;
                f.talking = true;
            }
        },
        {
            // the winter sweater (December to February) roughly doubles the drawing's calls
            "name": "winter",
            "setup": f => {
                f.t = 0.5;
                f.sweater = true;
            }
        },
        {
            "name": "dance",
            "setup": f => {
                f.t = 10;
                f.clock = 10;
                f.groove = {
                    "bpm": 110,
                    "t0": 10,
                    "b0": 0,
                    "energy": 0.8,
                    "seed": 1,
                    "move": {
                        "name": "hands"
                    }
                };
                f.grooveW = 1;
            }
        },
        {
            "name": "backflip",
            "setup": f => {
                f.t = 0.5;
                f.doAct("backflip", "");
            }
        },
        {
            "name": "swap",
            "setup": f => {
                f.t = 0.5;
                f.play("swap");
            }
        }
    ]
    readonly property var cases: {
        const out = [];
        for (const p of poses)
            for (const sv of [false, true])
                out.push({
                    "name": (sv ? "sv-" : "") + p.name,
                    "sv": sv,
                    "setup": p.setup
                });
        return out;
    }
    property int index: -1
    property int done: 0
    property real askedAt: 0
    property var js: []
    property var full: []

    width: 320
    height: 360
    visible: true
    color: "transparent"

    function next() {
        bench.index++;
        if (bench.index >= bench.cases.length) {
            Qt.quit();
            return;
        }
        loader.source = "";
        loader.source = bench.faceUrl;
    }
    function paintOne(face) {
        face.step(1 / 30);
        bench.askedAt = Date.now();
        face.redraw();
    }
    function painted(face) {
        // the first paint warms the caches up and is not counted
        if (bench.done > 0) {
            bench.js.push(face.paintMs);
            bench.full.push(Date.now() - bench.askedAt);
        }
        bench.done++;
        if (bench.done > bench.frames) {
            // warn: Fedora turns qml debug lines off
            console.warn("BENCH " + JSON.stringify({
                "name": bench.cases[bench.index].name,
                "js": bench.js,
                "full": bench.full
            }));
            Qt.callLater(bench.next);
            return;
        }
        Qt.callLater(bench.paintOne, face);
    }

    Loader {
        id: loader
        anchors.fill: parent
        onLoaded: {
            const f = item;
            const c = bench.cases[bench.index];
            f.playing = false;
            f.comic = c.sv;
            f.poseRate = c.sv ? 12 : 0;
            c.setup(f);
            bench.done = 0;
            bench.js = [];
            bench.full = [];
            f.painted.connect(() => bench.painted(f));
            bench.askedAt = Date.now();
            f.redraw();
        }
    }

    Component.onCompleted: next()
}

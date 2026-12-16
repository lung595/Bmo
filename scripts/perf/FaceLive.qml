import QtQuick

// The face running on its own clock, as in the Island, for scripts/perf/face-live.ts: a window with Face.qml playing,
// in the state given after `--` (rest, sv-rest, talk, dance, unseen: at rest with nobody to see him), until the
// script stops it.
Window {
    id: live

    readonly property var args: Qt.application.arguments
    readonly property string faceUrl: args[args.length - 2]
    readonly property string mode: args[args.length - 1]

    function setUp(f) {
        f.comic = live.mode.startsWith("sv-");
        f.poseRate = f.comic ? 12 : 0;
        if (live.mode.endsWith("talk"))
            f.talking = true;
        if (live.mode.endsWith("dance"))
            f.groove = {
                "bpm": 110,
                "t0": 0,
                "b0": 0,
                "energy": 0.8,
                "seed": 1,
                "move": {
                    "name": "hands"
                }
            };
        // nobody sees him (V1): a face without the property keeps going, as before
        if (live.mode === "unseen")
            f.seen = false;
        f.playing = true;
    }

    width: 320
    height: 360
    visible: true
    color: "transparent"

    Loader {
        id: loader
        anchors.fill: parent
        onLoaded: live.setUp(item)
    }

    Component.onCompleted: loader.source = live.faceUrl
}

import QtQuick

// BMO's bar face saying a sentence for scripts/perf/mini-talk.ts: a 6 s sentence of a shape every 140 ms (each held
// for its length, as real visemes are), in the style given after `--` (smooth, comic, pixel); prints how many
// times it painted.
Window {
    id: talk

    readonly property var args: Qt.application.arguments
    readonly property string faceUrl: args[args.length - 2]
    readonly property string style: args[args.length - 1]
    readonly property var shapes: ["closed", "open", "mid", "wide", "round", "fv", "pucker", "tongue", "th"]

    function start(f) {
        f.style = talk.style === "pixel" ? "pixel" : "smooth";
        f.comic = talk.style === "comic";
        const seq = [];
        for (let i = 0; i < 6000 / 140; i++)
            seq.push([i * 140, talk.shapes[i % talk.shapes.length], 1]);
        f.speak(Date.now() + 200, seq, 6000, "happy");
        f.paints = 0;
        done.start();
    }

    function report(f) {
        console.warn("PAINTS " + f.paints);
        Qt.quit();
    }

    width: 136
    height: 112
    visible: true
    color: "transparent"

    Loader {
        id: loader
        anchors.fill: parent
        onLoaded: talk.start(item)
    }
    Timer {
        id: done
        interval: 6500
        onTriggered: talk.report(loader.item)
    }

    Component.onCompleted: loader.source = talk.faceUrl
}

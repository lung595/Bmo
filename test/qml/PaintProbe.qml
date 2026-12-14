import QtQuick

// Loads the face headless in Spider-Verse, runs his clocks at a screen's rate (the argument after `--`: 60 or 120)
// through the idle and into the battery swap, and prints as a JSON line how far the canvas's thread fell behind:
// the most paints asked and not yet drawn, and the most seconds the drawing on screen was behind his clock.
Window {
    id: probe

    readonly property var args: Qt.application.arguments
    readonly property real hz: +args[args.length - 2]
    property var face: null
    // his clock at each paint asked and not yet drawn, oldest first
    property var asked: []
    property real shown: 0
    property int most: 0
    property real late: 0
    property real ran: 0

    width: 320
    height: 360
    visible: true

    Loader {
        source: probe.args[probe.args.length - 1]
        onLoaded: {
            const f = item;
            probe.face = f;
            f.playing = false;
            f.comic = true;
            f.poseRate = 12;
            // each paint sets his touch areas when it is asked, and the canvas says when its thread drew it
            f.touchChanged.connect(() => {
                probe.asked.push(f.clock);
                probe.most = Math.max(probe.most, probe.asked.length);
            });
            f.painted.connect(() => {
                if (probe.asked.length)
                    probe.shown = probe.asked.shift();
            });
            tick.start();
        }
    }
    Timer {
        id: tick
        interval: 1000 / probe.hz
        repeat: true
        onTriggered: {
            const f = probe.face;
            f.frame(1 / probe.hz);
            probe.ran += 1 / probe.hz;
            if (probe.ran > 1)
                probe.late = Math.max(probe.late, f.clock - probe.shown);
            if (probe.ran > 1 && !f.scene && probe.ran < 2)
                f.play("swap");
            if (probe.ran > 5) {
                stop();
                console.info("RESULT " + JSON.stringify({
                    "most": probe.most,
                    "late": probe.late
                }));
                Qt.quit();
            }
        }
    }
}

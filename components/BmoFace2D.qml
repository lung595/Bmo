import QtQuick
import "bmo2d.js" as Bmo

// The open Island's face, drawn like the show in 2D: flat fills, black ink,
// poses held on twos. The box is projected, so it turns in volume, never like a card.
Item {
    id: face

    // The Island's controller, told the size of the sheet; null in a preview
    property var controller: null
    // Poses per second: 12 holds each pose two frames, like the show
    property int poseRate: 12
    // Line wobble in pixels at each pose
    property real boil: 0.5
    // Seconds of the loop, advanced one pose at a time
    property real t: 0
    property int pose: 0

    readonly property int sheetWidth: 320
    readonly property int sheetHeight: 360
    implicitWidth: sheetWidth
    implicitHeight: sheetHeight

    Component.onCompleted: {
        controller?.setPowerMenuContentWidth(sheetWidth);
        controller?.setDestinationContentHeight("powermenu", sheetHeight);
        controller?.markVisualsReady("powermenu");
    }
    Component.onDestruction: controller?.setVisualsReady("powermenu", false)

    function smooth(u) {
        return u * u * (3 - 2 * u);
    }
    // Overshoots past 1, then settles
    function backOut(u) {
        const v = u - 1;
        return 1 + 2.70158 * v * v * v + 1.70158 * v * v;
    }

    // The pose at t seconds: breathing idle, a blink now and then, a wave every 8 s
    function poseAt(t) {
        const beat = 2 * Math.PI * t / 1.6;
        const o = {
            "yaw": -0.45 + 0.1 * Math.sin(2 * Math.PI * t / 7),
            "pitch": 0.3,
            "bob": 0.006 * Math.sin(beat),
            // the arms follow the breath a little late
            "armL": { "a": 0.45 + 0.05 * Math.sin(beat - 0.9), "bend": 0.08 * Math.sin(beat - 1.4) },
            "armR": { "a": 0.45 + 0.05 * Math.sin(beat - 0.6), "bend": 0.08 * Math.sin(beat - 1.1) },
            "blink": t % 3.7 < 0.17,
            "mouth": "smile"
        };
        const w = t % 8 - 2;
        if (w < 0 || w >= 2.9)
            return o;
        let a = 0.45, bend = 0, tilt = 0;
        if (w < 0.25) {
            // anticipation: the arm and the body dip first
            a = 0.45 - 0.15 * Math.sin(Math.PI * w / 0.25);
            o.bob -= 0.012 * Math.sin(Math.PI * w / 0.25);
        } else if (w < 0.6) {
            // up with an overshoot, the forearm trailing
            const u = (w - 0.25) / 0.35;
            a = 0.3 + 2.0 * backOut(u);
            bend = -0.7 * (1 - u);
        } else if (w < 2.3) {
            // the wave: the hand swings at the wrist, the forearm follows late
            const k = 2 * Math.PI * 2.4 * (w - 0.6);
            a = 2.3 + 0.06 * Math.sin(k - 0.5);
            bend = 0.22 * Math.sin(k - 0.9);
            tilt = 0.45 * Math.sin(k);
        } else {
            // down, settling past the rest pose
            const u = (w - 2.3) / 0.6;
            a = 2.3 - 1.85 * smooth(Math.min(1, u * 1.15)) + 0.05 * Math.sin(Math.PI * u);
            bend = 0.4 * Math.sin(Math.PI * u);
        }
        o.armR = { "a": a, "bend": bend, "tilt": tilt };
        o.mouth = w > 0.3 && w < 2.5 ? "open" : "smile";
        o.yaw -= 0.12 * Math.sin(Math.PI * w / 2.9);
        return o;
    }

    Timer {
        interval: Math.round(1000 / face.poseRate)
        running: face.visible
        repeat: true
        onTriggered: {
            face.t += interval / 1000;
            face.pose++;
            canvas.requestPaint();
        }
    }

    Canvas {
        id: canvas
        anchors.fill: parent
        onPaint: {
            const ctx = getContext("2d");
            ctx.reset();
            const o = face.poseAt(face.t);
            o.ox = width / 2;
            o.oy = height - 35;
            o.s = 210 * Math.min(width / face.sheetWidth, height / face.sheetHeight);
            o.boil = face.boil;
            o.seed = face.pose % 5;
            Bmo.draw(ctx, o);
        }
    }
}

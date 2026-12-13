import QtQuick
import "../../qml/face/body.mjs" as Body
import "../../qml/face/projection.mjs" as Projection

// Runs the face through the frames of a run as Sequence.qml draws them, without painting, and prints what may go wrong
// with the winter sweater's sleeves on each (sweater.mjs's sleeveFaults(), for sweater-sweep.ts): a line a frame,
// "sleeves " and the left and the right arm's { cut, hand } (null: no sleeve). Arguments, after `--`: the face's URL
// and a JSON spec: { "props", "calls", "frames" } as Sequence.qml's.
Window {
    id: tracer

    readonly property var args: Qt.application.arguments
    readonly property string faceUrl: args[args.length - 2]
    readonly property var spec: JSON.parse(args[args.length - 1])

    width: 320
    height: 360
    visible: true
    color: "transparent"

    function set(face, props) {
        for (const k in props)
            if (k[0] !== "$")
                face[k] = props[k];
    }
    function run(face) {
        face.playing = false;
        set(face, spec.props);
        for (const c of spec.calls ?? [])
            face[c[0]](...c.slice(1));
        for (const fr of spec.frames) {
            for (const c of fr.$calls ?? [])
                face[c[0]](...c.slice(1));
            for (let i = 0; i < Math.round((fr.$run ?? 0) * 60); i++)
                face.step(1 / 60);
            set(face, fr);
            const o = face.poseNow();
            Projection.frame(o, width, height, face.sheetWidth, face.sheetHeight); // qmllint disable missing-property
            o.trace = true;
            console.warn("sleeves " + JSON.stringify(Body.draw(null, o).sleeves ?? null)); // qmllint disable missing-property
        }
        Qt.quit();
    }

    Loader {
        id: loader
        anchors.fill: parent
        source: tracer.faceUrl
        onLoaded: {
            // an error would leave the window open for ever
            try {
                tracer.run(item);
            } catch (e) {
                console.error("sweater-trace: " + e);
                Qt.exit(1);
            }
        }
    }
}

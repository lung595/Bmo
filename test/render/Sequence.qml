import QtQuick

// Draws one face at a run of clock times, for review (sequence.ts): contact sheets and GIFs of a move.
// Arguments, after `--`: the face's URL and a JSON spec: { "out": folder, "name": prefix, "props": the face's
// properties for the whole run, "calls": [[a method of the face, its arguments…]] made once after them,
// "frames": [the properties of each frame, t and clock among them] }.
Window {
    id: seq

    readonly property var args: Qt.application.arguments
    readonly property string faceUrl: args[args.length - 2]
    readonly property var spec: JSON.parse(args[args.length - 1])
    property int index: -1

    width: 320
    height: 360
    visible: true
    color: "transparent"

    function set(face, props) {
        for (const k in props)
            face[k] = props[k];
    }
    function start(face) {
        face.playing = false;
        set(face, spec.props);
        for (const c of spec.calls ?? [])
            face[c[0]](...c.slice(1));
        face.painted.connect(settle.restart);
        next(face);
    }
    function next(face) {
        index++;
        if (index >= spec.frames.length) {
            Qt.quit();
            return;
        }
        set(face, spec.frames[index]);
        face.redraw();
    }
    function save(face) {
        face.grabToImage(r => {
            r.saveToFile(spec.out + "/" + spec.name + "-" + String(index).padStart(3, "0") + ".png");
            next(face);
        });
    }

    Loader {
        id: loader
        anchors.fill: parent
        source: seq.faceUrl
        onLoaded: seq.start(item)
    }
    // the threaded canvas hands its picture to the scene graph a little after it painted
    Timer {
        id: settle
        interval: 120
        onTriggered: seq.save(loader.item)
    }
}

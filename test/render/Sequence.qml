import QtQuick

// Draws one face at a run of clock times, for review (sequence.ts): contact sheets and GIFs of a move.
// Arguments, after `--`: the face's URL and a JSON spec: { "out": folder, "name": prefix, "settle": ms to wait after a paint (120), "props": the face's
// properties for the whole run, "calls": [[a method of the face, its arguments…]] made once after them,
// "frames": [the properties of each frame, t and clock among them; "$calls" (as calls) and "$run" (seconds of
// the face's clocks at 60 steps a second) are done first], "size": [width, height] (the sheet's by default), "bg": a
// colour behind him (none by default), "settle": ms waited after each paint }.
Window {
    id: seq

    readonly property var args: Qt.application.arguments
    readonly property string faceUrl: args[args.length - 2]
    readonly property var spec: JSON.parse(args[args.length - 1])
    property int index: -1

    width: spec.size?.[0] ?? 320
    height: spec.size?.[1] ?? 360
    visible: true
    color: "transparent"

    function set(face, props) {
        for (const k in props)
            if (k[0] !== "$")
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
        const fr = spec.frames[index];
        for (const c of fr.$calls ?? [])
            face[c[0]](...c.slice(1));
        for (let i = 0; i < Math.round((fr.$run ?? 0) * 60); i++)
            face.step(1 / 60);
        set(face, fr);
        face.redraw();
    }
    function save(face) {
        stage.grabToImage(r => {
            r.saveToFile(spec.out + "/" + spec.name + "-" + String(index).padStart(3, "0") + ".png");
            next(face);
        });
    }

    // grabbed whole: the colour behind him, and him turned if the frames turn him
    Rectangle {
        id: stage
        anchors.fill: parent
        color: seq.spec.bg ?? "transparent"

        Loader {
            id: loader
            anchors.fill: parent
            source: seq.faceUrl
            onLoaded: seq.start(item)
        }
    }
    // the threaded canvas hands its picture to the scene graph a little after it painted
    Timer {
        id: settle
        interval: seq.spec.settle ?? 120
        onTriggered: seq.save(loader.item)
    }
}

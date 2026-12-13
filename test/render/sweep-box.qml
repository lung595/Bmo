import QtQuick

// Draws the face at a run of states and saves each frame, at any size: the box's sweeps as pictures, to look at a
// turn frame by frame or make a video (node test/render/sweep-box.ts frames spec.json). Arguments, after `--`:
// the face's URL and the spec's: { "out": folder, "name": prefix, "width", "height" (the Island's 320 by 360 when
// left out), "props": the face's properties for the whole run, "calls": [[a method of the face, its arguments…]]
// made once after them, "frames": [the properties of each frame; "$run" (seconds of the face's clocks at 60 steps
// a second) is done first] }.
Window {
    id: sweep

    readonly property var args: Qt.application.arguments
    readonly property string faceUrl: args[args.length - 2]
    readonly property var spec: load(args[args.length - 1])
    property int index: -1

    width: spec.width ?? 320
    height: spec.height ?? 360
    visible: true
    color: "transparent"

    function load(url) {
        const x = new XMLHttpRequest();
        x.open("GET", url, false);
        x.send();
        return JSON.parse(x.responseText);
    }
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
        for (let i = 0; i < Math.round((fr.$run ?? 0) * 60); i++)
            face.step(1 / 60);
        set(face, fr);
        face.redraw();
    }
    function save(face) {
        face.grabToImage(r => {
            r.saveToFile(spec.out + "/" + spec.name + "-" + String(index).padStart(4, "0") + ".png");
            next(face);
        });
    }

    Loader {
        id: loader
        anchors.fill: parent
        source: sweep.faceUrl
        onLoaded: sweep.start(item)
    }
    // the threaded canvas hands its picture to the scene graph a little after it painted
    Timer {
        id: settle
        interval: 60
        onTriggered: sweep.save(loader.item)
    }
}

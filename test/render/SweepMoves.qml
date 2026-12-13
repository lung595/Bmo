import QtQuick
import "../../qml/face/swap.mjs" as Swap
import "../../qml/face/swap-comic.mjs" as SwapComic

// Runs the face's clocks through scenarios (moves, falls, the dance, the seat, a scene, a drag) at 60 steps a
// second without painting, and writes the pose each frame would draw, for sweep-moves.ts to measure.
// Arguments, after `--`: the face's URL, the spec's URL (JSON: [{ name, props, events: [{ at, call | set |
// drag }], ramps: [{ prop, from, to, a, b }], tail, len, draw }]) and the folder's URL the poses go to.
Window {
    id: sweep

    readonly property var args: Qt.application.arguments
    readonly property string faceUrl: args[args.length - 3]
    readonly property string specUrl: args[args.length - 2]
    readonly property string outUrl: args[args.length - 1]
    property var spec: []
    property int index: -1

    function read(url) {
        const x = new XMLHttpRequest();
        x.open("GET", url, false);
        x.send();
        return x.responseText;
    }
    // written when the event loop turns (a synchronous PUT writes nothing), then done()
    function put(url, text, done) {
        const x = new XMLHttpRequest();
        x.onreadystatechange = () => {
            if (x.readyState === XMLHttpRequest.DONE)
                done();
        };
        x.open("PUT", url);
        x.send(text);
    }

    // The pose the canvas draws from (Face.qml's onPaint). In Spider-Verse the drawings are held on twos: this is
    // the motion they are taken from, at the time the paint would hold, so a jump here is a jump on screen and
    // a fast move's big steps between two drawings are not
    function drawn(f) {
        if (!f.comic)
            return f.poseNow();
        if (f.scene === "swap") {
            const a = SwapComic.comicTime(f.sceneT).a; // qmllint disable missing-property
            return f.scenePose === undefined ? Swap.sceneAt(a, f.startPose) : f.scenePose(a); // qmllint disable missing-property
        }
        return f.poseAt(f.drawTime === undefined ? sweep.oldDrawTime(f) : f.drawTime());
    }
    // the face before drawTime(): the idle's time under a freeze frame, as its onPaint worked it out
    function oldDrawTime(f) {
        const gh = f.grooveHold;
        const hu = gh ? (f.clock - gh.from) * SwapComic.COMIC_PACE : f.holdU(); // qmllint disable missing-property
        return gh ? gh.t : f.t - Math.max(0, hu);
    }

    // the numbers of a pose that place him: the body, the arms, the feet, the board, the camera
    function trim(o) {
        const arm = q => q ? {
                "a": q.a,
                "bend": q.bend,
                "tilt": q.tilt,
                "wr": q.wr,
                "w": q.w,
                "hd": q.hd
            } : null;
        const foot = q => q ? {
                "p": q.p,
                "f": q.f,
                "knee": q.knee
            } : null;
        return {
            "pos": o.pos,
            "turn": o.turn,
            "flip": o.flip,
            "roll": o.roll,
            "lean": o.lean,
            "sq": o.sq,
            "sz": o.sz,
            "bob": o.bob,
            "legs": o.legs,
            "legsL": o.legsL,
            "legsR": o.legsR,
            "fc": o.fc,
            "pv": o.pv,
            "pivot": o.pivot,
            "shift": o.shift,
            "camTilt": o.camTilt,
            "cam": o.cam,
            "shadow": o.shadow,
            "armL": arm(o.armL),
            "armR": arm(o.armR),
            "footL": foot(o.footL),
            "footR": foot(o.footR),
            "board": o.board ? {
                "p": o.board.p,
                "yaw": o.board.yaw,
                "roll": o.board.roll,
                "pitch": o.board.pitch
            } : null
        };
    }

    function apply(f, ev) {
        if (ev.call)
            f[ev.call[0]](...ev.call.slice(1));
        for (const k in ev.set ?? {})
            f[k] = ev.set[k];
        if (ev.drag !== undefined)
            for (const c of f.children)
                if (c.dragging !== undefined)
                    c.dragging = ev.drag;
    }

    // The scenario running: sc, the next event i, the frame n, since when nothing goes on (quiet), the poses
    property var st: null
    function begin(f, sc) {
        f.playing = false;
        for (const k in sc.props ?? {})
            f[k] = sc.props[k];
        st = {
            "sc": sc,
            "i": 0,
            "n": 0,
            "quiet": -1,
            "frames": []
        };
        if (sc.draw)
            f.painted.connect(settle.restart);
        run(f);
    }
    // One frame: the events due, a step of the clocks, the pose; false once the scenario is over
    function tick(f) {
        const sc = st.sc, evs = sc.events ?? [], now = st.n / 60;
        while (st.i < evs.length && evs[st.i].at <= now + 1e-9)
            apply(f, evs[st.i++]);
        for (const r of sc.ramps ?? [])
            if (now >= r.from && now <= r.to)
                f[r.prop] = r.a + (r.b - r.a) * (now - r.from) / (r.to - r.from);
        f.step(1 / 60);
        if (!sc.draw)
            st.frames.push({
                "c": f.clock,
                "o": trim(drawn(f))
            });
        st.n++;
        const busy = st.i < evs.length || f.scene !== "" || (f.act !== "" && f.clock - f.actFrom < f.actLen + f.holdLen());
        const over = sc.len ? now >= sc.len : !busy && st.quiet >= 0 && now - st.quiet >= (sc.tail ?? 1.2);
        st.quiet = busy ? -1 : st.quiet < 0 ? now : st.quiet;
        return !over && st.n < 3600;
    }
    // Runs the scenario to its end; with draw ({ from, to (seconds), out }), each frame between the two is
    // painted and saved before the next one
    function run(f) {
        const d = st.sc.draw;
        for (; ; ) {
            if (d && st.n >= Math.round(d.to * 60))
                break;
            const go = tick(f);
            if (d && st.n > Math.round(d.from * 60)) {
                f.redraw();
                return;
            }
            if (!go)
                break;
        }
        if (d)
            Qt.callLater(next);
        else
            put(outUrl + "/" + st.sc.name + ".json", JSON.stringify(st.frames, (k, v) => typeof v === "number" ? Math.round(v * 1e5) / 1e5 : v), next);
    }
    function save(f) {
        f.grabToImage(r => {
            r.saveToFile(st.sc.draw.out + "/" + st.sc.name + "-" + String(st.n).padStart(4, "0") + ".png");
            run(f);
        });
    }

    function next() {
        index++;
        if (index >= spec.length) {
            Qt.quit();
            return;
        }
        loader.source = "";
        loader.source = faceUrl;
    }

    width: 320
    height: 360
    visible: true
    color: "transparent"

    Loader {
        id: loader
        anchors.fill: parent
        onLoaded: sweep.begin(item, sweep.spec[sweep.index])
    }
    // the threaded canvas hands its picture to the scene graph a little after it painted
    Timer {
        id: settle
        interval: 120
        onTriggered: sweep.save(loader.item)
    }
    Component.onCompleted: {
        spec = JSON.parse(read(specUrl));
        next();
    }
}

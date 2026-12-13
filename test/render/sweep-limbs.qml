import QtQuick
import "../../qml/face/body.mjs" as Body
import "../../qml/face/dimensions.mjs" as Dim
import "../../qml/face/projection.mjs" as Projection

// Runs the face through scenarios without painting and writes where its limbs are at each step, for the
// continuity sweep (sweep-limbs.ts). Arguments, after `--`: the face's URL and the URL of a JSON spec:
// { "out": folder URL, "scenarios": [{ "name", "w", "h" (the canvas), "dt" (seconds a step; 0: the clocks stand
// still), "steps", "props", "calls": [[a method of the face, its arguments…]], "events": { step: { "props",
// "calls" } }, "ramps": [{ "prop", "from", "to", "i0", "i1" }] (set after each step), "until": "act" or "scene"
// (the steps end "tail" seconds after it), "comic" (one line a drawing held, as Spider-Verse paints) }] }.
// A step's line: its time, his near side, the box's corners, then each arm and leg: its points along it in body
// heights from the sheet's origin, the pass that draws each (z: 1 before the box, 2 after), where between two points
// the pass changes (cuts), what the box does to each point (raw: 1 hides it, 2 under it, 0 beside it), what the
// pose gave the limb (given), how many of its first points are its stem (abreast of its socket's face) and the
// edges of that face the stem is cut along (edges). shows: the box's six faces that face the viewer.
Window {
    id: sweep

    readonly property var args: Qt.application.arguments
    readonly property string faceUrl: args[args.length - 2]
    readonly property var spec: JSON.parse(read(args[args.length - 1]))
    property int index: -1

    width: 320
    height: 360
    visible: true
    color: "transparent"

    function read(url) {
        const x = new XMLHttpRequest();
        x.open("GET", url, false);
        x.send();
        return x.responseText;
    }
    // a file is written only by a request that does not wait
    function save(url, text, then) {
        const x = new XMLHttpRequest();
        x.open("PUT", url);
        x.onreadystatechange = () => {
            if (x.readyState === XMLHttpRequest.DONE)
                then();
        };
        x.send(text);
    }
    function apply(face, e) {
        for (const k in e?.props ?? {})
            face[k] = e.props[k];
        for (const c of e?.calls ?? [])
            face[c[0]](...c.slice(1));
    }
    function limb(g, o) {
        return {
            "p": g.pts.map(p => [Math.round((p[0] - o.ox) / o.s * 1e5) / 1e5, Math.round((p[1] - o.oy) / o.s * 1e5) / 1e5]),
            "z": g.lab.join(""),
            "cuts": g.cuts,
            "stem": g.stem,
            "edges": g.edges.map(e => [(e[0][0] - o.ox) / o.s, (e[0][1] - o.oy) / o.s, (e[1][0] - o.ox) / o.s, (e[1][1] - o.oy) / o.s]),
            "given": [].concat(...g.given),
            "raw": g.raw.join(""),
            "d": g.dir,
            "k": g.short
        };
    }
    function line(face, sc, x) {
        const o = sc.comic ? face.poseAt(x) : face.poseNow();
        Projection.frame(o, sc.w, sc.h, face.sheetWidth, face.sheetHeight); // qmllint disable missing-property
        o.trace = true;
        const tr = Body.draw(null, o); // qmllint disable missing-property
        const xf = Projection.bodyXf(o); // qmllint disable missing-property
        const v = Projection.view(o); // qmllint disable missing-property
        const B = Dim.LEG + (o.bob || 0), box = [];
        for (const cx of [-1, 1])
            for (const cy of [0, 1])
                for (const cz of [-1, 1]) {
                    const p = v.p(xf.pt([cx * Dim.W / 2, B + cy * Dim.H, cz * Dim.D / 2]));
                    box.push([(p[0] - o.ox) / o.s, (p[1] - o.oy) / o.s]);
                }
        const r = {
            "t": face.clock,
            "near": tr.near,
            "shows": tr.shows,
            "aw": 0.036,
            "box": box,
            "armL": limb(tr.arms[-1], o),
            "armR": limb(tr.arms[1], o),
            "legL": limb(tr.legs[-1], o),
            "legR": limb(tr.legs[1], o)
        };
        // with the winter sweater on, what may go wrong with its sleeves (test/render/sweater-sweep.ts --limbs)
        if (tr.sleeves)
            r.sleeves = tr.sleeves;
        return r;
    }
    function run(face) {
        const sc = spec.scenarios[index], lines = [];
        face.playing = false;
        apply(face, sc);
        let n = sc.steps ?? 1e9, held = null;
        const until = i => {
            if (sc.until === "act")
                n = i + Math.ceil((face.actLen + face.holdLen() + sc.tail) / sc.dt);
            else if (sc.until === "scene")
                n = i + Math.ceil((face.sceneLength + sc.tail) / sc.dt);
        };
        for (let i = 0; i < n; i++) {
            const e = sc.events?.[i];
            if (e) {
                apply(face, e);
                until(i);
            }
            if (sc.dt > 0)
                face.step(sc.dt);
            for (const r of sc.ramps ?? [])
                if (i >= r.i0 && i <= r.i1)
                    face[r.prop] = r.from + (r.to - r.from) * (i - r.i0) / (r.i1 - r.i0);
            // Spider-Verse keeps a drawing while its held time stands, and a freeze frame holds the idle's clock
            const x = sc.comic ? face.held(face.t - Math.max(0, face.holdU())) : 0;
            if (sc.comic && x === held)
                continue;
            held = x;
            lines.push(JSON.stringify(line(face, sc, x)));
            // one long loop gives the engine no pause to collect in: without this a 16 s sweep holds over 1 GB
            if (i % 256 === 255)
                gc();
        }
        save(spec.out + "/" + sc.name + ".jsonl", lines.join("\n"), next);
    }
    function next() {
        index++;
        loader.source = "";
        if (index >= spec.scenarios.length)
            Qt.quit();
        else
            loader.source = faceUrl;
    }

    Component.onCompleted: next()

    Loader {
        id: loader
        anchors.fill: parent
        onLoaded: {
            // an error would leave the window open for ever
            try {
                sweep.run(item);
            } catch (e) {
                console.error("sweep-limbs: " + sweep.spec.scenarios[sweep.index].name + ": " + e);
                Qt.exit(1);
            }
        }
    }
}

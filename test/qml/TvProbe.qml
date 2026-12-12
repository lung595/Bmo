import QtQuick

// Loads the face headless, seats him in front of a video, plays each act on the clocks at 60 frames a second
// and prints, as JSON lines, how he leaves the act (the biggest jump of his legs and turn from one frame to the
// next, from just before its end) and how he sits after it. Then the screen's picture: the same URL at another
// size, and a data: URL. Arguments after `--`: the face's URL and a data: URL file.
Window {
    id: probe

    readonly property var args: Qt.application.arguments
    property var face: null
    property int stage: 0
    property int waited: 0

    width: 320
    height: 360
    visible: true

    function run(s) {
        for (let i = 0; i < Math.round(s * 60); i++)
            face.step(1 / 60);
    }
    function seated() {
        face.tv = true;
        run(2);
    }
    // the act's start, then the frames from 0.1 s before its end to 2 s after
    function act(name, start) {
        seated();
        const before = face.poseAt(face.t);
        start();
        run(Math.max(0, face.actLen + face.holdLen() - 0.1));
        let last = face.poseAt(face.t), jump = {
            "legs": 0,
            "turn": 0
        };
        for (let i = 0; i < 126; i++) {
            face.step(1 / 60);
            const o = face.poseAt(face.t);
            jump.legs = Math.max(jump.legs, Math.abs((o.legs || 0) - (last.legs || 0)));
            // a whole turn more or less is the same view
            jump.turn = Math.max(jump.turn, Math.abs(Math.atan2(Math.sin(o.turn - last.turn), Math.cos(o.turn - last.turn))));
            last = o;
        }
        console.info("RESULT " + JSON.stringify({
            "name": name,
            "jump": jump,
            "legs": last.legs || 0,
            "facing": Math.cos(last.turn - before.turn),
            "tvW": face.tvW
        }));
    }
    function scenarios() {
        const f = face;
        act("manual", () => f.doAct("skate", "", null, {
                "words": "manual:clean"
            }));
        act("frontside_180", () => f.doAct("skate", "", null, {
                "words": "frontside_180:clean"
            }));
        act("backside_180", () => f.doAct("skate", "", null, {
                "words": "backside_180:clean"
            }));
        act("pivot", () => f.doAct("skate", "", null, {
                "words": "pivot:clean"
            }));
        act("manual-bail", () => f.doAct("skate", "", null, {
                "words": "manual:bail"
            }));
        act("fall", () => f.fall(1, 0, "sit"));
        act("backflip", () => f.doAct("backflip", ""));
        act("cartwheel", () => f.doAct("cartwheel", ""));
    }

    Loader {
        source: probe.args[probe.args.length - 2]
        onLoaded: {
            probe.face = item;
            probe.face.playing = false;
            probe.scenarios();
            // the picture: first a wide one, then the same URL announced at another size
            probe.face.art = {
                "url": Qt.resolvedUrl("../render/cover.png"),
                "w": 400,
                "h": 100
            };
            probe.face.art = {
                "url": Qt.resolvedUrl("../render/cover.png"),
                "w": 200,
                "h": 200
            };
            tick.start();
        }
    }
    Timer {
        id: tick
        interval: 50
        repeat: true
        onTriggered: {
            const f = probe.face;
            f.step(1 / 60);
            f.redraw();
            if (!f.artReady && ++probe.waited < 60)
                return;
            probe.waited = 0;
            console.info("RESULT " + JSON.stringify({
                "name": "art-" + probe.stage,
                "ready": f.artReady,
                "size": f.artLoaded ? [f.artLoaded.w, f.artLoaded.h] : null
            }));
            if (probe.stage++ === 0) {
                const x = new XMLHttpRequest();
                x.open("GET", Qt.resolvedUrl("file://" + probe.args[probe.args.length - 1]), false);
                x.send();
                f.art = {
                    "url": x.responseText.trim(),
                    "w": 200,
                    "h": 300
                };
                return;
            }
            stop();
            // a last paint with the picture on his screen, for the canvas to say if it refuses it
            f.artK = 1;
            f.painted.connect(() => Qt.callLater(Qt.quit));
            f.redraw();
        }
    }
}

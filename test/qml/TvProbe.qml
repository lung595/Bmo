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
        face.artPlaying = true;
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
        // a move started in his seat: how he rises into it
        seated();
        let last = f.poseAt(f.t), rise = 0;
        f.doAct("backflip", "");
        for (let i = 0; i < 30; i++) {
            f.step(1 / 60);
            const o = f.poseAt(f.t);
            rise = Math.max(rise, Math.abs((o.legs || 0) - (last.legs || 0)), Math.abs(o.pos[1] - last.pos[1]));
            last = o;
        }
        console.info("RESULT " + JSON.stringify({
            "name": "rise",
            "jump": rise
        }));
        screens();
    }
    // what his screen shows (and whether he sits) for each thing he does in front of a video
    function screens() {
        const f = face, out = {};
        const at = (name, s) => {
            run(s);
            out[name] = [f.tvScreen, Math.round(f.tvW * 100) / 100];
        };
        f.tv = false;
        run(1);
        seated();
        at("seated", 0.5);
        f.doAct("backflip", "");
        at("move", 0.3);
        at("move-hop", f.actLen - 0.3 + 0.2);
        at("move-after", 1.5);
        f.doAct("frontflip", "", null, null, 3);
        at("repeat", 1);
        run(f.actLen + 2);
        f.doAct("skate", "", null, {
            "words": "kickflip:clean"
        });
        at("skate", 0.5);
        run(f.actLen + 2);
        f.doAct("", "", [
            {
                "t": 0.4,
                "turn": 1.2
            }
        ]);
        at("keys", 0.2);
        run(f.actLen + 2);
        f.doAct("hey", "");
        at("hey", 0.3);
        run(f.actLen + 2);
        f.doAct("fart", "");
        at("fart", 0.3);
        run(f.actLen + 2);
        f.play("swap");
        at("swap", 1);
        at("swap-after", f.sceneLength + 1.5);
        f.dancing = true;
        at("think", 0.5);
        f.dancing = false;
        at("think-after", 0.7);
        f.talking = true;
        at("talk", 0.3);
        f.talking = false;
        at("talk-after", 0.7);
        f.speakAt(f.clock + 0.1, [[0, "open"], [300, "rest"]], 900);
        at("voice", 0.5);
        at("voice-after", 1.2);
        f.artPlaying = false;
        at("paused", 0.2);
        at("paused-rising", 0.3);
        at("paused-up", 1);
        f.artPlaying = true;
        at("replay-hop", 0.3);
        at("replay", 1.2);
        f.tv = false;
        at("stopped", 1);
        f.tv = true;
        at("video-again", 2);
        console.info("RESULT " + JSON.stringify({
            "name": "screens",
            "screens": out
        }));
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
            // the media controls only with the picture on his screen
            f.tv = true;
            f.artPlaying = true;
            probe.run(2);
            const withArt = f.tvControls();
            f.doAct("backflip", "");
            probe.run(0.3);
            console.info("RESULT " + JSON.stringify({
                "name": "controls",
                "art": withArt,
                "face": f.tvControls()
            }));
            // a last paint with the picture on his screen, for the canvas to say if it refuses it
            f.artK = 1;
            f.painted.connect(() => Qt.callLater(Qt.quit));
            f.redraw();
        }
    }
}

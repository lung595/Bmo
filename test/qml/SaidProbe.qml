import QtQuick

// Loads the chat's FaceBox headless, plays a skate ride that fails, and prints what he says (the `said` the chat
// sends to the daemon to be spoken): his Ouch as he hits the ground, then the line once he is up. Arguments after
// `--`: "rizz" to show the rizz line instead (written in French, said in English), or "ouch" for eight falls in a
// row (their Ouch only), then FaceBox's URL.
Window {
    id: probe

    readonly property var args: Qt.application.arguments
    // the FaceBox, untyped: it is loaded by URL
    property var box: null
    // "rizz", "ouch", or "--" (the skate ride)
    readonly property string mode: args[args.length - 2]
    property int saids: 0

    width: 300
    height: 300

    Loader {
        source: probe.args[probe.args.length - 1]
        anchors.fill: parent
        onLoaded: {
            probe.box = item;
            probe.box.said.connect(text => {
                console.info("SAID " + text);
                const left = (probe.mode === "ouch" ? 8 : probe.mode === "rizz" ? 1 : 2) - ++probe.saids;
                if (left === 0)
                    Qt.callLater(Qt.quit);
                else if (probe.mode === "ouch")
                    Qt.callLater(() => probe.box.face.fell("vexed", 20, "", 0.001));
            });
            if (probe.mode === "ouch")
                probe.box.face.fell("vexed", 20, "", 0.001);
            else if (probe.mode === "rizz")
                probe.box.sayLater("T'es en manque hein !", 10, true, "Feeling needy, huh?");
            else
                probe.box.face.doAct("skate", "", null, {
                    "words": "kickflip:bail"
                });
        }
    }
    Timer {
        interval: 30000
        running: true
        onTriggered: {
            console.info("TIMEOUT");
            Qt.exit(1);
        }
    }
}

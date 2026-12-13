import QtQuick

// Loads the chat's FaceBox headless, plays a skate ride that fails, and prints the line he says once he is up
// (the `said` the chat sends to the daemon to be spoken) and the bubble's text. Arguments after `--`: "rizz" to
// show the rizz line instead (written in French, said in English), then FaceBox's URL.
Window {
    id: probe

    readonly property var args: Qt.application.arguments
    // the FaceBox, untyped: it is loaded by URL
    property var box: null
    readonly property bool rizz: args[args.length - 2] === "rizz"

    width: 300
    height: 300

    Loader {
        source: probe.args[probe.args.length - 1]
        anchors.fill: parent
        onLoaded: {
            probe.box = item;
            probe.box.said.connect(text => {
                console.info("SAID " + text);
                Qt.callLater(Qt.quit);
            });
            if (probe.rizz)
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

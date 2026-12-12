import QtQuick
import "../face"

// Bmo's own box, on the left of the chat: he dances while he works, talks while the reply comes, leans in to
// listen, and says a line in a bubble once he is up after a fall.
Item {
    id: box

    property alias face: face
    // Settings › Motion, and what the chat is doing
    property alias poseRate: face.poseRate
    property alias comic: face.comic
    property alias dancing: face.dancing
    property alias talking: face.talking
    property bool listening: false
    // the reply language: fr, en or auto (auto speaks French, like the rest of the plugin)
    property string lang: "fr"

    // knocked over: how he takes it, in the reply language (off his skateboard: skateLines)
    readonly property var skateLines: ({
            "vexed": {
                "fr": ["La planche a triché !", "Elle a bougé toute seule, BMO le jure."],
                "en": ["The board cheated!", "It moved by itself, BMO swears."]
            },
            "dazed": {
                "fr": ["Ouh... la planche tourne encore ?", "BMO a vu sa vie défiler."],
                "en": ["Ooh... is the board still spinning?", "BMO saw his whole life go by."]
            },
            "laugh": {
                "fr": ["Hihi ! Une chute de pro !", "C'était un nouveau trick. Si si."],
                "en": ["Hehe! A pro fall!", "That was a new trick. Really."]
            }
        })
    readonly property var fallLines: ({
            "vexed": {
                "fr": ["Hé ! BMO dansait !", "Pas gentil ! BMO était occupé.", "Aïe ! On ne pousse pas BMO !"],
                "en": ["Hey! BMO was dancing!", "Not nice! BMO was busy.", "Ow! No pushing BMO!"]
            },
            "dazed": {
                "fr": ["Ouh... BMO voit des étoiles.", "Où suis-je ? Ah, chez moi."],
                "en": ["Ooh... BMO sees stars.", "Where am I? Oh, home."]
            },
            "laugh": {
                "fr": ["Hihi ! Encore !", "BMO a fait exprès. Si si."],
                "en": ["Hehe! Again!", "BMO did that on purpose. Really."]
            }
        })

    Face {
        id: face
        // his drawing sits high in its frame (room for the swap's jump): lowered to the box's middle
        anchors.fill: parent
        anchors.topMargin: 44
        // once he is up, a line in a bubble over him
        onFell: (reaction, upAt, what) => {
            const says = (what === "skate" ? box.skateLines : box.fallLines)[reaction][box.lang === "en" ? "en" : "fr"];
            fallLine.text = says[Math.floor(Math.random() * says.length)];
            fallSay.interval = upAt * 1000;
            fallSay.restart();
        }
        Timer {
            id: fallSay
            onTriggered: {
                fallBubble.opacity = 1;
                fallHide.restart();
            }
        }
        Timer {
            id: fallHide
            interval: 2600
            onTriggered: fallBubble.opacity = 0
        }
        Rectangle {
            id: fallBubble
            anchors.horizontalCenter: parent.horizontalCenter
            y: -34
            width: fallLine.implicitWidth + 20
            height: fallLine.implicitHeight + 10
            radius: 10
            color: "#fffbe6"
            border.color: "#1c1c1c"
            border.width: 2
            opacity: 0
            visible: opacity > 0
            Behavior on opacity {
                NumberAnimation {
                    duration: 160
                }
            }
            Text {
                id: fallLine
                anchors.centerIn: parent
                color: "#1c1c1c"
                font.pixelSize: 12
                font.weight: Font.Bold
            }
        }
        rotation: box.listening ? 7 : 0
        transformOrigin: Item.Bottom
        Behavior on rotation {
            SpringAnimation {
                spring: 3
                damping: 0.3
            }
        }
    }
}

import QtQuick
import Quickshell
import Quickshell.Io
import qs.Common
import qs.DCommon.Widgets

// The chat in the open Island: Bmo on the left in a box of his own, where he dances while he
// works; on the right a timeline of the exchanges (one time per question, a carousel once it
// overflows), the reply chosen in it, and the field. Talks to the daemon (daemon/bmo.ts) over
// its Unix socket, in JSON lines, and starts it when nothing answers.
Item {
    id: chat

    // The Island's controller, told the size of the sheet
    property var controller: null
    // Passed on to the face by the plugin (Settings › Motion)
    property alias poseRate: face.poseRate
    property alias comic: face.comic

    readonly property int sheetWidth: 720
    readonly property int sheetHeight: 400
    implicitWidth: sheetWidth
    implicitHeight: sheetHeight

    // One exchange per question: { at, ask, reply, tools }
    property var exchanges: []
    property int selected: -1
    readonly property var shown: selected >= 0 && selected < exchanges.length ? exchanges[selected] : null
    property bool busy: false
    property bool startTried: false
    readonly property string daemon: Qt.resolvedUrl("../daemon/bmo.ts").toString().replace(/^file:\/\//, "").replace(/\?.*$/, "")

    function play(name) {
        face.play(name);
    }

    function send(text) {
        text = text.trim();
        if (!text || !socket.connected)
            return false;
        socket.write(JSON.stringify({ "type": "say", "text": text }) + "\n");
        socket.flush();
        return true;
    }

    // exchanges is replaced, never changed in place, so the bindings see each change
    function update(fn) {
        const list = exchanges.slice();
        fn(list);
        const follow = selected === exchanges.length - 1 || selected < 0;
        exchanges = list;
        if (follow)
            selected = list.length - 1;
    }

    function handle(line) {
        let ev;
        try {
            ev = JSON.parse(line);
        } catch (e) {
            return;
        }
        if (ev.type === "history") {
            const list = [];
            for (const m of ev.messages) {
                if (m.role === "user")
                    list.push({ "at": m.at, "ask": m.text, "reply": "", "tools": [] });
                else if (list.length)
                    list[list.length - 1].reply = m.text;
            }
            exchanges = list;
            selected = list.length - 1;
            busy = false;
        } else if (ev.type === "user") {
            update(l => l.push({ "at": ev.at || Date.now(), "ask": ev.text, "reply": "", "tools": [] }));
            busy = true;
        } else if (ev.type === "delta") {
            update(l => {
                if (l.length)
                    l[l.length - 1] = Object.assign({}, l[l.length - 1], { "reply": l[l.length - 1].reply + ev.text });
            });
            talkHold.restart();
        } else if (ev.type === "tool") {
            update(l => {
                if (l.length)
                    l[l.length - 1] = Object.assign({}, l[l.length - 1], { "tools": l[l.length - 1].tools.concat([ev.name]) });
            });
        } else if (ev.type === "done") {
            update(l => {
                if (l.length && ev.text)
                    l[l.length - 1] = Object.assign({}, l[l.length - 1], { "reply": ev.text });
            });
            busy = false;
        } else if (ev.type === "error") {
            update(l => {
                if (l.length)
                    l[l.length - 1] = Object.assign({}, l[l.length - 1], { "reply": l[l.length - 1].reply + "\n⚠ " + ev.message });
            });
            busy = false;
        }
    }

    Socket {
        id: socket
        path: (Quickshell.env("XDG_RUNTIME_DIR") || "/tmp") + "/bmo.sock"
        connected: true
        parser: SplitParser {
            onRead: data => chat.handle(data)
        }
        onConnectedChanged: {
            if (connected)
                retry.stop();
            else
                retry.start();
        }
        onError: retry.start()
    }
    // Nothing answers: start the daemon once (detached, it outlives DMS), then try again
    Timer {
        id: retry
        interval: 400
        repeat: true
        property int tries: 0
        onTriggered: {
            if (socket.connected || ++tries > 25) {
                stop();
                return;
            }
            if (!chat.startTried) {
                chat.startTried = true;
                Quickshell.execDetached(["node", chat.daemon, "--start"]);
            }
            socket.connected = false;
            socket.connected = true;
        }
    }
    // the mouth keeps moving a moment after the last words arrived
    Timer {
        id: talkHold
        interval: 350
    }

    // The plugin hands the controller over once the chat is loaded, after onCompleted
    onControllerChanged: {
        controller?.setPowerMenuContentWidth(sheetWidth);
        controller?.setDestinationContentHeight("powermenu", sheetHeight);
        controller?.markVisualsReady("powermenu");
    }
    // The Island calls this (through the plugin's loader) when it gives the sheet the keyboard
    function focusFace() {
        field.forceActiveFocus();
    }
    Component.onDestruction: controller?.setVisualsReady("powermenu", false)

    // Bmo's own box, on the left
    Item {
        id: box
        x: 12
        y: 12
        width: 190
        height: parent.height - 24
        BmoFace2D {
            id: face
            anchors.fill: parent
            dancing: chat.busy
            talking: talkHold.running
        }
    }

    Column {
        id: right
        x: box.x + box.width + 12
        y: 18
        width: parent.width - x - 18
        height: parent.height - 36
        spacing: 12

        // The timeline: one time per question, joined by short lines; a carousel once it overflows
        Item {
            width: parent.width
            height: 40
            visible: chat.exchanges.length > 0

            DIconButton {
                id: older
                anchors.left: parent.left
                anchors.verticalCenter: parent.verticalCenter
                visible: times.contentX > 1
                iconName: "chevron_left"
                onClicked: times.contentX = Math.max(0, times.contentX - times.width * 0.7)
            }
            ListView {
                id: times
                anchors.left: older.visible ? older.right : parent.left
                anchors.leftMargin: older.visible ? 6 : 0
                anchors.right: today.visible ? today.left : parent.right
                anchors.rightMargin: today.visible ? 6 : 0
                height: parent.height
                orientation: ListView.Horizontal
                clip: true
                model: chat.exchanges.length
                boundsBehavior: Flickable.StopAtBounds
                onCountChanged: positionViewAtEnd()
                delegate: Row {
                    required property int index
                    spacing: 0
                    height: times.height
                    Rectangle {
                        visible: index > 0
                        width: 14
                        height: 3
                        radius: 1.5
                        anchors.verticalCenter: parent.verticalCenter
                        color: Theme.outline
                        opacity: 0.6
                    }
                    Item {
                        width: index > 0 ? 6 : 0
                        height: 1
                        visible: index > 0
                    }
                    Rectangle {
                        readonly property bool on: index === chat.selected
                        width: label.implicitWidth + (on ? 32 : 26)
                        height: 40
                        radius: 20
                        color: on ? Theme.primary : Theme.surfaceContainerHigh
                        Behavior on width {
                            NumberAnimation {
                                duration: 180
                                easing.type: Easing.OutBack
                            }
                        }
                        Text {
                            id: label
                            anchors.centerIn: parent
                            text: Qt.formatTime(new Date(chat.exchanges[index]?.at ?? 0), "HH:mm")
                            color: parent.on ? Theme.onPrimary : Theme.surfaceText
                            font.pixelSize: Theme.fontSizeMedium
                            font.weight: parent.on ? Font.Bold : Font.Medium
                        }
                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onClicked: chat.selected = index
                        }
                        Item {
                            width: 6
                            height: 1
                        }
                    }
                    Item {
                        width: 6
                        height: 1
                    }
                }
            }
            DButton {
                id: today
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                visible: times.contentWidth > times.width + 1 && chat.selected !== chat.exchanges.length - 1
                text: "Maintenant"
                onClicked: {
                    chat.selected = chat.exchanges.length - 1;
                    times.positionViewAtEnd();
                }
            }
        }

        // The exchange chosen in the timeline
        Flickable {
            id: replyView
            width: parent.width
            height: right.height - y - fieldRow.height - right.spacing
            contentHeight: replyCol.height
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            Column {
                id: replyCol
                width: replyView.width
                spacing: 4
                Text {
                    width: parent.width
                    visible: !!chat.shown
                    text: "Toi · " + (chat.shown?.ask ?? "")
                    color: Theme.surfaceVariantText
                    font.pixelSize: Theme.fontSizeSmall
                    elide: Text.ElideRight
                }
                Text {
                    width: parent.width
                    text: chat.shown ? (chat.shown.reply || (chat.busy && chat.selected === chat.exchanges.length - 1 ? "…" : "")) : "Bip ! Qu'est-ce qu'on fait ?"
                    color: Theme.surfaceText
                    font.pixelSize: 20
                    font.weight: Font.Medium
                    wrapMode: Text.Wrap
                    lineHeight: 1.15
                }
                // what he touched; the live widgets come in the next step
                Flow {
                    width: parent.width
                    spacing: 6
                    topPadding: 6
                    Repeater {
                        model: chat.shown?.tools ?? []
                        Rectangle {
                            required property string modelData
                            width: chip.implicitWidth + 20
                            height: 28
                            radius: 14
                            color: Theme.surfaceContainerHigh
                            Text {
                                id: chip
                                anchors.centerIn: parent
                                text: modelData
                                color: Theme.surfaceVariantText
                                font.pixelSize: Theme.fontSizeSmall
                            }
                        }
                    }
                }
            }
        }

        Row {
            id: fieldRow
            width: parent.width
            height: 48
            spacing: 8
            DTextField {
                id: field
                width: parent.width - sendBtn.width - parent.spacing
                height: parent.height
                expressive: true
                placeholderText: socket.connected ? "Écrire à Bmo…" : "Bmo se réveille…"
                onAccepted: {
                    if (chat.send(text))
                        clear();
                }
                Keys.onEscapePressed: chat.controller?.requestCollapse()
            }
            DIconButton {
                id: sendBtn
                anchors.verticalCenter: parent.verticalCenter
                variant: "filled"
                size: "m"
                iconName: "send"
                enabled: socket.connected && field.text.trim().length > 0
                onClicked: {
                    if (chat.send(field.text))
                        field.clear();
                }
            }
        }
    }
}

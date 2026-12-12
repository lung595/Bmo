import QtQuick
import Quickshell
import Quickshell.Io
import qs.Common
import qs.DCommon.Widgets

// The chat in the open Island: Bmo on the left in a box of his own, where he dances while he
// works; on the right a timeline of the exchanges (a rail that zooms on the chosen one), the
// reply chosen in it, and the field. Talks to the daemon (daemon/bmo.ts) over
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
    // exchanges from this index on pop into the timeline (older ones came with the history)
    property int popFrom: 0
    readonly property var topics: ({
            "media_control": ["music_note", "musique"],
            "volume": ["volume_up", "volume"],
            "list_windows": ["select_window", "fenêtres"],
            "focus_window": ["select_window", "fenêtres"],
            "list_apps": ["apps", "applis"],
            "open_app": ["apps", "applis"],
            "run_shell": ["terminal", "commande"],
            "read_file": ["description", "fichier"],
            "write_file": ["edit_document", "fichier"]
        })

    // The icon and the word for an exchange: from the first tool it used, else its first words
    function topic(e) {
        const t = topics[e?.tools?.[0]];
        if (t)
            return { "icon": t[0], "label": t[1] };
        const words = (e?.ask ?? "").split(/\s+/).slice(0, 3).join(" ");
        return { "icon": "chat_bubble", "label": words };
    }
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
            popFrom = list.length;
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

        // The timeline: a rail with one step per question. The chosen one is big (icon, time, what
        // it was about), its neighbours shrink step by step to an icon, then to dots. It stays in the
        // middle; the wheel (or a click) moves along the rail and the reply follows.
        Item {
            width: parent.width
            height: 48
            visible: chat.exchanges.length > 0
            Item {
                id: bar
                width: parent.width - (now.visible ? now.width + 10 : 0)
                height: 48
                clip: true
                Behavior on width {
                    NumberAnimation {
                        duration: 220
                        easing.type: Easing.OutCubic
                    }
                }

                // width of a step by its distance to the chosen one (the layout below uses the same)
                function stepWidth(d) {
                    return [168, 92, 78, 24, 10][d] ?? 6;
                }
                readonly property var centers: {
                    const out = [];
                    let x = 0;
                    for (let i = 0; i < chat.exchanges.length; i++) {
                        const w = stepWidth(Math.min(Math.abs(i - chat.selected), 5));
                        out.push(x + w / 2);
                        x += w + rail.spacing;
                    }
                    return out;
                }

                Rectangle {
                    x: rail.x + (bar.centers[0] ?? 0)
                    width: (bar.centers[bar.centers.length - 1] ?? 0) - (bar.centers[0] ?? 0)
                    anchors.verticalCenter: parent.verticalCenter
                    height: 2
                    radius: 1
                    color: Theme.outline
                    opacity: 0.45
                }
                Row {
                    id: rail
                    height: parent.height
                    spacing: 8
                    x: bar.width / 2 - (bar.centers[chat.selected] ?? 0)
                    Behavior on x {
                        SpringAnimation {
                            spring: 3.5
                            damping: 0.32
                        }
                    }
                    Repeater {
                        model: chat.exchanges.length
                        Rectangle {
                            id: step
                            required property int index
                            readonly property int d: Math.min(Math.abs(index - chat.selected), 5)
                            readonly property var topic: chat.topic(chat.exchanges[index])
                            anchors.verticalCenter: parent.verticalCenter
                            width: bar.stepWidth(d)
                            height: [42, 34, 28, 24, 10][d] ?? 6
                            radius: height / 2
                            color: d === 0 ? Theme.primary : d === 1 ? Theme.surfaceContainerHighest : d < 4 ? Theme.surfaceContainerHigh : Theme.outline
                            opacity: d === 5 ? 0.5 : 1
                            clip: true
                            Behavior on width {
                                SpringAnimation {
                                    spring: 3.5
                                    damping: 0.32
                                }
                            }
                            Behavior on height {
                                SpringAnimation {
                                    spring: 3.5
                                    damping: 0.32
                                }
                            }
                            Behavior on color {
                                ColorAnimation {
                                    duration: 180
                                }
                            }
                            // a new exchange pops in
                            Component.onCompleted: {
                                if (index >= chat.popFrom)
                                    pop.start();
                            }
                            NumberAnimation on scale {
                                id: pop
                                running: false
                                from: 0
                                to: 1
                                duration: 450
                                easing.type: Easing.OutBack
                                easing.overshoot: 2.2
                            }
                            Row {
                                anchors.centerIn: parent
                                spacing: 6
                                visible: step.d < 4
                                DIcon {
                                    anchors.verticalCenter: parent.verticalCenter
                                    name: step.topic.icon
                                    size: step.d === 0 ? 18 : step.d === 3 ? 12 : 15
                                    filled: step.d === 0
                                    color: step.d === 0 ? Theme.onPrimary : step.d === 1 ? Theme.surfaceText : Theme.surfaceVariantText
                                }
                                Text {
                                    anchors.verticalCenter: parent.verticalCenter
                                    visible: step.d < 3
                                    text: Qt.formatTime(new Date(chat.exchanges[step.index]?.at ?? 0), "HH:mm") + (step.d === 0 ? "  ·  " + step.topic.label : "")
                                    width: Math.min(implicitWidth, step.width - 50)
                                    elide: Text.ElideRight
                                    color: step.d === 0 ? Theme.onPrimary : step.d === 1 ? Theme.surfaceText : Theme.surfaceVariantText
                                    font.pixelSize: step.d === 0 ? 14 : step.d === 1 ? 12 : 11
                                    font.weight: step.d === 0 ? Font.Bold : Font.Medium
                                }
                            }
                            MouseArea {
                                anchors.fill: parent
                                anchors.margins: -4
                                cursorShape: Qt.PointingHandCursor
                                onClicked: chat.selected = step.index
                            }
                        }
                    }
                }
                // the wheel walks the rail, one step per notch (a touchpad adds up its small moves)
                WheelHandler {
                    property real acc: 0
                    onWheel: e => {
                        acc += Math.abs(e.angleDelta.x) > Math.abs(e.angleDelta.y) ? e.angleDelta.x : -e.angleDelta.y;
                        while (Math.abs(acc) >= 120) {
                            const dir = acc > 0 ? 1 : -1;
                            acc -= dir * 120;
                            chat.selected = Math.max(0, Math.min(chat.exchanges.length - 1, chat.selected + dir));
                        }
                    }
                }
            }
            // in a slot of its own on the right, so it never covers the rail
            DButton {
                id: now
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                visible: chat.selected < chat.exchanges.length - 2
                text: "Maintenant"
                onClicked: chat.selected = chat.exchanges.length - 1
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

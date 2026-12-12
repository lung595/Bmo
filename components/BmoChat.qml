import QtQuick
import Quickshell
import Quickshell.Io
import qs.Common
import qs.Services
import qs.DCommon.Widgets

// The chat in the open Island: Bmo on the left in a box of his own, where he dances while he
// works and listens while you talk; on the right a timeline of the exchanges (a rail that zooms on
// the chosen one, the mic at its end), the reply in Bmo's green screen, and the field. Hold Space
// on the empty field to talk: the field turns into the mic pill, and on release what he understood
// lands in the field to read; Enter sends it. Talks to the daemon (daemon/bmo.ts) over its Unix
// socket, in JSON lines, and starts it when nothing answers.
FocusScope {
    id: chat
    focus: true

    // The Island's controller, told the size of the sheet
    property var controller: null
    // Passed on to the face by the plugin (Settings › Motion)
    property alias poseRate: face.poseRate
    property alias comic: face.comic

    readonly property int sheetWidth: 720
    readonly property int sheetHeight: 440
    implicitWidth: sheetWidth
    implicitHeight: sheetHeight

    // One exchange per question: { at, ask, reply, tools }
    property var exchanges: []
    property int selected: -1
    readonly property var shown: selected >= 0 && selected < exchanges.length ? exchanges[selected] : null
    property bool busy: false
    // what a bmo-pc tool asks you (run a command, read or write a file): the first one is on the screen
    property var asks: []
    function answer(yes) {
        if (!asks.length || !socket.connected)
            return;
        socket.write(JSON.stringify({ "type": "answer", "id": asks[0].id, "yes": yes }) + "\n");
        socket.flush();
        asks = asks.slice(1);
    }
    // the voice: recording now, the live levels (0..1, newest last), the mic warning, the phrase to review
    property bool listening: false
    // a start was sent and its answer is not back yet
    property bool listenAsked: false
    property var levels: []
    property string warn: ""
    property string lang: "fr"
    property real listenStart: 0
    property int mutedNudge: 0
    readonly property bool muted: AudioService.source?.audio?.muted ?? false
    readonly property int levelCount: 44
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

    function listen(on) {
        if (!socket.connected)
            return;
        if (on && muted) {
            mutedNudge++;
            return;
        }
        socket.write(JSON.stringify(on ? { "type": "listen", "on": true, "lang": lang } : { "type": "listen", "on": false }) + "\n");
        socket.flush();
    }
    function cancelListen() {
        socket.write(JSON.stringify({ "type": "listen", "cancel": true }) + "\n");
        socket.flush();
    }
    function sendField() {
        if (send(input.text))
            input.text = "";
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
        } else if (ev.type === "listen") {
            listening = ev.on;
            listenAsked = false;
            if (ev.on) {
                levels = [];
                listenStart = Date.now();
                selected = exchanges.length - 1;
            }
        } else if (ev.type === "level") {
            // a soft curve, so speech fills the bars and silence stays low
            const l = levels.length >= levelCount ? levels.slice(1) : levels.slice();
            l.push(Math.min(1, Math.sqrt(ev.rms) * 1.6));
            levels = l;
        } else if (ev.type === "warn") {
            warn = ev.warn || "";
        } else if (ev.type === "heard") {
            // what whisper understood goes in the field, to read before Enter
            if (ev.text)
                input.text = (input.text ? input.text + " " : "") + ev.text;
            input.cursorPosition = input.text.length;
            input.forceActiveFocus();
        } else if (ev.type === "ask") {
            if (!asks.some(a => a.id === ev.id))
                asks = asks.concat([ev]);
        } else if (ev.type === "answered") {
            asks = asks.filter(a => a.id !== ev.id);
        } else if (ev.type === "error") {
            update(l => {
                if (l.length)
                    l[l.length - 1] = Object.assign({}, l[l.length - 1], { "reply": l[l.length - 1].reply + "\n⚠ " + ev.message });
            });
            busy = false;
            listening = false;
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
    // The Island calls this (through the plugin's loader) when it gives the sheet the keyboard;
    // the sheet also takes it itself once open, since the Island may focus only its own wrapper
    function focusFace() {
        input.forceActiveFocus();
    }
    Connections {
        target: chat.controller
        function onExpandedChanged() {
            if (chat.controller.expanded)
                Qt.callLater(chat.focusFace);
        }
    }
    Component.onCompleted: Qt.callLater(focusFace)

    FontLoader {
        id: vt323
        source: "../assets/fonts/VT323-Regular.ttf"
    }
    Component.onDestruction: controller?.setVisualsReady("powermenu", false)

    // Bmo's own box, on the left; he leans in to listen
    Item {
        id: box
        x: 6
        y: 6
        width: 262
        height: bottomBar.y - y - 4
        BmoFace2D {
            id: face
            // his drawing sits high in its frame (room for the swap's jump): lowered to the box's middle
            anchors.fill: parent
            anchors.topMargin: 44
            dancing: chat.busy
            talking: talkHold.running
            rotation: chat.listening ? 7 : 0
            transformOrigin: Item.Bottom
            Behavior on rotation {
                SpringAnimation {
                    spring: 3
                    damping: 0.3
                }
            }
        }
    }

    Column {
        id: right
        x: box.x + box.width + 14
        y: 20
        width: parent.width - x - 22
        height: bottomBar.y - y - 18
        spacing: 16

        // The timeline: a rail with one step per question. The chosen one is big (icon, time, what
        // it was about), its neighbours shrink step by step to an icon, then to dots. It stays in the
        // middle, except near the end, where the rail ends right against the mic; the wheel (or a
        // click) moves along the rail and the reply follows.
        Item {
            width: parent.width
            height: 48
            Item {
                id: bar
                width: parent.width - slot.width - 8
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
                readonly property real railWidth: chat.exchanges.length ? (centers[centers.length - 1] + stepWidth(Math.min(Math.abs(chat.exchanges.length - 1 - chat.selected), 5)) / 2) : 0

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
                    // the chosen one in the middle, but the rail's end never leaves a gap before the mic
                    x: Math.max(bar.width / 2 - (bar.centers[chat.selected] ?? 0), bar.width - bar.railWidth)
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
                            height: [38, 32, 28, 24, 8][d] ?? 6
                            // flat: barely rounded tabs; the chosen one a quiet tint of your colour
                            radius: d < 4 ? 8 : height / 2
                            color: d === 0 ? Qt.alpha(Theme.primary, 0.14) : d < 4 ? Theme.surfaceContainer : Theme.outline
                            border.width: d === 0 ? 1 : 0
                            border.color: Qt.alpha(Theme.primary, 0.35)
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
                                    color: step.d === 0 ? Theme.primary : step.d === 1 ? Theme.surfaceText : Theme.surfaceVariantText
                                }
                                Text {
                                    anchors.verticalCenter: parent.verticalCenter
                                    visible: step.d < 3
                                    text: Qt.formatTime(new Date(chat.exchanges[step.index]?.at ?? 0), "HH:mm") + (step.d === 0 ? "  ·  " + step.topic.label : "")
                                    width: Math.min(implicitWidth, step.width - 50)
                                    elide: Text.ElideRight
                                    color: step.d === 0 ? Theme.primary : step.d === 1 ? Theme.surfaceText : Theme.surfaceVariantText
                                    font.pixelSize: step.d === 0 ? 13 : step.d === 1 ? 12 : 11
                                    font.weight: step.d === 0 ? Font.DemiBold : Font.Medium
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
            // its own slot on the right, so it never covers the rail: back to now, and the mic
            Row {
                id: slot
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                spacing: 8
                DButton {
                    anchors.verticalCenter: parent.verticalCenter
                    visible: chat.selected < chat.exchanges.length - 2
                    text: "Maintenant"
                    onClicked: chat.selected = chat.exchanges.length - 1
                }
                Rectangle {
                    anchors.verticalCenter: parent.verticalCenter
                    width: 36
                    height: 36
                    radius: 8
                    color: gear.containsMouse ? Theme.surfaceContainerHigh : "transparent"
                    border.width: 1
                    border.color: Qt.alpha(Theme.outline, 0.4)
                    DIcon {
                        anchors.centerIn: parent
                        name: "settings"
                        size: 18
                        color: Theme.surfaceVariantText
                    }
                    MouseArea {
                        id: gear
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: {
                            chat.controller?.requestCollapse();
                            Quickshell.execDetached(["dms", "ipc", "call", "settings", "openWith", "plugin:bmo"]);
                        }
                    }
                }
                MicPill {
                    anchors.verticalCenter: parent.verticalCenter
                    listening: chat.listening
                    muted: chat.muted
                    shake: chat.mutedNudge
                    onToggleMute: AudioService.toggleMicMute()
                }
            }
        }

        // Bmo's green screen: the chosen exchange, or what you are saying / just said
        Rectangle {
            id: screen
            width: parent.width
            // as tall as its text, up to the room left above the mic
            height: Math.min(right.height - y, screenCol.height + 36)
            radius: 10
            Behavior on height {
                NumberAnimation {
                    duration: 260
                    easing.type: Easing.OutCubic
                }
            }
            // Bmo's own colour, a quiet green
            color: "#21322a"
            border.width: 1
            border.color: Qt.alpha("#6fc596", 0.12)
            readonly property bool live: chat.listening
            readonly property var ask: chat.asks[0] ?? null
            readonly property string label: ask ? "> " + ask.title.toUpperCase() : chat.listening ? "> J'ÉCOUTE…" : chat.shown ? "> " + chat.shown.ask.toUpperCase() : "> BIP !"
            Flickable {
                id: replyView
                anchors.fill: parent
                anchors.margins: 18
                contentHeight: screenCol.height
                clip: true
                boundsBehavior: Flickable.StopAtBounds
                Column {
                    id: screenCol
                    width: replyView.width
                    spacing: 4
                    // another exchange fades and slides in
                    Connections {
                        target: chat
                        function onSelectedChanged() {
                            swap.restart();
                        }
                    }
                    ParallelAnimation {
                        id: swap
                        NumberAnimation { target: screenCol; property: "opacity"; from: 0; to: 1; duration: 220; easing.type: Easing.OutCubic }
                        NumberAnimation { target: screenCol; property: "y"; from: 8; to: 0; duration: 260; easing.type: Easing.OutCubic }
                    }
                    Text {
                        width: parent.width
                        text: screen.label
                        // your words in your DMS colour, Bmo's in his green
                        color: chat.listening ? "#6fc596" : Theme.primary
                        font.family: vt323.name
                        font.pixelSize: 17
                        elide: Text.ElideRight
                    }
                    // the reply, or the phrase to review (editable once you type)
                    // Bmo asks before he runs a command or touches a file: the exact thing, then yes or no
                    Column {
                        width: parent.width
                        visible: !!screen.ask
                        spacing: 12
                        Rectangle {
                            width: parent.width
                            height: Math.min(askText.implicitHeight + 20, 150)
                            radius: 6
                            color: "#172620"
                            clip: true
                            Text {
                                id: askText
                                x: 10
                                y: 10
                                width: parent.width - 20
                                text: screen.ask?.detail ?? ""
                                color: "#e8fff0"
                                font.family: "monospace"
                                font.pixelSize: 13
                                wrapMode: Text.WrapAnywhere
                            }
                        }
                        Row {
                            spacing: 8
                            Repeater {
                                model: [{ "yes": false, "label": "Refuser", "key": "Échap" }, { "yes": true, "label": "Autoriser", "key": "Entrée" }]
                                Rectangle {
                                    required property var modelData
                                    width: askBtn.implicitWidth + 28
                                    height: 34
                                    radius: 8
                                    color: modelData.yes ? "#6fc596" : "transparent"
                                    border.width: modelData.yes ? 0 : 1
                                    border.color: Qt.alpha("#6fc596", 0.5)
                                    Text {
                                        id: askBtn
                                        anchors.centerIn: parent
                                        text: modelData.label + "  ·  " + modelData.key
                                        color: modelData.yes ? "#10241a" : "#b9f5cf"
                                        font.pixelSize: 13
                                        font.weight: Font.DemiBold
                                    }
                                    MouseArea {
                                        anchors.fill: parent
                                        cursorShape: Qt.PointingHandCursor
                                        onClicked: chat.answer(modelData.yes)
                                    }
                                }
                            }
                        }
                    }
                    Text {
                        width: parent.width
                        visible: !screen.live && !screen.ask
                        text: (chat.shown ? (chat.shown.reply || "") : "Écris-moi en bas, ou maintiens Espace et parle-moi.") + (chat.busy && chat.selected === chat.exchanges.length - 1 ? " █" : "")
                        color: "#b9f5cf"
                        font.family: vt323.name
                        font.pixelSize: 23
                        wrapMode: Text.Wrap
                        lineHeight: 0.95
                    }
                    Text {
                        visible: chat.listening
                        text: "█"
                        color: "#b9f5cf"
                        font.family: vt323.name
                        font.pixelSize: 23
                        SequentialAnimation on opacity {
                            running: chat.listening
                            loops: Animation.Infinite
                            NumberAnimation { to: 0; duration: 450 }
                            NumberAnimation { to: 1; duration: 450 }
                        }
                    }
                    // what he touched; the live widgets come later
                    Flow {
                        width: parent.width
                        spacing: 6
                        topPadding: 8
                        visible: !screen.live && !screen.ask
                        Repeater {
                            model: chat.shown?.tools ?? []
                            Rectangle {
                                required property string modelData
                                width: chip.implicitWidth + 16
                                height: 24
                                radius: 6
                                color: "#2c5240"
                                Text {
                                    id: chip
                                    anchors.centerIn: parent
                                    text: modelData
                                    color: "#9fe3bb"
                                    font.family: vt323.name
                                    font.pixelSize: 16
                                }
                            }
                        }
                    }
                }
            }
        }

    }

    // the field, edge to edge at the foot of the sheet; while you talk it makes way for the mic pill
    Item {
        id: bottomBar
        x: 22
        width: parent.width - 44
        y: parent.height - 20 - micPanel.height
        height: micPanel.height
        MicPanel {
            id: micPanel
            width: parent.width
            pillShown: chat.listening
            listening: chat.listening
            muted: chat.muted
            levels: chat.levels
            levelCount: chat.levelCount
            warn: chat.warn
            lang: chat.lang
            since: chat.listenStart
            volume: AudioService.sourceVolumePercent
            source: AudioService.displayName(AudioService.source)
            onToggleMute: AudioService.toggleMicMute()
            onNextLang: chat.lang = ({ "fr": "en", "en": "auto", "auto": "fr" })[chat.lang]
        }
        // the field sits over the mic pill and makes way for it while you talk
        Item {
            width: micPanel.width
            height: 56
            opacity: chat.listening ? 0 : 1
            visible: opacity > 0
            Behavior on opacity {
                NumberAnimation {
                    duration: 150
                }
            }
            Rectangle {
                id: sendBtn
                anchors.right: parent.right
                width: parent.height
                height: parent.height
                radius: 10
                readonly property bool ready: socket.connected && input.text.trim().length > 0
                color: ready ? Theme.primary : Theme.surfaceContainer
                Behavior on color {
                    ColorAnimation {
                        duration: 160
                    }
                }
                DIcon {
                    anchors.centerIn: parent
                    name: "send"
                    size: 22
                    filled: sendBtn.ready
                    color: sendBtn.ready ? Theme.onPrimary : Theme.surfaceVariantText
                }
                MouseArea {
                    anchors.fill: parent
                    enabled: sendBtn.ready
                    cursorShape: Qt.PointingHandCursor
                    onClicked: chat.sendField()
                }
            }
            Rectangle {
                id: fieldBox
                anchors.left: parent.left
                anchors.right: sendBtn.left
                anchors.rightMargin: 8
                height: parent.height
                radius: 10
                color: Theme.surfaceContainer
                border.width: 1
                border.color: input.activeFocus ? Qt.alpha(Theme.primary, 0.45) : Qt.alpha(Theme.outline, 0.18)
                Behavior on border.color {
                    ColorAnimation {
                        duration: 160
                    }
                }
                TextInput {
                    id: input
                    anchors.fill: parent
                    anchors.leftMargin: 20
                    anchors.rightMargin: 20
                    verticalAlignment: TextInput.AlignVCenter
                    color: Theme.surfaceText
                    selectionColor: Theme.primary
                    selectedTextColor: Theme.onPrimary
                    font.pixelSize: Theme.fontSizeMedium
                    clip: true
                    focus: true
                    Text {
                        anchors.verticalCenter: parent.verticalCenter
                        visible: !input.text && !input.preeditText
                        text: socket.connected ? "Écrire à Bmo…   ou maintiens Espace pour parler" : "Bmo se réveille…"
                        color: Theme.surfaceVariantText
                        font: input.font
                    }
                    // Space held a moment on an empty field talks; a tap, or Space in text being
                    // written (an input method may still hold it as preedit), is a space
                    Timer {
                        id: hold
                        interval: 250
                        onTriggered: {
                            chat.listenAsked = true;
                            chat.listen(true);
                        }
                    }
                    Keys.priority: Keys.BeforeItem
                    Keys.onPressed: event => {
                        if (event.key === Qt.Key_Space && (chat.listening || chat.listenAsked || hold.running)) {
                            event.accepted = true;
                        } else if (event.key === Qt.Key_Space && input.text === "" && input.preeditText === "") {
                            // the first press can arrive marked as a repeat, so any press counts
                            hold.start();
                            event.accepted = true;
                        } else if ((event.key === Qt.Key_Return || event.key === Qt.Key_Enter) && chat.asks.length && input.text === "") {
                            chat.answer(true);
                            event.accepted = true;
                        } else if (event.key === Qt.Key_Escape && chat.asks.length) {
                            chat.answer(false);
                            event.accepted = true;
                        } else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) {
                            chat.sendField();
                            event.accepted = true;
                        } else if (event.key === Qt.Key_Escape) {
                            if (chat.listening)
                                chat.cancelListen();
                            else if (input.text)
                                input.text = "";
                            else
                                chat.controller?.requestCollapse();
                            event.accepted = true;
                        } else if ((event.key === Qt.Key_Left || event.key === Qt.Key_Right) && input.text === "") {
                            chat.selected = Math.max(0, Math.min(chat.exchanges.length - 1, chat.selected + (event.key === Qt.Key_Left ? -1 : 1)));
                            event.accepted = true;
                        }
                    }
                    Keys.onReleased: event => {
                        if (event.key !== Qt.Key_Space || event.isAutoRepeat)
                            return;
                        if (hold.running) {
                            hold.stop();
                            event.accepted = true;
                        } else if (chat.listening || chat.listenAsked) {
                            chat.listen(false);
                            chat.listenAsked = false;
                            event.accepted = true;
                        }
                    }
                }
            }
        }
        }
}

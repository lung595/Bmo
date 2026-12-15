pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Widgets
import "../common"
import "../chat"
import "../install"
import "../mini"
import "talk.mjs" as Talk

// Talk mode's sheet in the Island (Talk.qml holds the state): BMO's bar face twice as big in his teal front on the
// left, the same in every state, so the Island grows out of the face it already shows; on the right what happens.
// The chrome is yours (the DMS theme's roles: your level, the field, the hints), his screen is his (M3E.bmo, VT323 for
// his words). His face's corner signs say what he does, as in the bar: dots while he works, a bubble for his answer,
// zz while he wakes up.
FocusScope {
    id: sheet

    required property var talk
    // the Island's controller, told the sheet's size
    property var controller: null
    readonly property var client: talk.client
    // "pressed" is drawn only when the sheet already shows (Super+Space held again): as listening
    readonly property string look: talk.mode === "pressed" ? "listening" : talk.mode
    // the sheets taller than his face: his face at their top. Working with no command yet is one short block, centred
    readonly property bool tall: ["review", "reply", "approval", "rich"].includes(look) || (look === "working" && cmds.length > 0)
    readonly property bool problem: ["silence", "waking", "micbusy"].includes(look)
    readonly property var cmds: look === "working" ? client?.exchanges[client.exchanges.length - 1]?.cmds ?? [] : []
    readonly property var ask: client?.asks[0] ?? null
    // the field's or his words' lines (set as they change: the size would loop through the width)
    property int lines: 1
    readonly property var size: Talk.sizeOf(look, lines, cmds.length, !!ask?.rule)
    readonly property int pad: 16
    // the time left to read the answer (ms), paused by the pointer on the sheet or the keyboard on Open chat
    property real total: 1
    property real remain: 1
    readonly property bool paused: hover.hovered || openChat.activeFocus
    // his wave while he speaks: how open his mouth is, newest last
    property var wave: []
    // a clock for the hold's time
    property real now: Date.now()

    // the design's sizes (talk.mjs) times this: the whole sheet 1.5x smaller than drawn
    readonly property real zoom: 2 / 3
    implicitWidth: Math.round(size[0] * zoom)
    implicitHeight: Math.round(size[1] * zoom)
    focus: true
    Accessible.role: Accessible.Pane
    Accessible.name: look === "listening" ? "BMO is listening" : look === "review" ? "What you said" : look === "reply" ? "BMO's answer: " + talk.reply : look === "approval" ? "BMO asks to run: " + (ask?.detail ?? "") : "BMO"

    function countLines() {
        lines = look === "review" ? edit.lineCount : look === "reply" ? words.lineCount : 1;
    }
    // one call for both, so DMS morphs once
    function resize() {
        controller?.setPowerMenuContentWidth(implicitWidth);
        controller?.setDestinationContentHeight("powermenu", implicitHeight);
    }
    onSizeChanged: Qt.callLater(resize)
    onControllerChanged: {
        resize();
        controller?.markVisualsReady("powermenu");
    }
    Component.onCompleted: {
        edit.text = talk.words;
        resize();
        controller?.markVisualsReady("powermenu");
    }
    Component.onDestruction: controller?.setVisualsReady("powermenu", false)
    // the Island calls this once it gave the sheet the keyboard
    function focusFace() {
        if (look === "review")
            edit.forceActiveFocus();
        else
            sheet.forceActiveFocus();
    }

    onLookChanged: {
        Qt.callLater(countLines);
        if (look === "reply" || look === "rich") {
            // from when the Island's morph settles (~0.5 s)
            total = look === "rich" ? Talk.RICH_MS : Talk.readMs(talk.reply);
            remain = total + 500;
            face.play("hop");
        } else if (look === "approval")
            face.play("ring");
        else if (look === "listening" && talk.from === "idle")
            face.play("wake");
        else if (look === "review")
            Qt.callLater(sheet.focusFace);
    }
    onPausedChanged: if (!paused)
        remain = Math.max(remain, 1500)
    Timer {
        interval: 50
        repeat: true
        running: (sheet.look === "reply" || sheet.look === "rich") && !sheet.paused
        onTriggered: {
            sheet.remain -= interval;
            if (sheet.remain <= 0)
                sheet.talk.timedOut();
        }
    }
    Timer {
        interval: 250
        repeat: true
        running: sheet.look === "listening" || sheet.look === "transcribing"
        onTriggered: sheet.now = Date.now()
    }
    Timer {
        interval: 60
        repeat: true
        running: sheet.look === "voice"
        onTriggered: {
            const l = face.lips, w = sheet.wave.length >= 60 ? sheet.wave.slice(1) : sheet.wave.slice();
            w.push(l ? Math.min(1, (l.up + l.dn) / 0.066) : 0);
            sheet.wave = w;
        }
    }
    Connections {
        target: sheet.client
        ignoreUnknownSignals: true
        function onMouth(at, shapes, len, mood) {
            face.speak(at, shapes, len, mood);
        }
        function onSpeakingChanged() {
            if (!sheet.client.speaking)
                face.hush();
        }
    }

    // Esc cancels where the sheet has the keyboard; an approval's Enter and Esc wait a moment, and never take a key
    // already down (the Enter that sent the message)
    Keys.onPressed: event => {
        const enter = event.key === Qt.Key_Return || event.key === Qt.Key_Enter;
        if (look === "approval" && (enter || event.key === Qt.Key_Escape)) {
            event.accepted = true;
            if (Talk.keyArmed(client?.askShownAt ?? 0, Date.now(), event.isAutoRepeat))
                talk.answer(enter, false);
        } else if (event.key === Qt.Key_Escape) {
            event.accepted = true;
            talk.cancel();
        }
    }
    // the pointer on the sheet holds the answer; a click outside a button opens the whole chat
    HoverHandler {
        id: hover
    }
    TapHandler {
        enabled: ["working", "voice", "reply", "rich"].includes(sheet.look)
        onTapped: sheet.talk.openChat()
    }

    // everything drawn, at its designed size, shown 1.5x smaller (the Island is told the smaller size): one scale
    // keeps the design's proportions instead of a hundred smaller numbers
    Item {
        id: frame
        width: sheet.size[0]
        height: sheet.size[1]
        scale: sheet.zoom
        transformOrigin: Item.TopLeft

        // his screen: the bar's face at twice its pixel grid (48 x 40), in his teal front
        Rectangle {
            id: bezel
            x: sheet.pad - 6
            y: sheet.tall ? sheet.pad - 4 : Math.round((sheet.size[1] - height) / 2)
            width: 58
            height: 50
            radius: 11
            color: "#64c4a7"
            border.color: face.outline
            border.width: 1.5
        }
        MiniFace {
            id: face
            objectName: "face"
            x: bezel.x + 5
            y: bezel.y + 5
            width: 48
            height: 40
            face: ({
                    "listening": "idle",
                    "transcribing": "think",
                    "working": "think",
                    "reply": "happy",
                    "approval": "alert",
                    "rich": "joy",
                    "silence": "think",
                    "waking": "sleep",
                    "micbusy": "wow"
                })[sheet.look] ?? "idle"
            sign: ["transcribing", "working"].includes(sheet.look) ? "dots" : ["reply", "rich"].includes(sheet.look) ? "bubble" : sheet.look === "waking" ? "zz" : ""
            lit: sheet.look !== "waking"
            lookY: sheet.look === "listening" ? -0.6 : 0
        }

        Item {
            id: body
            x: bezel.x + bezel.width + 16
            y: sheet.pad
            width: sheet.size[0] - x - sheet.pad
            height: sheet.size[1] - 2 * sheet.pad

            // listening: your level as you speak, the time, how to finish
            Column {
                visible: sheet.look === "listening"
                anchors.verticalCenter: parent.verticalCenter
                width: parent.width
                spacing: 6
                Item {
                    width: parent.width
                    height: 20
                    M3Text {
                        text: "Listening"
                        role: M3E.type.titleSmall
                        emphasized: true
                    }
                    M3Text {
                        readonly property int s: Math.max(0, Math.floor((sheet.now - sheet.talk.pressAt) / 1000))
                        anchors.right: parent.right
                        text: Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0")
                        role: M3E.type.labelLarge
                        // the minute's end is near
                        color: s >= 50 ? M3E.color.error : M3E.color.primary
                        font.features: ({
                                "tnum": 1
                            })
                    }
                }
                LevelBars {
                    width: parent.width
                    maxHeight: 24
                    levels: sheet.client?.levels ?? []
                    count: Math.floor((width + spacing) / (barWidth + spacing))
                    color: M3E.color.primary
                }
                // the keys are held: they cannot reach the Island, so Esc is for after
                Row {
                    spacing: 6
                    Hint {
                        text: "Let go of"
                    }
                    Keycap {
                        label: "Super+Space"
                    }
                    Hint {
                        text: "to finish · Esc then cancels"
                    }
                }
            }

            // transcribing: whisper writes it down
            Column {
                visible: sheet.look === "transcribing"
                anchors.verticalCenter: parent.verticalCenter
                width: parent.width
                spacing: 10
                M3Text {
                    text: "Writing it down…"
                    role: M3E.type.titleSmall
                    emphasized: true
                }
                Wavy {
                    width: parent.width
                    // only after 300 ms: no flash on a quick one
                    opacity: sheet.now - sheet.talk.releaseAt > 300 ? 1 : 0
                    color: M3E.color.primary
                    track: M3E.color.secondaryContainer
                }
                M3Text {
                    text: Math.max(1, Math.round((sheet.talk.releaseAt - sheet.talk.pressAt) / 1000)) + " s heard · Esc to cancel"
                    role: M3E.type.labelSmall
                    color: M3E.color.onSurfaceVariant
                }
            }

            // review: your words, to fix with the keyboard, then Enter
            Column {
                visible: sheet.look === "review"
                width: parent.width
                spacing: 8
                Rectangle {
                    id: field
                    width: parent.width
                    height: sheet.size[1] - 2 * sheet.pad - keys.height - 8
                    // the chat composer's card: a filled container, no outline (the caret says it has the keys); one line
                    // reads as a pill, taller text keeps the large corners
                    radius: edit.lineCount > 1 ? M3E.shape.extraLarge : M3E.full(height)
                    color: M3E.color.surfaceContainerHigh
                    Flickable {
                        id: flick
                        x: 20
                        // one line sits in the middle, beside the button; more start at the top
                        y: Math.max(12, (parent.height - edit.contentHeight) / 2)
                        width: parent.width - 20 - send.width - 16
                        height: parent.height - 24
                        contentHeight: edit.contentHeight
                        clip: true
                        boundsBehavior: Flickable.StopAtBounds
                        TextEdit {
                            id: edit
                            objectName: "field"
                            // the keys only in review (an approval's Enter must not send the field)
                            enabled: sheet.look === "review"
                            focus: sheet.look === "review"
                            onLineCountChanged: Qt.callLater(sheet.countLines)
                            width: flick.width
                            wrapMode: TextEdit.Wrap
                            color: M3E.color.onSurface
                            selectionColor: M3E.color.primaryContainer
                            selectedTextColor: M3E.color.onPrimaryContainer
                            font.family: M3E.font
                            font.pixelSize: M3E.type.bodyLarge.size
                            selectByMouse: true
                            Accessible.role: Accessible.EditableText
                            Accessible.name: "What you said"
                            // the caret stays in sight as the field scrolls
                            onCursorRectangleChanged: flick.contentY = Math.max(0, Math.min(cursorRectangle.y, contentHeight - flick.height))
                            onTextChanged: sheet.talk.words = text
                            Keys.onPressed: event => {
                                const enter = event.key === Qt.Key_Return || event.key === Qt.Key_Enter;
                                if (enter && !(event.modifiers & Qt.ShiftModifier)) {
                                    event.accepted = true;
                                    sheet.talk.send(edit.text);
                                } else if (enter) {
                                    event.accepted = true;
                                    edit.insert(edit.cursorPosition, "\n");
                                } else if (event.key === Qt.Key_Escape) {
                                    event.accepted = true;
                                    sheet.talk.cancel();
                                }
                            }
                        }
                    }
                    M3Button {
                        id: send
                        anchors.right: parent.right
                        anchors.rightMargin: 8
                        anchors.bottom: parent.bottom
                        // centred on a one-line field, at the last line's height when it grows
                        anchors.bottomMargin: (Math.min(parent.height, 72) - height) / 2
                        variant: "filled"
                        icon: "arrow_upward"
                        enabled: edit.text.trim() !== ""
                        Accessible.name: "Send"
                        onClicked: sheet.talk.send(edit.text)
                    }
                }
                Row {
                    id: keys
                    spacing: 6
                    Keycap {
                        label: "Enter"
                    }
                    Hint {
                        text: "send"
                    }
                    Gap {}
                    Keycap {
                        label: "Shift+Enter"
                    }
                    Hint {
                        text: "new line"
                    }
                    Gap {}
                    Keycap {
                        label: "Esc"
                    }
                    Hint {
                        text: "cancel"
                    }
                    Gap {}
                    Keycap {
                        label: "Super+Space"
                    }
                    Hint {
                        text: "say more"
                    }
                }
            }

            // working: what you asked, what he runs (the chat's own command rows, on his screen)
            Column {
                visible: sheet.look === "working"
                anchors.verticalCenter: parent.verticalCenter
                width: parent.width
                spacing: sheet.cmds.length ? 8 : 10
                Said {
                    width: parent.width
                    text: "« " + sheet.talk.said + " »"
                }
                // no command yet: the wave alone, on the Island's surface, under your words
                Wavy {
                    visible: !sheet.cmds.length
                    width: parent.width
                    color: M3E.color.primary
                    track: M3E.color.secondaryContainer
                }
                Panel {
                    visible: sheet.cmds.length > 0
                    width: parent.width
                    height: body.height - 28
                    // newest last; then they scroll
                    ListView {
                        id: rows
                        x: 12
                        y: 4
                        width: parent.width - 24
                        height: parent.height - 8
                        clip: true
                        model: sheet.cmds
                        onCountChanged: positionViewAtEnd()
                        delegate: CommandRow {
                            required property int index
                            // without its why: the sheet keeps the command and its progress
                            modelData: Object.assign({}, sheet.cmds[index], {
                                "why": ""
                            })
                            width: rows.width
                            open: false
                            onStopRequested: id => sheet.client?.stopCmd(id)
                        }
                    }
                }
            }

            // voice: he says it; his face speaks, a quiet wave beside it, Stop
            Item {
                visible: sheet.look === "voice"
                anchors.fill: parent
                LevelBars {
                    anchors.verticalCenter: parent.verticalCenter
                    width: parent.width - stop.width - 8
                    levels: sheet.wave
                    count: Math.floor((width + spacing) / (barWidth + spacing))
                    maxHeight: 22
                    color: M3E.bmo.primary
                }
                M3Button {
                    id: stop
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    variant: "standard"
                    icon: "stop_circle"
                    Accessible.name: "Stop talking"
                    onClicked: sheet.client?.hush()
                }
            }

            // reply, muted: his words on his screen, how long they stay, done
            Column {
                visible: sheet.look === "reply"
                width: parent.width
                spacing: 10
                Panel {
                    width: parent.width
                    height: words.height + 20
                    Text {
                        id: words
                        x: 14
                        y: 10
                        width: parent.width - 28
                        text: sheet.talk.reply
                        textFormat: Text.PlainText
                        color: M3E.bmo.onSurface
                        font.family: vt323.name
                        font.pixelSize: 21
                        lineHeight: 0.92
                        wrapMode: Text.Wrap
                        maximumLineCount: 4
                        elide: Text.ElideRight
                        onLineCountChanged: Qt.callLater(sheet.countLines)
                    }
                }
                Item {
                    width: parent.width
                    height: 32
                    Row {
                        id: done
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 6
                        DIcon {
                            anchors.verticalCenter: parent.verticalCenter
                            name: "check_circle"
                            filled: true
                            size: 18
                            color: M3E.bmo.primary
                        }
                        M3Text {
                            anchors.verticalCenter: parent.verticalCenter
                            text: "Done"
                            role: M3E.type.labelLarge
                        }
                    }
                    // the time left to read, draining; the pointer holds it
                    Rectangle {
                        anchors.verticalCenter: parent.verticalCenter
                        x: done.width + 16
                        width: parent.width - x - openChat.width - 16
                        height: 4
                        radius: 2
                        color: M3E.bmo.secondaryContainer
                        Rectangle {
                            width: parent.width * Math.max(0, Math.min(1, sheet.remain / sheet.total))
                            height: parent.height
                            radius: 2
                            color: sheet.paused ? M3E.color.onSurfaceVariant : M3E.bmo.primary
                        }
                    }
                    M3Button {
                        id: openChat
                        anchors.right: parent.right
                        anchors.verticalCenter: parent.verticalCenter
                        variant: "text"
                        size: "xs"
                        icon: "open_in_full"
                        label: "Open chat"
                        onClicked: sheet.talk.openChat()
                    }
                }
            }

            // approval: the chat's card, short; Allow and Deny answer here, See shows it in the chat
            Column {
                visible: sheet.look === "approval"
                width: parent.width
                spacing: 8
                Said {
                    width: parent.width
                    text: "« " + sheet.talk.said + " »"
                }
                Panel {
                    width: parent.width
                    height: card.height + 24
                    AskCard {
                        id: card
                        x: 14
                        y: 12
                        width: parent.width - 28
                        compact: true
                        ask: sheet.ask
                        onAnswered: (yes, always) => sheet.talk.answer(yes, always)
                        onSeeRequested: sheet.talk.openChat()
                    }
                }
            }

            // rich: what does not fit (a table, a picture, a long list, code): what it is, then Open
            Column {
                visible: sheet.look === "rich"
                width: parent.width
                spacing: 8
                Said {
                    width: parent.width
                    text: "« " + sheet.talk.said + " »"
                }
                Panel {
                    width: parent.width
                    height: 76
                    Row {
                        x: 14
                        anchors.verticalCenter: parent.verticalCenter
                        width: parent.width - 28 - open.width - 12
                        spacing: 12
                        Rectangle {
                            width: 44
                            height: 44
                            radius: M3E.shape.medium
                            color: M3E.bmo.secondaryContainer
                            DIcon {
                                anchors.centerIn: parent
                                name: sheet.talk.kind?.icon ?? "article"
                                size: 24
                                color: M3E.bmo.onSecondaryContainer
                            }
                        }
                        Column {
                            anchors.verticalCenter: parent.verticalCenter
                            width: parent.width - 56
                            Text {
                                width: parent.width
                                text: sheet.talk.kind?.title ?? ""
                                color: M3E.bmo.onSurface
                                font.family: vt323.name
                                font.pixelSize: 22
                                elide: Text.ElideRight
                            }
                            M3Text {
                                width: parent.width
                                text: sheet.talk.kind?.gist ?? ""
                                role: M3E.type.bodySmall
                                color: M3E.bmo.secondary
                                elide: Text.ElideRight
                                maximumLineCount: 1
                            }
                        }
                    }
                    M3Button {
                        id: open
                        anchors.right: parent.right
                        anchors.rightMargin: 14
                        anchors.verticalCenter: parent.verticalCenter
                        variant: "tonal"
                        icon: "open_in_full"
                        label: "Open"
                        roles: M3E.bmo
                        onClicked: sheet.talk.openChat()
                    }
                }
            }

            // what went wrong, said plainly, with the one way out
            Item {
                visible: sheet.problem
                anchors.fill: parent
                Column {
                    anchors.verticalCenter: parent.verticalCenter
                    width: parent.width - (type.visible ? type.width + 12 : 0)
                    spacing: 4
                    Row {
                        spacing: 6
                        DIcon {
                            anchors.verticalCenter: parent.verticalCenter
                            name: sheet.look === "silence" ? "hearing_disabled" : sheet.look === "waking" ? "bedtime" : "mic_off"
                            size: 18
                            // the error's colour only when the mic is the problem
                            color: sheet.look === "micbusy" ? M3E.color.error : M3E.color.onSurfaceVariant
                        }
                        M3Text {
                            anchors.verticalCenter: parent.verticalCenter
                            text: sheet.look === "silence" ? "I didn't hear anything" : sheet.look === "waking" ? "BMO is waking up…" : "The mic didn't start"
                            role: M3E.type.titleSmall
                            emphasized: true
                        }
                    }
                    Wavy {
                        visible: sheet.look === "waking"
                        width: parent.width
                        color: M3E.color.primary
                        track: M3E.color.secondaryContainer
                    }
                    M3Text {
                        width: parent.width
                        text: sheet.look === "silence" ? "Hold Super+Space while you speak" : sheet.look === "waking" ? "Keep holding: he listens as soon as he's up" : sheet.talk.problem
                        role: M3E.type.bodySmall
                        color: M3E.color.onSurfaceVariant
                        elide: Text.ElideRight
                        maximumLineCount: 1
                    }
                }
                M3Button {
                    id: type
                    visible: sheet.look === "micbusy"
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    variant: "tonal"
                    icon: "keyboard"
                    label: "Type"
                    onClicked: sheet.talk.typeInstead()
                }
            }
        }
    }

    // the words in the field follow talk mode's (Super+Space held again adds to them), the caret at their end
    Connections {
        target: sheet.talk
        function onWordsChanged() {
            if (edit.text !== sheet.talk.words) {
                edit.text = sheet.talk.words;
                edit.cursorPosition = edit.text.length;
            }
        }
    }
    FontLoader {
        id: vt323
        source: "../../assets/fonts/VT323-Regular.ttf"
    }

    // a key: a quiet tonal chip, no outline, so the hints read as one line under the field and not as buttons
    component Keycap: Rectangle {
        property string label
        anchors.verticalCenter: parent?.verticalCenter
        width: capText.implicitWidth + 10
        height: 18
        radius: M3E.shape.extraSmall
        color: M3E.color.surfaceContainerHighest
        M3Text {
            id: capText
            anchors.centerIn: parent
            text: parent.label
            role: M3E.type.labelSmall
            color: M3E.color.onSurfaceVariant
        }
    }
    component Hint: M3Text {
        anchors.verticalCenter: parent?.verticalCenter
        role: M3E.type.labelSmall
        color: M3E.color.onSurfaceVariant
    }
    component Gap: Item {
        width: 10
        height: 1
    }
    // what you said, one line, quoted
    component Said: M3Text {
        role: M3E.type.labelLarge
        color: M3E.color.onSurfaceVariant
        elide: Text.ElideRight
        maximumLineCount: 1
    }
    // his screen: BMO's green surface, where his words and his work show
    component Panel: Rectangle {
        radius: M3E.shape.large
        color: M3E.bmo.surfaceContainer
    }
}

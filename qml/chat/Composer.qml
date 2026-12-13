pragma ComponentBehavior: Bound

import QtQuick
import Quickshell.Io
import qs.Common
import qs.DCommon.Widgets
import "exchanges.mjs" as Exchanges
import "../common"

// The composer, at the foot of the sheet, in two parts: an opaque card where you write (it grows with the text),
// with its tools under the text, and the see-through strip under it. While you talk, the level replaces the text.
// Hold Space on the empty field to talk: on release what he understood lands in the field to read; Enter sends it.
Column {
    id: composer

    required property Client client
    property bool windowed: false
    property var controller: null
    property bool muted: false
    // a menu is open over the chat: Escape closes it first
    property bool menuOpen: false
    property bool micMenuOpen: false
    // pictures for the next message: only image files, each once
    property var images: []
    // ↑ history: how far back (-1: not walking), and the field as it was before
    property int recall: -1
    property string recallDraft: ""
    // the field holds what the mic heard (Voice › Dictation says the reply); an emptied field forgets it
    property bool dictated: false
    // what the mic put in the field, sent with it: the dictionary compares it with what you send to learn your fixes
    property string heard: ""
    // the widget card clicked last: a tap on Space opens or closes it (a hold talks); typing forgets it
    property var spaceTap: null
    // the command menu "/" opens: while it shows, Up, Down, Enter, Tab and Esc are its own
    property SlashMenu slash: null
    readonly property alias card: card
    readonly property alias text: input.text
    signal modelMenuToggled
    signal micMenuToggled
    signal closeMenus
    signal langRequested(string lang)
    signal voiceToggled

    function focusInput() {
        input.forceActiveFocus();
    }
    // a command completed or run: the field's new text, the cursor at its end
    function setText(text) {
        input.text = text;
        input.cursorPosition = text.length;
        input.forceActiveFocus();
    }
    function attach(paths) {
        const ok = paths.filter(p => /\.(png|jpe?g|gif|webp)$/i.test(p) && !images.includes(p));
        if (ok.length)
            images = images.concat(ok);
        return ok.length > 0;
    }
    function sendField() {
        if (client.send(input.text, images, dictated, heard)) {
            input.text = "";
            images = [];
            recall = -1;
            dictated = false;
            heard = "";
        }
    }
    function listen(on) {
        if (on && muted)
            return;
        client.listen(on);
    }
    // what whisper understood goes in the field, to read before Enter
    function addHeard(text) {
        if (text) {
            input.text = (input.text ? input.text + " " : "") + text;
            dictated = true;
            heard = (heard ? heard + " " : "") + text;
        }
        input.cursorPosition = input.text.length;
        input.forceActiveFocus();
    }

    // the strip tucks under the card
    spacing: -14

    Rectangle {
        id: card
        z: 1
        width: parent.width
        height: cardCol.implicitHeight + 20
        radius: 14
        color: Theme.surfaceContainer
        border.width: 1
        border.color: input.activeFocus ? Qt.alpha(Theme.primary, 0.35) : Qt.alpha(Theme.outline, 0.18)
        Behavior on border.color {
            ColorAnimation {
                duration: 160
            }
        }
        // a picture dropped anywhere on the composer joins the message
        DropArea {
            anchors.fill: parent
            onDropped: drop => composer.attach(drop.urls.map(u => decodeURIComponent(u.toString().replace(/^file:\/\//, ""))))
        }
        Column {
            id: cardCol
            x: 16
            y: 10
            width: parent.width - 32
            spacing: 6

            // the pictures that go with the message; × takes one away
            Flow {
                width: parent.width
                spacing: 8
                visible: composer.images.length > 0
                topPadding: 4
                Repeater {
                    model: composer.images
                    Item {
                        id: thumb
                        required property string modelData
                        required property int index
                        width: 64
                        height: 48
                        Image {
                            anchors.fill: parent
                            source: "file://" + thumb.modelData
                            fillMode: Image.PreserveAspectCrop
                            sourceSize.width: 128
                            asynchronous: true
                            layer.enabled: true
                        }
                        Rectangle {
                            anchors.fill: parent
                            color: "transparent"
                            radius: 8
                            border.width: 1
                            border.color: Qt.alpha(Theme.outline, 0.4)
                        }
                        Rectangle {
                            x: parent.width - 12
                            y: -6
                            width: 18
                            height: 18
                            radius: 9
                            color: Theme.surfaceContainerHighest
                            DIcon {
                                anchors.centerIn: parent
                                name: "close"
                                size: 12
                                color: Theme.surfaceText
                            }
                            MouseArea {
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: composer.images = composer.images.filter((_, i) => i !== thumb.index)
                            }
                        }
                    }
                }
            }

            // the text (or the level while you talk), the mic on its right
            Item {
                width: parent.width
                height: Math.max(36, Math.min(input.contentHeight, 120))
                Flickable {
                    id: inputView
                    anchors.left: parent.left
                    anchors.right: micBtn.left
                    anchors.rightMargin: 8
                    height: parent.height
                    contentHeight: input.contentHeight
                    clip: true
                    boundsBehavior: Flickable.StopAtBounds
                    visible: !composer.client.listening
                    TextEdit {
                        id: input
                        width: inputView.width
                        height: Math.max(36, contentHeight)
                        verticalAlignment: TextEdit.AlignVCenter
                        wrapMode: TextEdit.Wrap
                        color: Theme.surfaceText
                        selectionColor: Theme.primary
                        selectedTextColor: Theme.onPrimary
                        font.family: M3E.font
                        font.pixelSize: M3E.type.bodyLarge.size
                        font.letterSpacing: M3E.type.bodyLarge.tracking
                        focus: true
                        // typing silences him; an emptied field is no longer dictated
                        onTextChanged: {
                            if (!text) {
                                composer.dictated = false;
                                composer.heard = "";
                            } else {
                                composer.client.hush();
                                composer.spaceTap = null;
                            }
                        }
                        onCursorRectangleChanged: {
                            if (cursorRectangle.y < inputView.contentY)
                                inputView.contentY = cursorRectangle.y;
                            else if (cursorRectangle.y + cursorRectangle.height > inputView.contentY + inputView.height)
                                inputView.contentY = cursorRectangle.y + cursorRectangle.height - inputView.height;
                        }
                        Text {
                            anchors.verticalCenter: parent.verticalCenter
                            visible: !input.text && !input.preeditText
                            text: !composer.client.connected ? "BMO is waking up…" : composer.client.asks.length ? "Enter to allow, Esc to deny" : composer.client.newAsked ? "A new conversation: write to BMO…" : "Write to BMO…"
                            color: Theme.surfaceVariantText
                            font: input.font
                        }
                        // Space held a moment on an empty field talks; a tap, or Space in text being
                        // written (an input method may still hold it as preedit), is a space
                        Timer {
                            id: hold
                            interval: 250
                            onTriggered: {
                                composer.client.listenAsked = true;
                                composer.listen(true);
                            }
                        }
                        Keys.priority: Keys.BeforeItem
                        Keys.onPressed: event => {
                            const client = composer.client;
                            if (event.key === Qt.Key_Space && (client.listening || client.listenAsked || hold.running)) {
                                event.accepted = true;
                            } else if (event.key === Qt.Key_Space && input.text === "" && input.preeditText === "") {
                                // the first press can arrive marked as a repeat, so any press counts
                                hold.start();
                                event.accepted = true;
                            } else if (event.key === Qt.Key_V && (event.modifiers & Qt.ControlModifier)) {
                                // a copied picture (or picture files) joins the message; text pastes as usual
                                paste.running = true;
                                event.accepted = true;
                            } else if (composer.slash?.open && (event.key === Qt.Key_Up || event.key === Qt.Key_Down)) {
                                composer.slash.move(event.key === Qt.Key_Up ? -1 : 1);
                                event.accepted = true;
                            } else if (composer.slash?.open && (event.key === Qt.Key_Tab || ((event.key === Qt.Key_Return || event.key === Qt.Key_Enter) && !(event.modifiers & Qt.ShiftModifier)))) {
                                composer.slash.choose(event.key === Qt.Key_Tab);
                                event.accepted = true;
                            } else if (composer.slash?.open && event.key === Qt.Key_Escape) {
                                // the menu closes, the text stays (Enter then sends it as it is)
                                composer.slash.dismissed = true;
                                event.accepted = true;
                            } else if ((event.key === Qt.Key_Return || event.key === Qt.Key_Enter) && (event.modifiers & Qt.ShiftModifier)) {
                                input.insert(input.cursorPosition, "\n");
                                event.accepted = true;
                            } else if ((event.key === Qt.Key_Return || event.key === Qt.Key_Enter) && client.asks.length && input.text === "") {
                                client.answer(true);
                                event.accepted = true;
                            } else if (event.key === Qt.Key_Escape && client.asks.length) {
                                client.answer(false);
                                event.accepted = true;
                            } else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) {
                                composer.sendField();
                                event.accepted = true;
                            } else if (event.key === Qt.Key_Escape) {
                                if (client.listening)
                                    client.cancelListen();
                                else if (composer.menuOpen)
                                    composer.closeMenus();
                                else if (input.text || composer.images.length) {
                                    input.text = "";
                                    composer.images = [];
                                } else if (!composer.windowed)
                                    composer.controller?.requestCollapse();
                                event.accepted = true;
                            } else if ((event.key === Qt.Key_Up && input.cursorRectangle.y < input.cursorRectangle.height) || (event.key === Qt.Key_Down && composer.recall >= 0 && input.cursorRectangle.y + input.cursorRectangle.height >= input.contentHeight - 1)) {
                                // ↑ / ↓ walk back through what you asked, like a shell; past the newest, the field is as you left it
                                const asks = Exchanges.asked(client.exchanges);
                                if (composer.recall < 0 && (event.key === Qt.Key_Down || !asks.length || (input.text && input.text.indexOf("\n") >= 0)))
                                    return;
                                if (composer.recall < 0)
                                    composer.recallDraft = input.text;
                                const n = Math.max(-1, Math.min(asks.length - 1, composer.recall + (event.key === Qt.Key_Up ? 1 : -1)));
                                composer.recall = n;
                                input.text = n < 0 ? composer.recallDraft : asks[asks.length - 1 - n];
                                input.cursorPosition = input.text.length;
                                event.accepted = true;
                            } else if ((event.key === Qt.Key_Left || event.key === Qt.Key_Right) && input.text === "") {
                                client.select(client.selected + (event.key === Qt.Key_Left ? -1 : 1));
                                event.accepted = true;
                            }
                        }
                        Keys.onReleased: event => {
                            if (event.key !== Qt.Key_Space || event.isAutoRepeat)
                                return;
                            if (hold.running) {
                                hold.stop();
                                if (composer.spaceTap && input.text === "")
                                    composer.spaceTap.toggle();
                                event.accepted = true;
                            } else if (composer.client.listening || composer.client.listenAsked) {
                                composer.listen(false);
                                composer.client.listenAsked = false;
                                event.accepted = true;
                            }
                        }
                    }
                }
                // while you talk: your level and the time
                Row {
                    anchors.left: parent.left
                    anchors.right: micBtn.left
                    anchors.rightMargin: 14
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 12
                    visible: composer.client.listening
                    LevelBars {
                        anchors.verticalCenter: parent.verticalCenter
                        width: parent.width - clock.width - 10
                        height: 28
                        levels: composer.client.levels
                        // as many bars as the width holds
                        count: Math.max(8, Math.floor((width + spacing) / (barWidth + spacing)))
                        color: Theme.primary
                    }
                    M3Text {
                        id: clock
                        role: M3E.type.labelLarge
                        anchors.verticalCenter: parent.verticalCenter
                        property real now: Date.now()
                        Timer {
                            running: composer.client.listening
                            interval: 250
                            repeat: true
                            onTriggered: clock.now = Date.now()
                        }
                        text: {
                            const s = Math.max(0, Math.floor((clock.now - composer.client.listenStart) / 1000));
                            return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
                        }
                        color: Theme.primary
                    }
                }
                Rectangle {
                    id: micBtn
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    width: 34
                    height: 34
                    radius: 8
                    color: composer.client.listening ? Theme.primary : micMouse.containsMouse ? Theme.surfaceContainerHigh : "transparent"
                    DIcon {
                        anchors.centerIn: parent
                        name: composer.muted ? "mic_off" : "mic"
                        size: 19
                        color: composer.client.listening ? Theme.onPrimary : composer.muted ? Theme.error : Theme.surfaceVariantText
                    }
                    // a click talks until the next click
                    MouseArea {
                        id: micMouse
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: composer.listen(!composer.client.listening)
                    }
                }
            }

            // the tools: attach, then the speed, the model and send
            Row {
                id: tools
                width: parent.width
                height: 34
                spacing: 4
                ComposerTool {
                    id: attachTool
                    anchors.verticalCenter: parent.verticalCenter
                    icon: "attach_file"
                    onClicked: pick.running = true
                }
                Item {
                    width: parent.width - attachTool.width - fastTool.width - modelTool.width - sendTool.width - 4 * parent.spacing
                    height: 1
                }
                ComposerTool {
                    id: fastTool
                    anchors.verticalCenter: parent.verticalCenter
                    icon: "bolt"
                    label: "Fast"
                    on: composer.client.fast
                    onClicked: composer.client.setConfig({
                        "fast": !composer.client.fast
                    })
                }
                ComposerTool {
                    id: modelTool
                    anchors.verticalCenter: parent.verticalCenter
                    label: (composer.client.current?.name ?? composer.client.model) + "  ▾"
                    framed: true
                    onClicked: composer.modelMenuToggled()
                }
                // send, or Stop while BMO answers and the field is empty
                Rectangle {
                    id: sendTool
                    anchors.verticalCenter: parent.verticalCenter
                    readonly property bool ready: composer.client.connected && (input.text.trim().length > 0 || composer.images.length > 0)
                    readonly property bool stops: composer.client.busy && !ready
                    width: 36
                    height: 32
                    radius: 8
                    color: ready ? Theme.primary : stops ? Theme.surfaceContainerHighest : "transparent"
                    Behavior on color {
                        ColorAnimation {
                            duration: 160
                        }
                    }
                    DIcon {
                        anchors.centerIn: parent
                        name: sendTool.stops ? "stop" : "send"
                        size: 18
                        filled: sendTool.ready || sendTool.stops
                        color: sendTool.ready ? Theme.onPrimary : sendTool.stops ? Theme.surfaceText : Theme.surfaceVariantText
                    }
                    MouseArea {
                        anchors.fill: parent
                        enabled: sendTool.ready || sendTool.stops
                        cursorShape: Qt.PointingHandCursor
                        onClicked: sendTool.stops ? composer.client.abort() : composer.sendField()
                    }
                }
            }
        }
    }

    InfoStrip {
        width: parent.width
        client: composer.client
        muted: composer.muted
        micMenuOpen: composer.micMenuOpen
        onMicMenuToggled: composer.micMenuToggled()
        onLangRequested: lang => composer.langRequested(lang)
        onVoiceToggled: composer.voiceToggled()
    }

    // Ctrl+V: a copied picture is saved and attached, copied picture files are attached, else the text pastes
    Process {
        id: paste
        command: ["sh", "-c", "t=$(wl-paste -l 2>/dev/null); if printf '%s\\n' \"$t\" | grep -q '^image/png'; then f=\"$XDG_RUNTIME_DIR/heybmo-paste-$(date +%s%N).png\"; wl-paste -t image/png > \"$f\" && echo \"$f\"; elif printf '%s\\n' \"$t\" | grep -q '^text/uri-list'; then wl-paste -t text/uri-list | tr -d '\\r' | sed -n 's#^file://##p'; fi"]
        stdout: StdioCollector {
            onStreamFinished: {
                const files = text.split("\n").map(s => decodeURIComponent(s.trim())).filter(s => s);
                if (!composer.attach(files))
                    input.paste();
            }
        }
    }
    // the paper clip: pick pictures
    Process {
        id: pick
        command: ["zenity", "--file-selection", "--multiple", "--separator=\n", "--title=Pictures for BMO", "--file-filter=Images | *.png *.jpg *.jpeg *.gif *.webp"]
        stdout: StdioCollector {
            onStreamFinished: composer.attach(text.split("\n").filter(s => s))
        }
    }
}

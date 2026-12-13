pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Widgets
import "../common"
import "install.mjs" as Install

// BMO's first run, in the chat (layout A: he guides, one question at a time): hello and what he found on this PC,
// then his voice, his ears, his brain, the local AI when the PC has a graphics card, and his list. An answer that
// needs no password starts at once (the voice, the hearing model, the engine), so the time spent answering already
// downloads; what needs root waits for the list, which shows the command and asks the password once. Skip setup
// leaves the Finish setup chip in the chat. The answers live in the daemon (install.json), so it goes on where it
// stopped. preview (dms ipc call heybmo setup): a dry run that sends nothing.
Item {
    id: guide

    required property InstallLink link
    property bool preview: false
    property var draft: ({})
    readonly property var st: link.install
    readonly property var setup: Object.assign({}, st?.setup ?? {}, preview ? draft : {})
    readonly property var view: st ? Object.assign({}, st, {
        "setup": setup
    }) : null
    property bool finished: false
    readonly property bool shows: !!st && (preview || finished || setup.state === "new" || setup.state === "on")
    readonly property string step: finished ? "done" : setup.state === "new" ? "hello" : setup.step || "hello"
    readonly property var order: st ? Install.steps(st) : []
    readonly property int at: order.indexOf(step)
    readonly property var lines: step === "done" && link.running ? Install.LINES.working : Install.LINES[step] ?? Install.LINES.hello
    readonly property string font: vt323.name
    // Settings › Brain (an API key goes there)
    signal settingsAsked
    signal closed

    property string voicePick: "light"
    property string brainPick: ""
    // the brain picked, Claude by default when its command is here
    readonly property string brain: brainPick || setup.brain || (row("claude")?.status === "ok" ? "claude" : "")
    readonly property var row: id => (st?.rows ?? []).find(r => r.id === id) ?? null
    // what dictation still needs: whisper.cpp and its model, the build tools only while whisper.cpp is not built
    readonly property var dictRows: ["whisper", "wmodel"].map(id => row(id)).filter(r => r && Install.wants(r)).concat(row("whisper") && Install.wants(row("whisper")) && row("build") && Install.wants(row("build")) ? [row("build")] : [])
    readonly property bool expressiveHere: !!row("expressive") && row("expressive").status !== "na"

    function answer(o) {
        if (preview)
            draft = Object.assign({}, draft, o);
        else
            link.setup(o);
    }
    function startNow(kind) {
        if (preview)
            return;
        const ids = Install.startsNow(kind, st);
        if (ids.length)
            link.start(ids);
    }
    function go(name, o) {
        answer(Object.assign({
            "state": "on",
            "step": name
        }, o ?? {}));
    }
    function next(o) {
        go(order[at + 1] ?? "list", o);
    }
    function back() {
        go(at > 0 ? order[at - 1] : "hello");
    }
    function skip() {
        if (preview) {
            closed();
            return;
        }
        answer({
            "state": "skipped"
        });
    }
    function finish(install) {
        const ids = install ? Install.finishIds(view) : [];
        if (ids.length && !preview)
            link.start(ids);
        answer({
            "state": "done",
            "step": "done"
        });
        finished = true;
    }
    function close() {
        finished = false;
        if (preview) {
            draft = {};
            closed();
        }
    }
    // the list's plan: what Finish will run, asked again when the list shows or the tools change
    function askList() {
        const ids = Install.finishIds(view);
        if (ids.length)
            link.askPlan(ids, true);
    }
    onStepChanged: if (step === "list")
        askList()
    readonly property bool listTools: setup.tools !== false
    onListToolsChanged: if (step === "list")
        askList()

    FontLoader {
        id: vt323
        source: "../../assets/fonts/VT323-Regular.ttf"
    }

    // the steps, and Skip setup
    Item {
        id: topBar
        width: parent.width
        height: 28
        Row {
            visible: guide.at >= 0 || guide.step === "done"
            anchors.verticalCenter: parent.verticalCenter
            spacing: 4
            Repeater {
                model: guide.order
                Rectangle {
                    required property int index
                    width: Math.max(20, (topBar.width - 220) / Math.max(1, guide.order.length) - 4)
                    height: 6
                    radius: 3
                    color: guide.step === "done" || index < guide.at ? M3E.color.tertiary : index === guide.at ? M3E.color.primary : M3E.color.surfaceContainerHighest
                }
            }
            M3Text {
                leftPadding: 6
                anchors.verticalCenter: parent.verticalCenter
                text: guide.step === "done" ? "Done" : guide.step === "list" ? guide.order.length + " of " + guide.order.length + " · Ready" : guide.at + 1 + " of " + guide.order.length + " · " + guide.step.charAt(0).toUpperCase() + guide.step.slice(1)
                role: M3E.type.labelMedium
                color: M3E.color.onSurfaceVariant
            }
        }
        M3Text {
            visible: guide.step === "hello"
            anchors.verticalCenter: parent.verticalCenter
            text: "Setup · about 2 minutes of your time"
            role: M3E.type.labelMedium
            color: M3E.color.onSurfaceVariant
        }
        M3Button {
            visible: guide.step !== "done"
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            variant: "text"
            size: "xs"
            label: "Skip setup"
            onClicked: guide.skip()
        }
    }

    // the question, under what BMO says: his green screen is the card's top, so the question has the room
    Rectangle {
        id: card
        y: topBar.height + 8
        width: parent.width
        height: parent.height - y
        radius: M3E.shape.extraLarge
        color: M3E.color.surfaceContainer

        // what BMO says, on his screen
        Rectangle {
            id: screen
            width: parent.width
            height: said.implicitHeight + 24
            radius: card.radius
            color: M3E.bmo.surfaceContainer
            // its bottom corners square, against the question
            Rectangle {
                y: parent.height - card.radius
                width: parent.width
                height: card.radius
                color: parent.color
            }
            Column {
                id: said
                x: 20
                y: 12
                width: parent.width - 40
                Repeater {
                    model: guide.lines
                    Text {
                        required property string modelData
                        width: said.width
                        text: (modelData === guide.lines[0] ? "❯ " : "  ") + modelData
                        font.family: guide.font
                        font.pixelSize: 21
                        color: M3E.bmo.onSurface
                        wrapMode: Text.Wrap
                    }
                }
            }
        }

        Flickable {
            id: scroller
            x: 16
            y: screen.height + 14
            width: parent.width - 32
            height: buttons.y - y - 8
            contentHeight: body.implicitHeight
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            Column {
                id: body
                width: parent.width
                spacing: 8

                M3Text {
                    text: ({
                            "hello": "Set BMO up",
                            "voice": "His voice",
                            "dictation": "Dictation",
                            "brain": "His brain",
                            "local": "Local AI",
                            "list": "BMO's list",
                            "done": guide.link.running ? "Getting ready" : "All set!"
                        })[guide.step] ?? ""
                    role: M3E.type.titleMedium
                }

                // hello: what he found
                M3Text {
                    visible: guide.step === "hello"
                    width: parent.width
                    text: "Nothing installs until you say so. The chat below works already."
                    color: M3E.color.onSurfaceVariant
                    wrapMode: Text.Wrap
                }
                Flow {
                    visible: guide.step === "hello"
                    width: parent.width
                    spacing: 6
                    Chip {
                        icon: "deployed_code"
                        text: (guide.st?.env.os || "Linux") + (guide.st?.env.manager ? " · " + guide.st.env.manager : "")
                    }
                    Chip {
                        visible: !!guide.st?.env.gpu
                        icon: "memory"
                        text: guide.st?.env.gpu ?? ""
                    }
                    // the battery and the network only when they change something
                    Chip {
                        visible: !!guide.st?.env.onBattery
                        icon: "battery_alert"
                        text: "On battery · " + (guide.st?.env.battery ?? "?") + " %"
                        warn: true
                    }
                    Chip {
                        visible: guide.st?.env.online === false
                        icon: "wifi_off"
                        text: "Offline"
                        warn: true
                    }
                    Chip {
                        icon: "hard_drive"
                        text: Install.size(guide.st?.env.freeMB ?? 0) + " free"
                    }
                }

                // voice: the light one, or the expressive one where the PC can
                Row {
                    visible: guide.step === "voice"
                    width: parent.width
                    spacing: 8
                    Repeater {
                        model: [
                            {
                                "id": "light",
                                "name": "Light voice",
                                "row": guide.row("piper")
                            },
                            {
                                "id": "expressive",
                                "name": "Expressive voice",
                                "row": guide.row("expressive")
                            }
                        ]
                        Rectangle {
                            id: tile
                            required property var modelData
                            readonly property bool can: !!modelData.row && modelData.row.status !== "na"
                            readonly property bool picked: guide.voicePick === modelData.id
                            width: (body.width - 8) / 2
                            height: tileText.implicitHeight + 20
                            radius: M3E.shape.large
                            color: picked ? M3E.color.secondaryContainer : M3E.color.surfaceContainerHigh
                            opacity: can ? 1 : 0.7
                            Column {
                                id: tileText
                                x: 12
                                y: 10
                                width: parent.width - 24
                                spacing: 4
                                Row {
                                    width: parent.width
                                    M3Text {
                                        width: parent.width - 20
                                        text: tile.modelData.name
                                        role: M3E.type.titleMedium
                                        color: tile.picked ? M3E.color.onSecondaryContainer : M3E.color.onSurface
                                    }
                                    DIcon {
                                        visible: tile.picked
                                        name: "check_circle"
                                        filled: true
                                        size: 20
                                        color: M3E.color.primary
                                    }
                                }
                                M3Text {
                                    width: parent.width
                                    text: !tile.modelData.row ? "" : tile.modelData.row.status === "ok" ? "Ready." : !tile.can ? tile.modelData.row.na : tile.modelData.id === "light" ? Install.size(tile.modelData.row.dl) + " · " + Install.about(tile.modelData.row.secs) + ". Any PC, even on battery." : Install.size(tile.modelData.row.dl) + " · " + Install.about(tile.modelData.row.secs) + ". Moods, laughs, “Ta-da!”."
                                    role: M3E.type.bodySmall
                                    color: tile.picked ? M3E.color.onSecondaryContainer : M3E.color.onSurfaceVariant
                                    wrapMode: Text.Wrap
                                }
                            }
                            MouseArea {
                                anchors.fill: parent
                                enabled: tile.can
                                cursorShape: Qt.PointingHandCursor
                                onClicked: guide.voicePick = tile.modelData.id
                            }
                        }
                    }
                }
                Without {
                    visible: guide.step === "voice"
                    width: parent.width
                    text: "BMO answers on his screen only."
                }

                // dictation
                M3Text {
                    visible: guide.step === "dictation"
                    width: parent.width
                    text: guide.dictRows.length ? "Hold Space and talk: BMO writes what you say, on this PC. " + Install.size(guide.dictRows.reduce((n, r) => n + r.dl, 0)) + ", " + Install.about(guide.dictRows.reduce((n, r) => n + r.secs, 0)) + "." : "Ready. Hold Space and talk: BMO writes what you say, on this PC."
                    color: M3E.color.onSurfaceVariant
                    wrapMode: Text.Wrap
                }
                M3Text {
                    visible: guide.step === "dictation" && guide.dictRows.some(r => r.id === "build")
                    width: parent.width
                    text: guide.st && Install.runsRoot(guide.st.env) ? "Built for your graphics card: its build tools ask your password once, at the end." : "Built here, with build tools you install your way: their list comes at the end."
                    role: M3E.type.bodySmall
                    color: M3E.color.onSurfaceVariant
                    wrapMode: Text.Wrap
                }
                M3Text {
                    visible: guide.step === "dictation" && guide.dictRows.length > 0 && !guide.st?.env.vulkan
                    width: parent.width
                    text: "No graphics card BMO can use: it runs on the processor, about 2 s a sentence."
                    role: M3E.type.bodySmall
                    color: M3E.color.onSurfaceVariant
                    wrapMode: Text.Wrap
                }
                Without {
                    visible: guide.step === "dictation"
                    width: parent.width
                    text: "You type. BMO cannot hear you."
                }

                // brain: three cards side by side, Claude picked when its command is here
                Row {
                    visible: guide.step === "brain"
                    width: body.width
                    spacing: 8
                    Repeater {
                        model: guide.step === "brain" ? [
                            {
                                "id": "claude",
                                "name": "Claude",
                                "about": guide.row("claude")?.status === "ok" ? "Your subscription: the claude command is here." : "Your subscription. No claude command yet."
                            },
                            {
                                "id": "key",
                                "name": "An API key",
                                "about": "Anthropic, OpenAI or OpenRouter, in your keyring."
                            },
                            {
                                "id": "local",
                                "name": "This PC",
                                "about": "A model on this PC: private, offline."
                            }
                        ] : []
                        Rectangle {
                            id: brainTile
                            required property var modelData
                            readonly property bool picked: guide.brain === modelData.id
                            width: (body.width - 16) / 3
                            height: brainCol.implicitHeight + 20
                            radius: M3E.shape.large
                            color: picked ? M3E.color.secondaryContainer : M3E.color.surfaceContainerHigh
                            MouseArea {
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: guide.brainPick = brainTile.modelData.id
                            }
                            Column {
                                id: brainCol
                                x: 10
                                y: 10
                                width: parent.width - 20
                                spacing: 4
                                Item {
                                    width: parent.width
                                    height: brainName.implicitHeight
                                    M3Text {
                                        id: brainName
                                        width: parent.width - 20
                                        text: brainTile.modelData.name
                                        role: M3E.type.titleSmall
                                        color: brainTile.picked ? M3E.color.onSecondaryContainer : M3E.color.onSurface
                                        elide: Text.ElideRight
                                    }
                                    DIcon {
                                        visible: brainTile.picked
                                        anchors.right: parent.right
                                        anchors.verticalCenter: parent.verticalCenter
                                        name: "check_circle"
                                        size: 18
                                        color: M3E.color.onSecondaryContainer
                                    }
                                }
                                M3Text {
                                    width: parent.width
                                    text: brainTile.modelData.about
                                    role: M3E.type.bodySmall
                                    color: brainTile.picked ? M3E.color.onSecondaryContainer : M3E.color.onSurfaceVariant
                                    wrapMode: Text.Wrap
                                }
                            }
                        }
                    }
                }
                // what the pick still needs: Claude Code, or the key in Settings › Brain
                Row {
                    visible: guide.step === "brain" && (guide.brain === "claude" && guide.row("claude")?.status !== "ok" || guide.brain === "key")
                    spacing: 4
                    M3Button {
                        visible: guide.brain === "claude"
                        variant: "tonal"
                        size: "xs"
                        label: "Get Claude Code"
                        onClicked: Qt.openUrlExternally(guide.st?.claudeUrl ?? "https://code.claude.com/docs/en/setup")
                    }
                    M3Button {
                        visible: guide.brain === "claude"
                        variant: "text"
                        size: "xs"
                        label: "Check again"
                        onClicked: guide.link.check()
                    }
                    M3Button {
                        visible: guide.brain === "key"
                        variant: "tonal"
                        size: "xs"
                        label: "Open Settings › Brain"
                        onClicked: guide.settingsAsked()
                    }
                }
                Without {
                    visible: guide.step === "brain"
                    width: parent.width
                    text: "quick orders only (volume, Wi-Fi, open an app). No conversation."
                }

                // local AI
                M3Text {
                    visible: guide.step === "local"
                    width: parent.width
                    text: guide.row("engine")?.status === "ok" ? "Ready: llama.cpp is here. Its models are in Settings › Local AI." : "BMO fetches llama.cpp into your home folder; you pick a model after, in Settings › Local AI."
                    color: M3E.color.onSurfaceVariant
                    wrapMode: Text.Wrap
                }
                Flow {
                    visible: guide.step === "local" && !!guide.row("engine") && Install.wants(guide.row("engine"))
                    width: parent.width
                    spacing: 6
                    Chip {
                        icon: "download"
                        text: Install.size(guide.row("engine")?.dl ?? 0) + " · " + Install.about(guide.row("engine")?.secs ?? 0)
                    }
                    Chip {
                        icon: "lock_open"
                        text: "No password"
                    }
                    Chip {
                        icon: "verified_user"
                        text: "Checked"
                    }
                }
                Without {
                    visible: guide.step === "local"
                    width: parent.width
                    text: "BMO needs the internet to think."
                }

                // the list
                Repeater {
                    // done: only what was asked for, where it is now
                    model: (guide.step === "list" || guide.step === "done") && guide.view ? Install.listLines(guide.view).filter(l => guide.step === "list" || l.note !== "Not now") : []
                    Rectangle {
                        id: listLine
                        required property var modelData
                        width: body.width
                        height: 36
                        radius: M3E.shape.small
                        color: M3E.color.surfaceContainerHigh
                        M3Text {
                            x: 12
                            anchors.verticalCenter: parent.verticalCenter
                            text: listLine.modelData.name
                            role: M3E.type.bodyLarge
                        }
                        Row {
                            anchors.right: parent.right
                            anchors.rightMargin: 12
                            anchors.verticalCenter: parent.verticalCenter
                            spacing: 6
                            DIcon {
                                visible: listLine.modelData.ready
                                name: "check_circle"
                                size: 18
                                color: M3E.color.tertiary
                            }
                            M3Text {
                                text: listLine.modelData.note
                                role: M3E.type.labelMedium
                                color: listLine.modelData.ready ? M3E.color.tertiary : M3E.color.onSurfaceVariant
                            }
                        }
                    }
                }
                Rectangle {
                    id: toolsLine
                    readonly property var tl: guide.st ? Install.toolsLine(guide.st) : ({
                            "count": 0
                        })
                    visible: guide.step === "list" && tl.count > 0
                    width: body.width
                    height: toolsCol.implicitHeight + 16
                    radius: M3E.shape.small
                    color: M3E.color.surfaceContainerHigh
                    Column {
                        id: toolsCol
                        x: 12
                        y: 8
                        width: parent.width - 24 - toolsSwitch.width
                        M3Text {
                            text: "PC tools"
                            role: M3E.type.bodyLarge
                        }
                        M3Text {
                            width: parent.width
                            text: toolsLine.tl.pkgs + (toolsLine.tl.lost ? " · so he can " + toolsLine.tl.lost : "")
                            role: M3E.type.bodySmall
                            color: M3E.color.onSurfaceVariant
                            elide: Text.ElideRight
                        }
                    }
                    M3Button {
                        id: toolsSwitch
                        anchors.right: parent.right
                        anchors.rightMargin: 6
                        anchors.verticalCenter: parent.verticalCenter
                        variant: "standard"
                        toggle: true
                        selected: guide.listTools
                        icon: guide.listTools ? "toggle_on" : "toggle_off"
                        Accessible.name: "PC tools"
                        onClicked: guide.answer({
                            "tools": !guide.listTools
                        })
                    }
                }
                M3Text {
                    visible: guide.step === "list" && !!guide.view && !Install.finishIds(guide.view).length
                    width: parent.width
                    text: "Nothing left to install, and that is fine: BMO works as he is. Settings › System has the rest whenever you want it."
                    color: M3E.color.onSurfaceVariant
                    wrapMode: Text.Wrap
                }
                M3Text {
                    visible: guide.step === "list" && !!guide.link.plan && !!guide.view && Install.finishIds(guide.view).length > 0
                    width: parent.width
                    textFormat: Text.StyledText
                    text: guide.link.plan ? "<b>" + Install.size(guide.link.plan.dl) + "</b> to download · <b>" + Install.about(guide.link.plan.secs) + "</b> · " + Install.size(guide.link.plan.freeMB ?? 0) + " free" : ""
                    role: M3E.type.bodySmall
                }
                M3Text {
                    visible: guide.step === "list" && !!guide.link.plan?.cmd && !!guide.view && Install.finishIds(guide.view).length > 0
                    width: parent.width
                    text: "BMO runs exactly this, once. The system asks your password, not BMO:"
                    role: M3E.type.bodySmall
                    color: M3E.color.onSurfaceVariant
                    wrapMode: Text.Wrap
                }
                CodeBox {
                    visible: guide.step === "list" && !!guide.link.plan && (!!guide.link.plan.cmd || !!guide.link.plan.copy) && !!guide.view && Install.finishIds(guide.view).length > 0
                    width: parent.width
                    prompt: guide.link.plan?.argv?.[0] ?? ""
                    text: guide.link.plan?.cmd ? guide.link.plan.argv.slice(1).join(" ") : guide.link.plan?.copy ?? ""
                }

                // done
                M3Text {
                    visible: guide.step === "done"
                    width: parent.width
                    text: guide.link.running ? "Settings › System shows where it is." : "Settings › System has the rest."
                    color: M3E.color.onSurfaceVariant
                    wrapMode: Text.Wrap
                }
            }
        }

        // more below: the card scrolls
        Rectangle {
            x: scroller.x
            y: scroller.y + scroller.height - height
            width: scroller.width
            height: 28
            visible: scroller.contentHeight > scroller.height + 1 && !scroller.atYEnd
            gradient: Gradient {
                GradientStop {
                    position: 0
                    color: "transparent"
                }
                GradientStop {
                    position: 1
                    color: M3E.color.surfaceContainer
                }
            }
        }

        Row {
            id: buttons
            anchors.right: parent.right
            anchors.rightMargin: 14
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 14
            spacing: 6
            M3Button {
                visible: guide.at >= 0
                variant: "standard"
                icon: "arrow_back"
                Accessible.name: "Back"
                onClicked: guide.back()
            }
            M3Button {
                variant: "text"
                visible: guide.step !== "done"
                label: ({
                        "hello": "Skip for now",
                        "voice": "No voice for now",
                        "dictation": "Not now",
                        "brain": "Later",
                        "local": "Not now",
                        "list": "Not now"
                    })[guide.step] ?? ""
                onClicked: {
                    if (guide.step === "hello")
                        guide.skip();
                    else if (guide.step === "voice")
                        guide.next({
                            "voice": "none"
                        });
                    else if (guide.step === "dictation")
                        guide.next({
                            "dictation": "no"
                        });
                    else if (guide.step === "brain")
                        guide.next();
                    else if (guide.step === "local")
                        guide.next({
                            "local": "no"
                        });
                    else
                        guide.finish(false);
                }
            }
            M3Button {
                variant: "filled"
                label: {
                    if (guide.step === "hello")
                        return "Let's go";
                    if (guide.step === "done")
                        return "Open the chat";
                    if (guide.step === "voice") {
                        const r = guide.row(guide.voicePick === "light" ? "piper" : "expressive");
                        return r && Install.wants(r) ? "Install · " + Install.size(r.dl) : "Next";
                    }
                    if (guide.step === "dictation")
                        return guide.row("wmodel") && Install.wants(guide.row("wmodel")) || guide.row("whisper") && Install.wants(guide.row("whisper")) ? "Install" : "Next";
                    if (guide.step === "brain")
                        return ({
                                "claude": "Use Claude",
                                "key": "Use a key",
                                "local": "Use this PC"
                            })[guide.brain] ?? "Next";
                    if (guide.step === "local")
                        return guide.row("engine") && Install.wants(guide.row("engine")) ? "Install the engine" : "Next";
                    if (guide.step === "list")
                        return guide.link.plan?.cmd && guide.view && Install.finishIds(guide.view).length ? "Finish · asks your password" : "Finish";
                    return "Next";
                }
                enabled: guide.step !== "brain" || !!guide.brain
                onClicked: {
                    if (guide.step === "hello")
                        guide.go(guide.order[0]);
                    else if (guide.step === "voice") {
                        guide.startNow(guide.voicePick);
                        guide.next({
                            "voice": guide.voicePick
                        });
                    } else if (guide.step === "dictation") {
                        guide.startNow("dictation");
                        guide.next({
                            "dictation": "yes"
                        });
                    } else if (guide.step === "brain") {
                        const b = guide.brain;
                        if (b === "local")
                            guide.startNow("local");
                        guide.next(b === "local" ? {
                            "brain": b,
                            "local": "yes"
                        } : {
                            "brain": b
                        });
                    } else if (guide.step === "local") {
                        guide.startNow("local");
                        guide.next({
                            "local": "yes"
                        });
                    } else if (guide.step === "list")
                        guide.finish(true);
                    else
                        guide.close();
                }
            }
        }
    }

    // a choice's "without it", in its quiet box
    component Without: Rectangle {
        id: without
        property string text
        height: withoutText.implicitHeight + 16
        radius: M3E.shape.medium
        color: M3E.color.surfaceContainerHigh
        DIcon {
            id: withoutIcon
            x: 10
            y: 8
            name: "do_not_disturb_on"
            size: 18
            color: M3E.color.onSurfaceVariant
        }
        M3Text {
            id: withoutText
            x: withoutIcon.x + withoutIcon.width + 8
            y: 8
            width: without.width - x - 10
            textFormat: Text.StyledText
            text: "<b>Without it</b> " + without.text
            role: M3E.type.bodySmall
            color: M3E.color.onSurfaceVariant
            wrapMode: Text.Wrap
        }
    }
}

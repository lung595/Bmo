pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Controls
import qs.DCommon.Widgets
import "../common"
import "../install"
import "progress.mjs" as Progress

// A command Bmo ran for the exchange: the command, why, its state (auto: it ran without a card) and what it
// printed (live while it runs; a click on the line shows it again afterwards). Stop ends a running shell command.
// An action of an access category (clipboard, notifications, windows, system info, notes) reads as its own words. A call
// whose answer means it did nothing (failed, a DMS call answering "No timer") reads failed in red, its reason below;
// one BMO made again in the same turn with success (Sands off, then on) reads fixed by BMO, in grey. The command and
// its output select with the mouse (ChatText): Copy with nothing selected takes the whole command, or the output.
Column {
    id: cmdItem

    property var modelData
    property bool open: modelData.state === "running"
    readonly property color fixedGrey: "#9aa5a0"
    signal stopRequested(string id)

    spacing: 4
    topPadding: 6
    Row {
        width: parent.width
        spacing: 8
        ChatText {
            id: cmdLine
            objectName: "cmdLine"
            anchors.verticalCenter: parent.verticalCenter
            width: parent.width - stateText.width - stopBtn.width - 16
            readonly property string kind: cmdItem.modelData.kind ?? ""
            text: (kind === "read" ? "read " : kind === "write" ? "write " : kind === "shell" || kind === "" ? "$ " : "") + (cmdItem.modelData.admin ? "🔒 " : "") + cmdItem.modelData.command.split("\n")[0]
            whole: cmdItem.modelData.command
            textFormat: TextEdit.PlainText
            // its first line, as wide as the row
            wrapMode: TextEdit.NoWrap
            clip: true
            color: "#ffcf7a"
            font.family: M3E.mono
            font.pixelSize: M3E.type.bodyMedium.size
            Accessible.role: Accessible.Button
            Accessible.name: cmdItem.open ? "Hide output" : "Show output"
            // a click shows or hides the output; a drag or a double click selects
            TapHandler {
                onSingleTapped: if (!cmdLine.selectedText)
                    cmdItem.open = !cmdItem.open
            }
            HoverHandler {
                cursorShape: Qt.PointingHandCursor
            }
        }
        M3Text {
            id: stateText
            role: M3E.type.labelMedium
            anchors.verticalCenter: parent.verticalCenter
            readonly property var st: cmdItem.modelData
            readonly property bool bad: st.state === "done" && !st.fixed && (!!st.failed || !!st.code)
            text: (st.auto ? "auto  " : "") + (st.state === "running" ? "running…" : st.state === "denied" ? "denied" : st.state === "ask" ? "waiting" : st.fixed ? "fixed by BMO" : st.failed ? "✗ failed" : st.code === undefined || st.code === 0 ? "✓" : "✗ " + st.code)
            color: bad ? M3E.bmo.error : st.fixed ? cmdItem.fixedGrey : M3E.bmo.secondary
        }
        M3Button {
            id: stopBtn
            anchors.verticalCenter: parent.verticalCenter
            visible: cmdItem.modelData.state === "running" && cmdItem.modelData.kind === "shell"
            width: visible ? implicitWidth : 0
            variant: "outlined"
            size: "xs"
            icon: "stop"
            label: "Stop"
            roles: Object.assign({}, M3E.bmo, {
                "onSurfaceVariant": M3E.bmo.error,
                "outlineVariant": M3E.bmo.error
            })
            onClicked: cmdItem.stopRequested(cmdItem.modelData.id)
        }
    }
    M3Text {
        role: M3E.type.bodySmall
        width: parent.width
        visible: !!cmdItem.modelData.failed
        text: cmdItem.modelData.failed ?? ""
        textFormat: Text.PlainText
        color: cmdItem.modelData.fixed ? cmdItem.fixedGrey : M3E.bmo.error
        wrapMode: Text.Wrap
    }
    M3Text {
        role: M3E.type.bodySmall
        width: parent.width
        visible: !!cmdItem.modelData.why
        text: cmdItem.modelData.why
        textFormat: Text.PlainText
        color: "#7fbf9a"
        wrapMode: Text.Wrap
    }
    // a download, an update…: how far it is, in BMO's green, while it runs (progress.mjs reads the output)
    Column {
        id: meter
        readonly property var p: cmdItem.modelData.state === "running" ? Progress.progressOf(cmdItem.modelData.out) : null
        visible: !!p
        width: parent.width
        spacing: 4
        Wavy {
            width: parent.width
            pct: meter.p?.pct ?? -1
            color: M3E.bmo.primary
            track: M3E.bmo.secondaryContainer
        }
        Text {
            objectName: "meterLine"
            width: parent.width
            text: meter.p ? Progress.progressLine(meter.p) : ""
            color: "#7fbf9a"
            font.family: M3E.mono
            font.pixelSize: M3E.type.bodySmall.size
            font.features: {
                "tnum": 1
            }
            elide: Text.ElideRight
        }
    }
    // the output, newest at the bottom; a long one scrolls, and follows its end until scrolled up
    Rectangle {
        width: parent.width
        visible: cmdItem.open && cmdItem.modelData.out !== ""
        height: Math.min(outText.implicitHeight + 16, 140)
        radius: M3E.shape.small
        color: "#101b16"
        clip: true
        Flickable {
            id: outView
            objectName: "outView"
            property bool following: true
            function toEnd() {
                if (following)
                    contentY = Math.max(0, contentHeight - height);
            }
            anchors.fill: parent
            contentHeight: outText.implicitHeight + 16
            boundsBehavior: Flickable.StopAtBounds
            interactive: contentHeight > height
            onContentHeightChanged: toEnd()
            onHeightChanged: toEnd()
            Component.onCompleted: toEnd()
            onMovementStarted: following = false
            onMovementEnded: following = atYEnd
            // DMS's scrollbar, kept in sight while the output overflows: where you are in it, and whether its end is
            // below (it fades on its own elsewhere)
            ScrollBar.vertical: DScrollbar {
                id: outBar
                targetFlickable: outView
            }
            Binding {
                target: outBar
                property: "_scrollBarActive"
                value: true
                when: outView.interactive
            }
            ChatText {
                id: outText
                x: 8
                y: 8
                width: outView.width - 16
                text: cmdItem.modelData.out.slice(-6000)
                textFormat: TextEdit.PlainText
                color: "#cfe9da"
                font.family: M3E.mono
                font.pixelSize: M3E.type.bodySmall.size
                wrapMode: TextEdit.WrapAnywhere
            }
        }
    }
}

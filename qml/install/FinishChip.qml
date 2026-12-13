import QtQuick
import qs.DCommon.Widgets
import "../common"
import "install.mjs" as Install

// Finish setup · 4 left: the first run skipped, its questions left, above the composer. A click opens it again where
// it stopped; the cross hides it for good (Settings › Dependencies' Set up with BMO stays).
Row {
    id: chip

    required property InstallLink link
    readonly property var st: link.install
    readonly property int count: st ? Install.left(st) : 0

    // the chat shows it when nothing else sits there
    readonly property bool wanted: !!st && st.setup.state === "skipped" && !st.setup.hidden && count > 0
    spacing: 8

    Rectangle {
        width: chipRow.implicitWidth + 24
        height: 32
        radius: M3E.shape.small
        color: "transparent"
        border.width: 1
        border.color: M3E.color.outlineVariant
        Row {
            id: chipRow
            anchors.centerIn: parent
            spacing: 6
            DIcon {
                anchors.verticalCenter: parent.verticalCenter
                name: "auto_fix_high"
                size: 18
                color: M3E.color.primary
            }
            M3Text {
                anchors.verticalCenter: parent.verticalCenter
                text: "Finish setup · " + chip.count + " left"
                role: M3E.type.labelLarge
            }
        }
        MouseArea {
            anchors.fill: parent
            cursorShape: Qt.PointingHandCursor
            onClicked: chip.link.setup({
                "state": "on",
                "step": Install.nextStep(chip.st)
            })
        }
    }
    M3Button {
        anchors.verticalCenter: parent.verticalCenter
        variant: "standard"
        size: "xs"
        icon: "close"
        Accessible.name: "Hide Finish setup"
        onClicked: chip.link.setup({
            "hidden": true
        })
    }
}

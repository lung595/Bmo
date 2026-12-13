import QtQuick
import qs.DCommon.Widgets
import "../common"

// A small outlined chip (what BMO found on this PC): an icon and a few words; warn draws it in the primary colour
// (offline, on battery, a system BMO runs nothing on)
Rectangle {
    id: chip

    property string icon
    property string text
    property bool warn: false
    signal clicked

    MouseArea {
        anchors.fill: parent
        cursorShape: Qt.PointingHandCursor
        onClicked: chip.clicked()
    }

    implicitWidth: row.implicitWidth + 20
    implicitHeight: 32
    radius: M3E.shape.small
    color: "transparent"
    border.width: 1
    border.color: warn ? M3E.color.primary : M3E.color.outlineVariant

    Row {
        id: row
        anchors.centerIn: parent
        spacing: 6
        DIcon {
            anchors.verticalCenter: parent.verticalCenter
            name: chip.icon
            size: 18
            color: chip.warn ? M3E.color.primary : M3E.color.onSurfaceVariant
        }
        M3Text {
            anchors.verticalCenter: parent.verticalCenter
            text: chip.text
            role: M3E.type.labelLarge
            color: chip.warn ? M3E.color.primary : M3E.color.onSurfaceVariant
        }
    }
}

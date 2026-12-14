import QtQuick
import qs.DCommon.Widgets
import "../common"

// A filter chip (m3.material.io/components/chips): outlined, or checked in the secondary container with a check
// before its label; an icon may lead while it is off. Space or a click asks to toggle it.
Rectangle {
    id: chip

    property string label
    property string icon
    property bool checked: false
    signal toggled

    readonly property bool lead: checked || icon !== ""

    width: text.implicitWidth + (lead ? 8 + M3E.size.chipIcon + 8 + 16 : 32)
    height: M3E.size.chip
    radius: M3E.shape.small
    color: checked ? M3E.color.secondaryContainer : "transparent"
    border.width: checked ? 0 : 1
    border.color: M3E.color.outlineVariant
    activeFocusOnTab: true
    Keys.onSpacePressed: toggled()
    Accessible.role: Accessible.CheckBox
    Accessible.name: label
    Accessible.checked: checked

    // the state layer
    Rectangle {
        anchors.fill: parent
        radius: parent.radius
        color: chip.checked ? M3E.color.onSecondaryContainer : M3E.color.onSurfaceVariant
        opacity: area.pressed ? M3E.state.pressed : chip.activeFocus ? M3E.state.focus : area.containsMouse ? M3E.state.hover : 0
    }
    Row {
        x: chip.lead ? 8 : 16
        anchors.verticalCenter: parent.verticalCenter
        spacing: 8
        DIcon {
            anchors.verticalCenter: parent.verticalCenter
            visible: chip.lead
            name: chip.checked ? "check" : chip.icon
            size: M3E.size.chipIcon
            color: chip.checked ? M3E.color.onSecondaryContainer : M3E.color.onSurfaceVariant
        }
        M3Text {
            id: text
            anchors.verticalCenter: parent.verticalCenter
            text: chip.label
            role: M3E.type.labelLarge
            color: chip.checked ? M3E.color.onSecondaryContainer : M3E.color.onSurfaceVariant
        }
    }
    Rectangle {
        readonly property real out: M3E.state.focusRingOffset + M3E.state.focusRing
        anchors.fill: parent
        anchors.margins: -out
        radius: chip.radius + out
        color: "transparent"
        border.width: M3E.state.focusRing
        border.color: M3E.color.secondary
        visible: chip.activeFocus
    }
    MouseArea {
        id: area
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: chip.toggled()
    }
}

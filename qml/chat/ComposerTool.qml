import QtQuick
import qs.Common
import qs.DCommon.Widgets

// A tool under the field: an icon, a label or both; on: tinted, framed: a hairline round it
Rectangle {
    id: tool

    property string icon
    property string label
    property bool on: false
    property bool framed: false
    signal clicked

    width: toolRow.implicitWidth + 20
    height: 32
    radius: 8
    color: on ? Qt.alpha(Theme.primary, 0.14) : toolMouse.containsMouse ? Theme.surfaceContainerHigh : "transparent"
    border.width: framed ? 1 : 0
    border.color: Qt.alpha(Theme.outline, 0.35)
    Row {
        id: toolRow
        anchors.centerIn: parent
        spacing: 6
        DIcon {
            anchors.verticalCenter: parent.verticalCenter
            visible: tool.icon !== ""
            name: tool.icon
            size: 17
            color: tool.on ? Theme.primary : Theme.surfaceText
        }
        Text {
            anchors.verticalCenter: parent.verticalCenter
            visible: tool.label !== ""
            text: tool.label
            color: tool.on ? Theme.primary : Theme.surfaceText
            font.pixelSize: 13
            font.weight: Font.DemiBold
        }
    }
    MouseArea {
        id: toolMouse
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: tool.clicked()
    }
}

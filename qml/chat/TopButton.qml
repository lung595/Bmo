import QtQuick
import qs.Common
import qs.DCommon.Widgets

// A square icon button of the header, framed by a hairline
Rectangle {
    id: tb

    property string icon
    signal clicked

    width: 36
    height: 36
    radius: 8
    color: tbMouse.containsMouse ? Theme.surfaceContainerHigh : "transparent"
    border.width: 1
    border.color: Qt.alpha(Theme.outline, 0.4)
    DIcon {
        anchors.centerIn: parent
        name: tb.icon
        size: 18
        color: Theme.surfaceVariantText
    }
    MouseArea {
        id: tbMouse
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: tb.clicked()
    }
}

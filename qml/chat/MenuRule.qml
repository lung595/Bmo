import QtQuick
import "../common"

// A divider between a menu's parts: outline variant, 8 px around it
Item {
    width: parent?.width ?? 0
    height: 17
    Rectangle {
        anchors.verticalCenter: parent.verticalCenter
        width: parent.width
        height: 1
        color: M3E.color.outlineVariant
    }
}

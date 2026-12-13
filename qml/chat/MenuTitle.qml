import QtQuick
import qs.Common
import "../common"

// A menu's title row: 16 px from the edge like everything inside
Item {
    property alias text: mtText.text

    width: parent?.width ?? 0
    height: 40
    M3Text {
        id: mtText
        role: M3E.type.titleSmall
        anchors.left: parent.left
        anchors.leftMargin: 8
        anchors.verticalCenter: parent.verticalCenter
        color: Theme.surfaceText
    }
}

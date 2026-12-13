import QtQuick
import "../common"

// A menu's title row, its text where the items' labels start
Item {
    property alias text: mtText.text

    width: parent?.width ?? 0
    height: 40
    M3Text {
        id: mtText
        anchors.left: parent.left
        anchors.leftMargin: 12
        anchors.verticalCenter: parent.verticalCenter
        role: M3E.type.titleSmall
    }
}

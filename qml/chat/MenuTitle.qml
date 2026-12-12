import QtQuick
import qs.Common

// A menu's title row: 16 px from the edge like everything inside
Item {
    property alias text: mtText.text

    width: parent?.width ?? 0
    height: 40
    Text {
        id: mtText
        anchors.left: parent.left
        anchors.leftMargin: 8
        anchors.verticalCenter: parent.verticalCenter
        color: Theme.surfaceText
        font.pixelSize: 13
        font.weight: Font.DemiBold
    }
}

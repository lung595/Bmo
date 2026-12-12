import QtQuick
import qs.Common
import qs.DCommon.Widgets

// A live card under Bmo's screen: flat, a hairline border, the composer's colours; the title on the
// left, an optional control on its right (header), then the card's own rows
Rectangle {
    id: card

    property string icon
    property string title
    property alias header: headerSlot.data
    default property alias content: body.data

    width: parent?.width ?? 0
    height: col.implicitHeight + 24
    radius: 12
    color: Theme.surfaceContainer
    border.width: 1
    border.color: Qt.alpha(Theme.outline, 0.18)

    Column {
        id: col
        x: 14
        y: 12
        width: parent.width - 28
        spacing: 10
        Item {
            width: parent.width
            height: 26
            Row {
                anchors.verticalCenter: parent.verticalCenter
                spacing: 8
                DIcon {
                    anchors.verticalCenter: parent.verticalCenter
                    name: card.icon
                    size: 18
                    color: Theme.primary
                }
                Text {
                    anchors.verticalCenter: parent.verticalCenter
                    text: card.title
                    color: Theme.surfaceText
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                }
            }
            Row {
                id: headerSlot
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                spacing: 8
            }
        }
        Column {
            id: body
            width: parent.width
            spacing: 10
        }
    }
}

import QtQuick
import qs.Common
import qs.DCommon.Widgets
import "exchanges.mjs" as Exchanges

// A step's menu, under it on the timeline: which exchange, and Delete exchange (the click is the confirmation)
GlassMenu {
    id: menu

    required property Client client
    // the exchange, by the time it was asked
    property real at: 0
    readonly property var exchange: client.exchanges.find(e => e.at === at) ?? null
    signal deleted
    // its exchange went (deleted elsewhere, history cleared): nothing left to offer
    onExchangeChanged: if (!exchange)
        open = false

    width: 240
    transformOrigin: Item.Top

    MenuTitle {
        text: Qt.formatDateTime(new Date(menu.at), "d MMM HH:mm") + "  ·  " + Exchanges.topicOf(menu.exchange).label
    }
    // the middle of Delete exchange on the screen (the IPC's tests click there)
    function deletePoint() {
        return deleteRow.mapToGlobal(deleteRow.width / 2, deleteRow.height / 2);
    }
    Rectangle {
        id: deleteRow
        width: parent.width
        height: 40
        radius: 10
        color: delMouse.containsMouse ? Qt.alpha(Theme.error, 0.1) : "transparent"
        Row {
            anchors.left: parent.left
            anchors.leftMargin: 8
            anchors.verticalCenter: parent.verticalCenter
            spacing: 12
            DIcon {
                anchors.verticalCenter: parent.verticalCenter
                name: "delete"
                size: 18
                color: Theme.error
            }
            Text {
                anchors.verticalCenter: parent.verticalCenter
                text: "Delete exchange"
                color: Theme.error
                font.pixelSize: 13
                font.weight: Font.Medium
            }
        }
        MouseArea {
            id: delMouse
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: {
                menu.client.deleteExchange(menu.at);
                menu.deleted();
            }
        }
    }
}

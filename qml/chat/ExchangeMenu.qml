import QtQuick
import "exchanges.mjs" as Exchanges

// A step's menu, under it on the timeline: which exchange, and Delete exchange (the click is the confirmation)
MenuSurface {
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
    MenuItem {
        id: deleteRow
        icon: "delete"
        label: "Delete exchange"
        danger: true
        onClicked: {
            menu.client.deleteExchange(menu.at);
            menu.deleted();
        }
    }
}

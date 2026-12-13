import QtQuick
import Quickshell
import "../common"

// The top of the chat: the timeline, and on its right, so it never covers the rail, back to now, the button
// that moves Bmo to his own window (or back to the Island), and the settings.
Item {
    id: header

    required property Client client
    property bool windowed: false
    property var controller: null
    signal detachRequested
    signal attachRequested
    // a right click on a step of the timeline
    signal exchangeMenuAsked(real at, Item anchor)

    height: 48

    property alias timeline: timeline
    Timeline {
        id: timeline
        client: header.client
        onMenuAsked: (at, anchor) => header.exchangeMenuAsked(at, anchor)
        width: parent.width - slot.width - 8
    }
    Row {
        id: slot
        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        spacing: 8
        M3Button {
            anchors.verticalCenter: parent.verticalCenter
            visible: header.client.selected < header.client.exchanges.length - 2
            variant: "tonal"
            size: "xs"
            label: "Now"
            onClicked: header.client.selected = header.client.exchanges.length - 1
        }
        M3Button {
            anchors.verticalCenter: parent.verticalCenter
            variant: "outlined"
            icon: header.windowed ? "vertical_align_top" : "open_in_new"
            Accessible.name: header.windowed ? "Back to the Island" : "Open in a window"
            onClicked: header.windowed ? header.attachRequested() : header.detachRequested()
        }
        M3Button {
            anchors.verticalCenter: parent.verticalCenter
            variant: "outlined"
            icon: "settings"
            Accessible.name: "Settings"
            onClicked: {
                if (!header.windowed)
                    header.controller?.requestCollapse();
                Quickshell.execDetached(["dms", "ipc", "call", "settings", "openWith", "plugin:heybmo"]);
            }
        }
    }
}

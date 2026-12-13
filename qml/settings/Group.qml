import QtQuick
import "../common"

// A group of the settings page: its title in the primary colour, a line of help, and its rows close together (2 px),
// their corners set so the group reads as one block (M3E's segmented list).
Column {
    id: group

    property string title
    property string text
    default property alias rows: list.data

    // the rows that show get their corners: round at the ends, after each layout (a row shown or hidden)
    function shape() {
        const shown = Array.from(list.children).filter(c => c.visible && "first" in c);
        shown.forEach((c, i) => {
            c.first = i === 0;
            c.last = i === shown.length - 1;
        });
    }

    width: parent?.width ?? 0
    spacing: 0

    Item {
        width: parent.width
        height: group.title ? 32 : 0
        visible: group.title !== ""
        M3Text {
            x: 4
            anchors.verticalCenter: parent.verticalCenter
            text: group.title
            role: M3E.type.titleSmall
            emphasized: true
            color: M3E.color.primary
        }
    }
    M3Text {
        x: 4
        width: parent.width - 8
        visible: group.text !== ""
        bottomPadding: 10
        text: group.text
        role: M3E.type.bodySmall
        wrapMode: Text.Wrap
        color: M3E.color.onSurfaceVariant
    }
    Item {
        width: 1
        height: group.title && !group.text ? 4 : 0
    }
    Column {
        id: list
        width: parent.width
        spacing: 2
        onPositioningComplete: group.shape()
    }
}

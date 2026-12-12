pragma ComponentBehavior: Bound

import QtQuick

// Bmo asks before he runs a command or touches a file: why (and admin), the exact thing, then Deny or Allow
Column {
    id: card

    property var ask: null
    signal answered(bool yes)

    spacing: 12
    Text {
        width: parent.width
        visible: !!card.ask?.why || !!card.ask?.admin
        text: (card.ask?.admin ? "🔒 as admin: the system asks your password   " : "") + (card.ask?.why ?? "")
        color: "#9fe3bb"
        font.pixelSize: 13
        wrapMode: Text.Wrap
    }
    Rectangle {
        width: parent.width
        height: Math.min(askText.implicitHeight + 20, 150)
        radius: 6
        color: "#172620"
        clip: true
        Text {
            id: askText
            x: 10
            y: 10
            width: parent.width - 20
            text: card.ask?.detail ?? ""
            color: "#e8fff0"
            font.family: "monospace"
            font.pixelSize: 13
            wrapMode: Text.WrapAnywhere
        }
    }
    Row {
        spacing: 8
        Repeater {
            model: [
                {
                    "yes": false,
                    "label": "Deny",
                    "key": "Esc"
                },
                {
                    "yes": true,
                    "label": "Allow",
                    "key": "Enter"
                }
            ]
            Rectangle {
                id: button
                required property var modelData
                width: askBtn.implicitWidth + 28
                height: 34
                radius: 8
                color: modelData.yes ? "#6fc596" : "transparent"
                border.width: modelData.yes ? 0 : 1
                border.color: Qt.alpha("#6fc596", 0.5)
                Text {
                    id: askBtn
                    anchors.centerIn: parent
                    text: button.modelData.label + "  ·  " + button.modelData.key
                    color: button.modelData.yes ? "#10241a" : "#b9f5cf"
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                }
                MouseArea {
                    anchors.fill: parent
                    cursorShape: Qt.PointingHandCursor
                    onClicked: card.answered(button.modelData.yes)
                }
            }
        }
    }
}

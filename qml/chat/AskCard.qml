pragma ComponentBehavior: Bound

import QtQuick
import "../common"

// Bmo asks before he runs a command or touches a file: why (and admin), the exact thing, then Deny, Allow, or
// Always allow when the daemon can remember the command's kind (its rule: "journalctl", "git status")
Column {
    id: card

    property var ask: null
    signal answered(bool yes, bool always)

    spacing: 12
    M3Text {
        role: M3E.type.bodyMedium
        width: parent.width
        visible: !!card.ask?.why || !!card.ask?.admin
        text: (card.ask?.admin ? "🔒 as admin: the system asks your password   " : "") + (card.ask?.why ?? "")
        color: "#9fe3bb"
        wrapMode: Text.Wrap
    }
    Rectangle {
        width: parent.width
        height: Math.min(askText.implicitHeight + 20, 150)
        radius: 6
        color: "#172620"
        clip: true
        M3Text {
            id: askText
            role: M3E.type.bodyMedium
            x: 10
            y: 10
            width: parent.width - 20
            text: card.ask?.detail ?? ""
            color: "#e8fff0"
            font.family: M3E.mono
            wrapMode: Text.WrapAnywhere
        }
    }
    Flow {
        width: parent.width
        spacing: 8
        Repeater {
            model: [
                {
                    "yes": false,
                    "always": false,
                    "label": "Deny  ·  Esc"
                },
                {
                    "yes": true,
                    "always": false,
                    "label": "Allow  ·  Enter"
                }
            ].concat(card.ask?.rule ? [
                {
                    "yes": true,
                    "always": true,
                    "label": "Always allow " + card.ask.rule
                }
            ] : [])
            Rectangle {
                id: button
                required property var modelData
                readonly property bool filled: modelData.yes && !modelData.always
                width: askBtn.implicitWidth + 28
                height: 34
                radius: 8
                color: filled ? "#6fc596" : modelData.always ? Qt.alpha("#6fc596", 0.16) : "transparent"
                border.width: modelData.yes ? 0 : 1
                border.color: Qt.alpha("#6fc596", 0.5)
                M3Text {
                    id: askBtn
                    role: M3E.type.labelLarge
                    anchors.centerIn: parent
                    text: button.modelData.label
                    color: button.filled ? "#10241a" : "#b9f5cf"
                }
                MouseArea {
                    anchors.fill: parent
                    cursorShape: Qt.PointingHandCursor
                    onClicked: card.answered(button.modelData.yes, button.modelData.always)
                }
            }
        }
    }
    M3Text {
        role: M3E.type.bodySmall
        width: parent.width
        visible: !!card.ask?.rule
        text: "Always allow runs every “" + (card.ask?.rule ?? "") + "” command without asking. Settings › Approvals lists them."
        color: Qt.alpha("#9fe3bb", 0.7)
        wrapMode: Text.Wrap
    }
}

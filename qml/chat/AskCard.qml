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
        textFormat: Text.PlainText
        color: M3E.bmo.secondary
        wrapMode: Text.Wrap
    }
    Rectangle {
        width: parent.width
        height: Math.min(askText.implicitHeight + 24, 150)
        radius: M3E.shape.medium
        color: M3E.bmo.surfaceContainerLowest
        clip: true
        M3Text {
            id: askText
            role: M3E.type.bodyMedium
            x: 16
            y: 12
            width: parent.width - 32
            text: card.ask?.detail ?? ""
            textFormat: Text.PlainText
            color: "#e8fff0"
            font.family: M3E.mono
            wrapMode: Text.WrapAnywhere
        }
    }
    Flow {
        width: parent.width
        spacing: 8
        Repeater {
            // Deny outlined, Allow filled, Always tonal
            model: [
                {
                    "yes": false,
                    "always": false,
                    "variant": "outlined",
                    "icon": "",
                    "label": "Deny",
                    "hint": "Esc"
                },
                {
                    "yes": true,
                    "always": false,
                    "variant": "filled",
                    "icon": "check",
                    "label": "Allow",
                    "hint": "Enter"
                }
            ].concat(card.ask?.rule ? [
                {
                    "yes": true,
                    "always": true,
                    "variant": "tonal",
                    "icon": "done_all",
                    "label": "Always allow " + card.ask.rule,
                    "hint": ""
                }
            ] : [])
            M3Button {
                id: button
                required property var modelData
                variant: modelData.variant
                icon: modelData.icon
                label: modelData.label
                hint: modelData.hint
                roles: M3E.bmo
                onClicked: card.answered(button.modelData.yes, button.modelData.always)
            }
        }
    }
    M3Text {
        role: M3E.type.bodySmall
        width: parent.width
        visible: !!card.ask?.rule
        text: "Always allow runs every “" + (card.ask?.rule ?? "") + "” command without asking. Settings › Permissions lists them."
        color: Qt.alpha(M3E.bmo.secondary, 0.7)
        wrapMode: Text.Wrap
    }
}

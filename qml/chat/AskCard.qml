pragma ComponentBehavior: Bound

import QtQuick
import "../common"

// Bmo asks before he runs a command or touches a file: why (and admin), the exact thing, then Deny, Allow, or
// Always allow when the daemon can remember the command's kind (its rule: "journalctl", "git status")
Column {
    id: card

    property var ask: null
    signal answered(bool yes, bool always)
    // BMO's screen green as the buttons' colour roles
    readonly property var green: Object.assign({}, M3E.color, {
        "primary": "#6fc596",
        "onPrimary": "#10241a",
        "secondary": "#9fe3bb",
        "secondaryContainer": "#2c5240",
        "onSecondaryContainer": "#b9f5cf",
        "onSurface": "#b9f5cf",
        "onSurfaceVariant": "#b9f5cf",
        "outlineVariant": "#5e8f74"
    })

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
        height: Math.min(askText.implicitHeight + 24, 150)
        radius: M3E.shape.medium
        color: "#172620"
        clip: true
        M3Text {
            id: askText
            role: M3E.type.bodyMedium
            x: 16
            y: 12
            width: parent.width - 32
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
                roles: card.green
                onClicked: card.answered(button.modelData.yes, button.modelData.always)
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

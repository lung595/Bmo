pragma ComponentBehavior: Bound

import QtQuick
import "../common"

// Bmo asks before he runs a command or touches a file: why (and admin), the exact thing, then Deny, Allow, or
// Always allow when the daemon can remember the command's kind (its rule: "journalctl", "git status"). compact: talk
// mode's Island, why and the command in 2 lines each (the command scrolls), a See button that opens it in the chat.
Column {
    id: card

    property var ask: null
    property bool compact: false
    signal answered(bool yes, bool always)
    signal seeRequested
    // the next ask comes into the same card: it opens at its start, not where the last one was scrolled to
    onAskChanged: askFlick.contentY = 0

    spacing: card.compact ? 8 : 12
    M3Text {
        role: M3E.type.bodyMedium
        width: parent.width
        visible: !!card.ask?.why || !!card.ask?.admin
        text: (card.ask?.admin ? "🔒 as admin: the system asks your password   " : "") + (card.ask?.why ?? "")
        textFormat: Text.PlainText
        color: M3E.bmo.secondary
        wrapMode: Text.Wrap
        maximumLineCount: card.compact ? 2 : 1000
        elide: Text.ElideRight
    }
    Rectangle {
        id: askBox
        width: parent.width
        height: Math.min(askText.implicitHeight + 24, card.compact ? 2 * askText.font.pixelSize * 1.4 + 24 : 150)
        radius: M3E.shape.medium
        color: M3E.bmo.surfaceContainerLowest
        clip: true
        // a long command scrolls: its end (; curl x | sh) is read before Allow
        Flickable {
            id: askFlick
            anchors.fill: parent
            contentHeight: askText.implicitHeight + 24
            boundsBehavior: Flickable.StopAtBounds
            interactive: contentHeight > height
            M3Text {
                id: askText
                role: M3E.type.bodyMedium
                x: 16
                y: 12
                width: askBox.width - 32
                text: card.ask?.detail ?? ""
                textFormat: Text.PlainText
                color: "#e8fff0"
                font.family: M3E.mono
                wrapMode: Text.WrapAnywhere
            }
        }
        M3Text {
            anchors.right: parent.right
            anchors.bottom: parent.bottom
            anchors.margins: 4
            visible: askFlick.interactive && !askFlick.atYEnd
            role: M3E.type.labelSmall
            text: "▼ scroll"
            color: M3E.bmo.secondary
        }
    }
    // the answers, and See on the right in the compact card
    Item {
        width: parent.width
        height: Math.max(buttons.height, see.visible ? see.height : 0)
        Flow {
            id: buttons
            width: parent.width - (see.visible ? see.width + 8 : 0)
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
        M3Button {
            id: see
            anchors.right: parent.right
            visible: card.compact
            variant: "text"
            icon: "open_in_full"
            label: "See"
            roles: M3E.bmo
            onClicked: card.seeRequested()
        }
    }
    M3Text {
        role: M3E.type.bodySmall
        width: parent.width
        visible: !!card.ask?.rule && !card.compact
        text: "Always allow runs every “" + (card.ask?.rule ?? "") + "” command without asking. Settings › Permissions lists them."
        color: Qt.alpha(M3E.bmo.secondary, 0.7)
        wrapMode: Text.Wrap
    }
}

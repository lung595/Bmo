pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Widgets
import "../common"
import "entries.mjs" as Entries
import "search.mjs" as Search

// The search's results in place of the page (search.mjs): how many, then each setting as a segmented row with where
// it lives, the words it was understood by (a chip), its label and help with what matched marked. Enter or a click
// opens it. Nothing found: a ghost, the words, and Ask BMO; asked, the question as he will get it in the chat and
// the card he will show before he changes a setting himself (that tool comes later).
Column {
    id: view

    property string query
    property var results: []
    // Ask BMO was clicked: the question and the example card show
    property bool asking: false
    signal picked(string id)
    signal ask
    signal send

    readonly property string marks: '<span style="background-color:' + M3E.color.primary + '; color:' + M3E.color.onPrimary + '">'
    readonly property string strong: '<b><font color="' + M3E.color.primary + '">'

    width: parent?.width ?? 0
    spacing: 2

    M3Text {
        visible: view.results.length > 0
        bottomPadding: 8
        x: 4
        textFormat: Text.StyledText
        text: "<b>" + view.results.length + (view.results.length === 1 ? " setting" : " settings") + "</b> · Enter opens the first one"
        role: M3E.type.bodySmall
        color: M3E.color.onSurfaceVariant
    }
    Repeater {
        model: view.results
        Item {
            id: hit
            required property var modelData
            required property int index
            readonly property var entry: Entries.BY_ID[modelData.id]
            readonly property var where: Entries.section(entry.section)
            readonly property bool isFirst: index === 0
            readonly property bool isLast: index === view.results.length - 1

            width: view.width
            height: texts.height + 24
            activeFocusOnTab: true
            Keys.onReturnPressed: view.picked(modelData.id)
            Keys.onSpacePressed: view.picked(modelData.id)
            Accessible.role: Accessible.Button
            Accessible.name: entry.label + ", " + where.name

            Rectangle {
                anchors.fill: parent
                topLeftRadius: hit.isFirst ? M3E.shape.large : M3E.shape.extraSmall
                topRightRadius: topLeftRadius
                bottomLeftRadius: hit.isLast ? M3E.shape.large : M3E.shape.extraSmall
                bottomRightRadius: bottomLeftRadius
                color: M3E.layer(M3E.color.surfaceContainerHigh, M3E.color.onSurface, area.pressed ? M3E.state.pressed : hit.activeFocus ? M3E.state.focus : hover.hovered ? M3E.state.hover : 0)
            }
            DIcon {
                x: 16
                y: texts.y + 30
                name: hit.where.icon
                size: 24
                color: M3E.color.onSurfaceVariant
            }
            Column {
                id: texts
                x: 56
                y: 12
                width: parent.width - x - 56
                spacing: 2
                Row {
                    spacing: 6
                    M3Text {
                        anchors.verticalCenter: parent.verticalCenter
                        text: hit.where.name + (hit.entry.group && hit.entry.group !== hit.where.name ? "  ›  " + hit.entry.group : "")
                        role: M3E.type.labelMedium
                        color: M3E.color.onSurfaceVariant
                    }
                    Repeater {
                        model: hit.modelData.how
                        Rectangle {
                            id: how
                            required property string modelData
                            y: 1
                            width: howText.implicitWidth + 12
                            height: 18
                            radius: 6
                            color: M3E.color.tertiaryContainer
                            M3Text {
                                id: howText
                                anchors.centerIn: parent
                                text: how.modelData
                                role: M3E.type.labelSmall
                                color: M3E.color.onTertiaryContainer
                            }
                        }
                    }
                    Rectangle {
                        visible: hit.entry.soon
                        anchors.verticalCenter: parent.verticalCenter
                        width: soonText.implicitWidth + 14
                        height: 18
                        radius: 6
                        color: M3E.color.tertiaryContainer
                        M3Text {
                            id: soonText
                            anchors.centerIn: parent
                            text: "Soon"
                            role: M3E.type.labelSmall
                            emphasized: true
                            color: M3E.color.onTertiaryContainer
                        }
                    }
                }
                M3Text {
                    width: parent.width
                    textFormat: Text.RichText
                    text: Search.marked(hit.entry.label, hit.modelData.label, view.marks, "</span>")
                    role: M3E.type.titleMedium
                }
                M3Text {
                    width: parent.width
                    textFormat: Text.StyledText
                    text: Search.marked(hit.entry.help, hit.modelData.help, view.strong, "</font></b>")
                    role: M3E.type.bodyMedium
                    color: M3E.color.onSurfaceVariant
                    wrapMode: Text.Wrap
                    maximumLineCount: 2
                    elide: Text.ElideRight
                }
            }
            DIcon {
                anchors.right: parent.right
                anchors.rightMargin: 20
                anchors.verticalCenter: parent.verticalCenter
                name: hit.isFirst ? "keyboard_return" : "arrow_forward"
                size: 24
                color: M3E.color.onSurfaceVariant
            }
            HoverHandler {
                id: hover
                cursorShape: Qt.PointingHandCursor
            }
            MouseArea {
                id: area
                anchors.fill: parent
                cursorShape: Qt.PointingHandCursor
                onClicked: view.picked(hit.modelData.id)
            }
        }
    }

    // nothing found
    Column {
        visible: view.results.length === 0 && !view.asking
        width: parent.width
        topPadding: 40
        spacing: 12
        Item {
            width: parent.width
            height: 88
            DMaterialShape {
                anchors.horizontalCenter: parent.horizontalCenter
                width: 88
                height: 88
                shape: "ghostish"
                color: M3E.color.secondaryContainer
                DIcon {
                    anchors.centerIn: parent
                    name: "search_off"
                    size: 36
                    color: M3E.color.onSecondaryContainer
                }
            }
        }
        M3Text {
            width: parent.width
            horizontalAlignment: Text.AlignHCenter
            text: "No setting for “" + view.query.trim() + "”"
            role: M3E.type.titleMedium
            elide: Text.ElideMiddle
        }
        M3Text {
            width: parent.width
            horizontalAlignment: Text.AlignHCenter
            text: "Try other words, in French or English, or ask BMO: he knows his settings."
            role: M3E.type.bodyMedium
            wrapMode: Text.Wrap
            color: M3E.color.onSurfaceVariant
        }
        Item {
            width: parent.width
            height: askButton.height + 8
            M3Button {
                id: askButton
                anchors.horizontalCenter: parent.horizontalCenter
                y: 8
                variant: "filled"
                icon: "smart_toy"
                label: "Ask BMO"
                onClicked: view.ask()
            }
        }
    }

    // asked: the question as a chat bubble, the card BMO will show, what happens
    Column {
        visible: view.results.length === 0 && view.asking
        anchors.horizontalCenter: parent.horizontalCenter
        width: Math.min(parent.width, 460)
        topPadding: 12
        spacing: 12
        Rectangle {
            anchors.right: parent.right
            width: Math.min(parent.width * 0.8, question.implicitWidth + 28)
            height: question.height + 16
            topLeftRadius: 18
            topRightRadius: 18
            bottomLeftRadius: 18
            bottomRightRadius: 4
            color: M3E.color.primaryContainer
            M3Text {
                id: question
                x: 14
                y: 8
                width: parent.width - 28
                text: view.query.trim()
                role: M3E.type.bodyMedium
                wrapMode: Text.Wrap
                color: M3E.color.onPrimaryContainer
            }
        }
        Rectangle {
            width: parent.width
            height: card.height + 32
            radius: M3E.shape.large
            color: M3E.color.surfaceContainerHigh
            Column {
                id: card
                x: 16
                y: 16
                width: parent.width - 32
                spacing: 8
                Row {
                    spacing: 8
                    DIcon {
                        name: "shield"
                        filled: true
                        size: 20
                        color: M3E.color.primary
                    }
                    M3Text {
                        text: "BMO wants to change a setting"
                        role: M3E.type.titleSmall
                        emphasized: true
                    }
                }
                M3Text {
                    width: parent.width
                    textFormat: Text.StyledText
                    text: "<b>Speak replies</b>: When I dictate → <b>Always</b>"
                    role: M3E.type.bodyMedium
                    color: M3E.color.onSurfaceVariant
                }
                Row {
                    anchors.right: parent.right
                    spacing: 8
                    M3Button {
                        variant: "outlined"
                        label: "Deny"
                        enabled: false
                    }
                    M3Button {
                        variant: "tonal"
                        label: "Allow"
                        enabled: false
                    }
                }
            }
        }
        M3Text {
            width: parent.width
            text: "An example: changing his own settings is a tool BMO gets later, and a card like this one will come before each change. For now your question goes to the chat."
            role: M3E.type.bodySmall
            wrapMode: Text.Wrap
            color: M3E.color.onSurfaceVariant
        }
        M3Button {
            anchors.right: parent.right
            variant: "filled"
            icon: "send"
            label: "Open the chat with it"
            onClicked: view.send()
        }
    }
}

pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Widgets
import "dictionary.mjs" as Dictionary
import "../common"

// The voice dictionary over the chat (opened by openDictionary(): "/dico", the mic menu): the words whisper should
// know as chips, then the replacements, heard → written, the learned ones marked; × removes one. The field adds a
// word, or a replacement written "heard → written" (or ->). They live in the daemon, like Settings › Dictionary.
MenuSurface {
    id: menu

    // the daemon's dictionary: {words, rules}
    property var dictionary: ({
            "words": [],
            "rules": []
        })
    // a change for the daemon: {addWord}, {removeWord}, {addRule: {heard, written}} or {removeRule}
    signal edited(var change)
    signal closed

    function focusField() {
        field.forceActiveFocus();
    }
    // a word, or "heard → written"; anything else stays in the field to fix
    function add() {
        const change = Dictionary.entryOf(field.text);
        if (!change)
            return;
        edited(change);
        field.text = "";
    }

    width: 340
    transformOrigin: Item.BottomLeft

    MenuTitle {
        text: "Dictionary"
    }
    M3Text {
        role: M3E.type.bodySmall
        x: 12
        width: parent.width - 24
        bottomPadding: 6
        text: "Words whisper should know, and fixes for what it hears."
        wrapMode: Text.WordWrap
        color: M3E.color.onSurfaceVariant
    }
    Flickable {
        id: list
        width: parent.width
        height: Math.min(listCol.implicitHeight, 300)
        contentHeight: listCol.implicitHeight
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        Column {
            id: listCol
            width: list.width
            spacing: 4

            M3Text {
                role: M3E.type.labelMedium
                x: 12
                topPadding: 4
                text: "Words  ·  " + menu.dictionary.words.length
                color: M3E.color.onSurfaceVariant
            }
            // input chips: outlined, 32 px, small corners, × to remove
            Flow {
                x: 12
                width: parent.width - 24
                spacing: 8
                Repeater {
                    model: menu.dictionary.words
                    Rectangle {
                        id: chip
                        required property string modelData
                        width: chipRow.implicitWidth + 20
                        height: M3E.size.chip
                        radius: M3E.shape.small
                        color: "transparent"
                        border.width: 1
                        border.color: M3E.color.outlineVariant
                        Row {
                            id: chipRow
                            x: 12
                            anchors.verticalCenter: parent.verticalCenter
                            spacing: 8
                            M3Text {
                                role: M3E.type.labelLarge
                                anchors.verticalCenter: parent.verticalCenter
                                text: chip.modelData
                                color: M3E.color.onSurfaceVariant
                            }
                            DIcon {
                                anchors.verticalCenter: parent.verticalCenter
                                name: "close"
                                size: M3E.size.chipIcon
                                color: chipX.containsMouse ? M3E.color.error : M3E.color.onSurfaceVariant
                                MouseArea {
                                    id: chipX
                                    Accessible.role: Accessible.Button
                                    Accessible.name: "Remove " + chip.modelData
                                    anchors.fill: parent
                                    anchors.margins: -7
                                    hoverEnabled: true
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: menu.edited({
                                        "removeWord": chip.modelData
                                    })
                                }
                            }
                        }
                    }
                }
            }

            M3Text {
                role: M3E.type.labelMedium
                x: 12
                topPadding: 10
                text: "Replacements  ·  " + menu.dictionary.rules.length
                color: M3E.color.onSurfaceVariant
            }
            Repeater {
                model: menu.dictionary.rules
                Rectangle {
                    id: rule
                    required property var modelData
                    width: listCol.width
                    height: 44
                    radius: M3E.shape.extraSmall
                    color: ruleMouse.containsMouse ? Qt.alpha(M3E.color.onSurface, M3E.state.hover) : "transparent"
                    MouseArea {
                        id: ruleMouse
                        anchors.fill: parent
                        hoverEnabled: true
                    }
                    Row {
                        x: 12
                        width: parent.width - 24 - ruleX.width
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 8
                        M3Text {
                            role: M3E.type.bodyMedium
                            anchors.verticalCenter: parent.verticalCenter
                            width: Math.min(implicitWidth, (parent.width - learnedBadge.width) / 2 - 16)
                            text: rule.modelData.heard
                            elide: Text.ElideRight
                            color: M3E.color.onSurfaceVariant
                        }
                        DIcon {
                            anchors.verticalCenter: parent.verticalCenter
                            name: "arrow_forward"
                            size: 18
                            color: M3E.color.onSurfaceVariant
                        }
                        M3Text {
                            role: M3E.type.labelLarge
                            anchors.verticalCenter: parent.verticalCenter
                            width: Math.min(implicitWidth, (parent.width - learnedBadge.width) / 2 - 16)
                            text: rule.modelData.written
                            elide: Text.ElideRight
                        }
                        // learned from your corrections
                        Rectangle {
                            id: learnedBadge
                            anchors.verticalCenter: parent.verticalCenter
                            visible: !!rule.modelData.learned
                            width: visible ? learnedText.implicitWidth + 16 : 0
                            height: 24
                            radius: M3E.shape.small
                            color: M3E.color.secondaryContainer
                            M3Text {
                                id: learnedText
                                role: M3E.type.labelSmall
                                anchors.centerIn: parent
                                text: "learned"
                                color: M3E.color.onSecondaryContainer
                            }
                        }
                    }
                    DIcon {
                        id: ruleX
                        anchors.right: parent.right
                        anchors.rightMargin: 12
                        anchors.verticalCenter: parent.verticalCenter
                        name: "close"
                        size: 20
                        color: ruleXMouse.containsMouse ? M3E.color.error : M3E.color.onSurfaceVariant
                        MouseArea {
                            id: ruleXMouse
                            Accessible.role: Accessible.Button
                            Accessible.name: "Remove " + rule.modelData.heard
                            anchors.fill: parent
                            anchors.margins: -12
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: menu.edited({
                                "removeRule": rule.modelData.heard
                            })
                        }
                    }
                }
            }
        }
    }
    MenuRule {}
    // add: a word, or heard → written
    Rectangle {
        width: parent.width
        height: 44
        radius: M3E.shape.extraSmall
        color: field.activeFocus ? Qt.alpha(M3E.color.onSurface, M3E.state.focus) : "transparent"
        DIcon {
            id: addIcon
            anchors.left: parent.left
            anchors.leftMargin: 12
            anchors.verticalCenter: parent.verticalCenter
            name: "add"
            size: 20
            color: M3E.color.onSurfaceVariant
        }
        TextInput {
            id: field
            anchors.left: addIcon.right
            anchors.leftMargin: 12
            anchors.right: parent.right
            anchors.rightMargin: 12
            anchors.verticalCenter: parent.verticalCenter
            clip: true
            color: M3E.color.onSurface
            selectionColor: M3E.color.primary
            selectedTextColor: M3E.color.onPrimary
            font.family: M3E.font
            font.pixelSize: M3E.type.bodyMedium.size
            font.letterSpacing: M3E.type.bodyMedium.tracking
            Keys.onReturnPressed: menu.add()
            Keys.onEnterPressed: menu.add()
            Keys.onEscapePressed: menu.closed()
            Text {
                anchors.verticalCenter: parent.verticalCenter
                visible: !field.text && !field.preeditText
                text: "Add a word, or heard → written"
                color: M3E.color.onSurfaceVariant
                font: field.font
            }
        }
    }
}

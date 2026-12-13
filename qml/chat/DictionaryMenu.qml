pragma ComponentBehavior: Bound

import QtQuick
import qs.Common
import qs.DCommon.Widgets
import "dictionary.mjs" as Dictionary
import "../common"

// The voice dictionary over the chat (opened by openDictionary(): "/dico", the mic menu): the words whisper should
// know as chips, then the replacements, heard → written, the learned ones marked; × removes one. The field adds a
// word, or a replacement written "heard → written" (or ->). They live in the daemon, like Settings › Dictionary.
GlassMenu {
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
        x: 8
        width: parent.width - 16
        bottomPadding: 6
        text: "Words whisper should know, and fixes for what it hears."
        wrapMode: Text.WordWrap
        color: Theme.surfaceVariantText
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
                x: 8
                topPadding: 4
                text: "Words  ·  " + menu.dictionary.words.length
                color: Theme.surfaceVariantText
            }
            Flow {
                x: 8
                width: parent.width - 16
                spacing: 6
                Repeater {
                    model: menu.dictionary.words
                    Rectangle {
                        id: chip
                        required property string modelData
                        width: chipRow.implicitWidth + 18
                        height: 28
                        radius: 14
                        color: Theme.surfaceContainerHighest
                        Row {
                            id: chipRow
                            x: 12
                            anchors.verticalCenter: parent.verticalCenter
                            spacing: 4
                            M3Text {
                                role: M3E.type.labelMedium
                                anchors.verticalCenter: parent.verticalCenter
                                text: chip.modelData
                                color: Theme.surfaceText
                            }
                            DIcon {
                                anchors.verticalCenter: parent.verticalCenter
                                name: "close"
                                size: 14
                                color: chipX.containsMouse ? Theme.error : Theme.surfaceVariantText
                                MouseArea {
                                    id: chipX
                                    anchors.fill: parent
                                    anchors.margins: -6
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
                x: 8
                topPadding: 10
                text: "Replacements  ·  " + menu.dictionary.rules.length
                color: Theme.surfaceVariantText
            }
            Repeater {
                model: menu.dictionary.rules
                Rectangle {
                    id: rule
                    required property var modelData
                    width: listCol.width
                    height: 34
                    radius: 10
                    color: ruleMouse.containsMouse ? Qt.alpha(Theme.surfaceText, 0.06) : "transparent"
                    MouseArea {
                        id: ruleMouse
                        anchors.fill: parent
                        hoverEnabled: true
                    }
                    Row {
                        x: 8
                        width: parent.width - 16 - ruleX.width
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 6
                        M3Text {
                            role: M3E.type.bodyMedium
                            anchors.verticalCenter: parent.verticalCenter
                            width: Math.min(implicitWidth, (parent.width - learnedBadge.width) / 2 - 16)
                            text: rule.modelData.heard
                            elide: Text.ElideRight
                            color: Theme.surfaceVariantText
                        }
                        DIcon {
                            anchors.verticalCenter: parent.verticalCenter
                            name: "arrow_forward"
                            size: 14
                            color: Theme.surfaceVariantText
                        }
                        M3Text {
                            role: M3E.type.labelLarge
                            anchors.verticalCenter: parent.verticalCenter
                            width: Math.min(implicitWidth, (parent.width - learnedBadge.width) / 2 - 16)
                            text: rule.modelData.written
                            elide: Text.ElideRight
                            color: Theme.surfaceText
                        }
                        // learned from your corrections
                        Rectangle {
                            id: learnedBadge
                            anchors.verticalCenter: parent.verticalCenter
                            visible: !!rule.modelData.learned
                            width: visible ? learnedText.implicitWidth + 12 : 0
                            height: 18
                            radius: 9
                            color: Qt.alpha(Theme.primary, 0.16)
                            M3Text {
                                id: learnedText
                                role: M3E.type.labelSmall
                                anchors.centerIn: parent
                                text: "learned"
                                color: Theme.primary
                            }
                        }
                    }
                    DIcon {
                        id: ruleX
                        anchors.right: parent.right
                        anchors.rightMargin: 10
                        anchors.verticalCenter: parent.verticalCenter
                        name: "close"
                        size: 16
                        color: ruleXMouse.containsMouse ? Theme.error : Theme.surfaceVariantText
                        MouseArea {
                            id: ruleXMouse
                            anchors.fill: parent
                            anchors.margins: -6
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
        height: 40
        radius: 10
        color: field.activeFocus ? Qt.alpha(Theme.surfaceText, 0.06) : "transparent"
        DIcon {
            id: addIcon
            anchors.left: parent.left
            anchors.leftMargin: 12
            anchors.verticalCenter: parent.verticalCenter
            name: "add"
            size: 18
            color: Theme.surfaceVariantText
        }
        TextInput {
            id: field
            anchors.left: addIcon.right
            anchors.leftMargin: 10
            anchors.right: parent.right
            anchors.rightMargin: 12
            anchors.verticalCenter: parent.verticalCenter
            clip: true
            color: Theme.surfaceText
            selectionColor: Theme.primary
            selectedTextColor: Theme.onPrimary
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
                color: Theme.surfaceVariantText
                font: field.font
            }
        }
    }
}

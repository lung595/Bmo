pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Widgets
import "../common"

// Settings › Voice › Dictionary, as M3E cards: the words given to whisper (input chips), the replacements applied to
// what it hears and the ones BMO learned from your corrections, each removable. They live in the daemon
// (~/.config/heybmo/dictionary.json) through the page's BrainLink; the chat's dictionary panel shows the same.
Column {
    id: dict

    required property BrainLink link

    readonly property var manual: link.dictionary.rules.filter(r => !r.learned)
    readonly property var learned: link.dictionary.rules.filter(r => r.learned)

    function addWord() {
        if (!wordField.text.trim())
            return;
        link.editDictionary({
            "addWord": wordField.text
        });
        wordField.text = "";
    }
    function addRule() {
        if (!heardField.text.trim() || !writtenField.text.trim())
            return;
        link.editDictionary({
            "addRule": {
                "heard": heardField.text,
                "written": writtenField.text
            }
        });
        heardField.text = writtenField.text = "";
    }

    width: parent?.width ?? 0
    spacing: 8

    Card {
        settingKey: "dictWords"
        Flow {
            width: parent.width
            spacing: 8
            visible: dict.link.dictionary.words.length > 0
            Repeater {
                model: dict.link.dictionary.words
                // an input chip (m3.material.io/components/chips): the word and its remove button
                Rectangle {
                    id: chip
                    required property string modelData
                    width: chipText.implicitWidth + 16 + 32
                    height: M3E.size.chip
                    radius: M3E.shape.small
                    color: "transparent"
                    border.width: 1
                    border.color: M3E.color.outlineVariant
                    M3Text {
                        id: chipText
                        x: 12
                        anchors.verticalCenter: parent.verticalCenter
                        text: chip.modelData
                        role: M3E.type.labelLarge
                        color: M3E.color.onSurfaceVariant
                    }
                    M3Button {
                        x: parent.width - width
                        anchors.verticalCenter: parent.verticalCenter
                        variant: "standard"
                        size: "xs"
                        icon: "close"
                        Accessible.name: "Remove " + chip.modelData
                        onClicked: dict.link.editDictionary({
                            "removeWord": chip.modelData
                        })
                    }
                }
            }
        }
        Row {
            width: parent.width
            spacing: 8
            Field {
                id: wordField
                width: parent.width - addWord.width - 8
                label: "Add a word"
                onAccepted: dict.addWord()
            }
            M3Button {
                id: addWord
                anchors.verticalCenter: parent.verticalCenter
                variant: "tonal"
                icon: "add"
                label: "Add"
                enabled: wordField.text.trim() !== ""
                onClicked: dict.addWord()
            }
        }
    }
    Card {
        settingKey: "dictRules"
        Column {
            width: parent.width
            spacing: 2
            visible: dict.manual.length > 0
            Repeater {
                model: dict.manual
                RuleRow {}
            }
        }
        Row {
            width: parent.width
            spacing: 8
            Field {
                id: heardField
                width: (parent.width - addRule.width - 16) / 2
                label: "Heard"
                mono: true
                onAccepted: writtenField.forceActiveFocus()
            }
            Field {
                id: writtenField
                width: heardField.width
                label: "Written"
                mono: true
                onAccepted: dict.addRule()
            }
            M3Button {
                id: addRule
                anchors.verticalCenter: parent.verticalCenter
                variant: "tonal"
                icon: "add"
                label: "Add"
                enabled: heardField.text.trim() !== "" && writtenField.text.trim() !== ""
                onClicked: dict.addRule()
            }
        }
    }
    Card {
        settingKey: "dictLearned"
        badge: !dict.learned.length ? "" : dict.learned.length === 1 ? "1 fix" : dict.learned.length + " fixes"
        Column {
            width: parent.width
            spacing: 2
            Repeater {
                model: dict.learned
                RuleRow {}
            }
        }
        M3Text {
            visible: dict.learned.length === 0
            text: "Nothing learned yet."
            role: M3E.type.bodyMedium
            color: M3E.color.onSurfaceVariant
        }
    }

    // a replacement: what whisper heard, then what you write, in the mono font; its remove button
    component RuleRow: Rectangle {
        id: rule
        required property var modelData
        required property int index
        width: parent?.width ?? 0
        height: 52
        topLeftRadius: index === 0 ? M3E.shape.medium : M3E.shape.extraSmall
        topRightRadius: topLeftRadius
        bottomLeftRadius: index === (rule.modelData.learned ? dict.learned : dict.manual).length - 1 ? M3E.shape.medium : M3E.shape.extraSmall
        bottomRightRadius: bottomLeftRadius
        color: M3E.color.surfaceContainerHighest
        Row {
            x: 16
            anchors.verticalCenter: parent.verticalCenter
            spacing: 10
            M3Text {
                text: rule.modelData.heard
                font.family: M3E.mono
                role: M3E.type.bodyLarge
            }
            DIcon {
                anchors.verticalCenter: parent.verticalCenter
                name: "arrow_forward"
                size: 16
                color: M3E.color.onSurfaceVariant
            }
            M3Text {
                text: rule.modelData.written
                font.family: M3E.mono
                role: M3E.type.bodyLarge
            }
        }
        M3Button {
            anchors.right: parent.right
            anchors.rightMargin: 8
            anchors.verticalCenter: parent.verticalCenter
            variant: "standard"
            icon: "close"
            Accessible.name: "Remove " + rule.modelData.heard
            onClicked: dict.link.editDictionary({
                "removeRule": rule.modelData.heard
            })
        }
    }
}

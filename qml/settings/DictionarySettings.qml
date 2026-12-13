pragma ComponentBehavior: Bound

import QtQuick
import qs.Common
import qs.DCommon.Widgets
import "../common"

// Settings › Dictionary: the words whisper should know when you dictate, the replacements applied to what it hears,
// and the ones BMO learned from your corrections, each removable. They live in the daemon
// (~/.config/heybmo/dictionary.json); the chat's dictionary panel shows the same.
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
    spacing: Theme.spacingL

    Column {
        width: parent.width
        spacing: Theme.spacingXS
        StyledText {
            text: "Dictionary"
            font.pixelSize: Theme.fontSizeLarge
            font.weight: Theme.fontWeightMedium
            color: Theme.surfaceText
        }
        StyledText {
            width: parent.width
            wrapMode: Text.WordWrap
            text: "Words whisper should know when you dictate, and fixes for what it hears, made before the text reaches the field. They stay on this PC (~/.config/heybmo/dictionary.json, readable only by you) and never go to the model."
            font.pixelSize: Theme.fontSizeSmall
            color: Theme.surfaceVariantText
        }
    }

    Rectangle {
        width: parent.width
        height: body.implicitHeight + 2 * Theme.spacingL
        radius: M3E.shape.extraLarge
        color: Theme.surfaceContainer

        Column {
            id: body
            x: Theme.spacingL
            y: Theme.spacingL
            width: parent.width - 2 * Theme.spacingL
            spacing: Theme.spacingL

            // the words
            Column {
                width: parent.width
                spacing: Theme.spacingS
                StyledText {
                    text: "Words"
                    font.pixelSize: Theme.fontSizeMedium
                    font.weight: Theme.fontWeightMedium
                    color: Theme.surfaceText
                }
                StyledText {
                    width: parent.width
                    wrapMode: Text.WordWrap
                    text: "Names and words given to whisper as a hint before each dictation. When there are too many for it, the most used and the newest are given."
                    font.pixelSize: Theme.fontSizeSmall
                    color: Theme.surfaceVariantText
                }
                Flow {
                    width: parent.width
                    spacing: Theme.spacingS
                    Repeater {
                        model: dict.link.dictionary.words
                        Rectangle {
                            id: chip
                            required property string modelData
                            width: chipText.implicitWidth + chipX.width + Theme.spacingM + Theme.spacingXS
                            height: 36
                            radius: 18
                            color: Theme.surfaceContainerHigh
                            StyledText {
                                id: chipText
                                x: Theme.spacingM
                                anchors.verticalCenter: parent.verticalCenter
                                text: chip.modelData
                                color: Theme.surfaceText
                                font.pixelSize: Theme.fontSizeMedium
                            }
                            DIconButton {
                                id: chipX
                                anchors.right: parent.right
                                anchors.verticalCenter: parent.verticalCenter
                                iconName: "close"
                                tooltipText: "Remove"
                                onClicked: dict.link.editDictionary({
                                    "removeWord": chip.modelData
                                })
                            }
                        }
                    }
                }
                Row {
                    width: parent.width
                    spacing: Theme.spacingS
                    DTextField {
                        id: wordField
                        width: parent.width - addWordButton.width - parent.spacing
                        outlined: true
                        labelText: "Add a word"
                        placeholderText: "Fedora"
                        onAccepted: dict.addWord()
                    }
                    DButton {
                        id: addWordButton
                        anchors.verticalCenter: wordField.verticalCenter
                        text: "Add"
                        iconName: "add"
                        enabled: wordField.text.trim().length > 0
                        onClicked: dict.addWord()
                    }
                }
            }

            Rectangle {
                width: parent.width
                height: 1
                color: Theme.outlineVariant
            }

            // the replacements
            Column {
                width: parent.width
                spacing: Theme.spacingS
                StyledText {
                    text: "Replacements"
                    font.pixelSize: Theme.fontSizeMedium
                    font.weight: Theme.fontWeightMedium
                    color: Theme.surfaceText
                }
                StyledText {
                    width: parent.width
                    wrapMode: Text.WordWrap
                    text: "What whisper heard becomes what you write: whole words or short phrases, in any case. Accents count, so \"pet\" never touches \"pète\"."
                    font.pixelSize: Theme.fontSizeSmall
                    color: Theme.surfaceVariantText
                }
                Repeater {
                    model: dict.manual
                    RuleRow {
                        link: dict.link
                    }
                }
                Row {
                    width: parent.width
                    spacing: Theme.spacingS
                    DTextField {
                        id: heardField
                        width: (parent.width - addRuleButton.width - 2 * parent.spacing) / 2
                        outlined: true
                        labelText: "Heard"
                        placeholderText: "quick shell"
                        onAccepted: writtenField.forceActiveFocus()
                    }
                    DTextField {
                        id: writtenField
                        width: heardField.width
                        outlined: true
                        labelText: "Written"
                        placeholderText: "Quickshell"
                        onAccepted: dict.addRule()
                    }
                    DButton {
                        id: addRuleButton
                        anchors.verticalCenter: heardField.verticalCenter
                        text: "Add"
                        iconName: "add"
                        enabled: heardField.text.trim().length > 0 && writtenField.text.trim().length > 0
                        onClicked: dict.addRule()
                    }
                }
            }

            Rectangle {
                width: parent.width
                height: 1
                color: Theme.outlineVariant
            }

            // learned from the corrections
            Column {
                width: parent.width
                spacing: Theme.spacingS
                StyledText {
                    text: "Learned"
                    font.pixelSize: Theme.fontSizeMedium
                    font.weight: Theme.fontWeightMedium
                    color: Theme.surfaceText
                }
                StyledText {
                    width: parent.width
                    wrapMode: Text.WordWrap
                    text: dict.learned.length ? "Fixes BMO learned when you corrected the same words the same way twice, in a dictated message, before sending it. Remove one and it stops." : "Nothing yet. Fix the same words the same way twice in a dictated message before sending it, and the fix shows here. Long rewrites and anything that looks like a password or a key are never learned."
                    font.pixelSize: Theme.fontSizeSmall
                    color: Theme.surfaceVariantText
                }
                Repeater {
                    model: dict.learned
                    RuleRow {
                        link: dict.link
                    }
                }
            }
        }
    }

    // one replacement: heard → written, and Remove
    component RuleRow: Rectangle {
        id: row
        required property var modelData
        required property BrainLink link
        width: parent?.width ?? 0
        height: 48
        radius: M3E.shape.large
        color: Theme.surfaceContainerHigh
        DIcon {
            id: rowIcon
            x: Theme.spacingL
            anchors.verticalCenter: parent.verticalCenter
            name: row.modelData.learned ? "auto_fix_high" : "swap_horiz"
            size: 20
            color: Theme.primary
        }
        StyledText {
            anchors.left: rowIcon.right
            anchors.leftMargin: Theme.spacingM
            anchors.right: rowX.left
            anchors.rightMargin: Theme.spacingS
            anchors.verticalCenter: parent.verticalCenter
            text: row.modelData.heard + "  →  " + row.modelData.written
            elide: Text.ElideRight
            color: Theme.surfaceText
            font.pixelSize: Theme.fontSizeMedium
        }
        DIconButton {
            id: rowX
            anchors.right: parent.right
            anchors.rightMargin: Theme.spacingXS
            anchors.verticalCenter: parent.verticalCenter
            iconName: "close"
            tooltipText: "Remove"
            onClicked: row.link.editDictionary({
                "removeRule": row.modelData.heard
            })
        }
    }
}

pragma ComponentBehavior: Bound

import QtQuick
import qs.Common
import qs.DCommon.Widgets
import qs.Widgets

// Settings › Approvals: what BMO may do without a card. The trust level, the System (read) category (system_info)
// and the kinds of commands always allowed from a card. They live in the daemon (~/.config/heybmo/approvals.json),
// which the PC tools read at every call. Admin and private places always ask, whatever is set here.
Column {
    id: approvals

    required property BrainLink link

    readonly property var levels: ["ask", "readonly", "all"]
    readonly property var levelNames: ["Always ask", "Read-only automatic", "Everything except admin"]
    readonly property var levelTexts: ["Every command and every file read waits for your yes on a card.", "Commands that only read (date, ls, df, journalctl, git status, systemctl status…) and ordinary files run at once. Anything that can change something shows a card.", "Everything runs at once but admin commands, private places and deleting your home folder. Use with care."]
    readonly property var access: ["off", "ask", "allowed"]
    readonly property int levelIndex: Math.max(0, levels.indexOf(link.trustLevel))

    width: parent?.width ?? 0
    spacing: Theme.spacingL

    Column {
        width: parent.width
        spacing: Theme.spacingXS
        StyledText {
            text: "Approvals"
            font.pixelSize: Theme.fontSizeLarge
            font.weight: Theme.fontWeightMedium
            color: Theme.surfaceText
        }
        StyledText {
            width: parent.width
            wrapMode: Text.WordWrap
            text: "What BMO may do on this PC without asking. Every command still shows in the chat with its output. Admin commands always ask, and the system asks your password; private places (SSH and GPG keys, keyrings, browser profiles, .env files…) always ask too. Secrets in what BMO reads reach him masked."
            font.pixelSize: Theme.fontSizeSmall
            color: Theme.surfaceVariantText
        }
    }

    Rectangle {
        width: parent.width
        height: body.implicitHeight + 2 * Theme.spacingL
        radius: Theme.cornerRadiusXL
        color: Theme.surfaceContainer

        Column {
            id: body
            x: Theme.spacingL
            y: Theme.spacingL
            width: parent.width - 2 * Theme.spacingL
            spacing: Theme.spacingL

            // the trust level
            Column {
                width: parent.width
                spacing: Theme.spacingS
                StyledText {
                    text: "Trust level"
                    font.pixelSize: Theme.fontSizeMedium
                    font.weight: Theme.fontWeightMedium
                    color: Theme.surfaceText
                }
                DButtonGroup {
                    arrowKeysSelect: false
                    // capped only when it does not fit: a cap splits the width evenly and cuts the longest label
                    maximumWidth: naturalWidth > body.width ? body.width : -1
                    model: approvals.levelNames
                    currentIndex: approvals.levelIndex
                    onSelectionChanged: (index, selected) => {
                        if (selected)
                            approvals.link.setTrust({
                                "level": approvals.levels[index]
                            });
                    }
                }
                StyledText {
                    width: parent.width
                    wrapMode: Text.WordWrap
                    text: approvals.levelTexts[approvals.levelIndex]
                    font.pixelSize: Theme.fontSizeSmall
                    color: approvals.levelIndex === 2 ? Theme.error : Theme.surfaceVariantText
                }
            }

            Rectangle {
                width: parent.width
                height: 1
                color: Theme.outlineVariant
            }

            // the System (read) category
            Row {
                width: parent.width
                spacing: Theme.spacingM
                Column {
                    width: parent.width - accessGroup.width - Theme.spacingM
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: Theme.spacingXS
                    StyledText {
                        text: "System info"
                        font.pixelSize: Theme.fontSizeMedium
                        font.weight: Theme.fontWeightMedium
                        color: Theme.surfaceText
                    }
                    StyledText {
                        width: parent.width
                        wrapMode: Text.WordWrap
                        text: "Temperatures, memory, disks, battery, load, heaviest apps, Fedora version, pending updates, GPU and network, read without a command."
                        font.pixelSize: Theme.fontSizeSmall
                        color: Theme.surfaceVariantText
                    }
                }
                DButtonGroup {
                    id: accessGroup
                    anchors.verticalCenter: parent.verticalCenter
                    size: "small"
                    arrowKeysSelect: false
                    model: ["Off", "Ask", "Allowed"]
                    currentIndex: approvals.access.indexOf(approvals.link.systemRead)
                    onSelectionChanged: (index, selected) => {
                        if (selected)
                            approvals.link.setTrust({
                                "systemRead": approvals.access[index]
                            });
                    }
                }
            }

            Rectangle {
                width: parent.width
                height: 1
                color: Theme.outlineVariant
            }

            // the kinds always allowed from a card
            Column {
                width: parent.width
                spacing: Theme.spacingS
                StyledText {
                    text: "Always allowed"
                    font.pixelSize: Theme.fontSizeMedium
                    font.weight: Theme.fontWeightMedium
                    color: Theme.surfaceText
                }
                StyledText {
                    width: parent.width
                    wrapMode: Text.WordWrap
                    text: approvals.link.allowed.length ? (approvals.link.trustLevel === "ask" ? "Kept, but Always ask is on: they ask too." : "These commands run without a card, unless they reach a private place.") : "Nothing yet. Choose Always allow on a card and its command shows here."
                    font.pixelSize: Theme.fontSizeSmall
                    color: Theme.surfaceVariantText
                }
                Repeater {
                    model: approvals.link.allowed
                    Rectangle {
                        id: entry
                        required property string modelData
                        width: body.width
                        height: 48
                        radius: Theme.cornerRadiusL
                        color: Theme.surfaceContainerHigh
                        DIcon {
                            id: entryIcon
                            x: Theme.spacingL
                            anchors.verticalCenter: parent.verticalCenter
                            name: "terminal"
                            size: 20
                            color: Theme.primary
                        }
                        StyledText {
                            anchors.left: entryIcon.right
                            anchors.leftMargin: Theme.spacingM
                            anchors.right: removeButton.left
                            anchors.rightMargin: Theme.spacingS
                            anchors.verticalCenter: parent.verticalCenter
                            text: entry.modelData
                            elide: Text.ElideRight
                            color: Theme.surfaceText
                            font.family: "monospace"
                            font.pixelSize: Theme.fontSizeMedium
                        }
                        DIconButton {
                            id: removeButton
                            anchors.right: parent.right
                            anchors.rightMargin: Theme.spacingXS
                            anchors.verticalCenter: parent.verticalCenter
                            iconName: "close"
                            tooltipText: "Remove: ask again"
                            onClicked: approvals.link.setTrust({
                                "forget": entry.modelData
                            })
                        }
                    }
                }
            }
        }
    }
}

pragma ComponentBehavior: Bound

import QtQuick
import qs.Common
import qs.DCommon.Widgets
import "../common/models.mjs" as Models

// The models pinned in Settings › Model, grouped by provider, the one in use checked; a model that cannot use
// the PC tools says so. The last row opens the settings to browse and pin more.
GlassMenu {
    id: menu

    required property Client client
    signal picked(string provider, string id)
    signal settingsRequested

    readonly property var grouped: Models.groups(client.models, client.providers)

    MenuTitle {
        text: "Model"
    }
    Flickable {
        id: list
        width: parent.width
        height: Math.min(listCol.implicitHeight, 372)
        contentHeight: listCol.implicitHeight
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        Column {
            id: listCol
            width: list.width
            spacing: 2
            Repeater {
                model: menu.grouped
                Column {
                    id: group
                    required property var modelData
                    required property int index
                    width: listCol.width
                    spacing: 2
                    // the provider: its name, and a word when it is not set up
                    Item {
                        width: parent.width
                        height: group.index === 0 ? 24 : 32
                        Text {
                            anchors.left: parent.left
                            anchors.leftMargin: 12
                            anchors.bottom: parent.bottom
                            anchors.bottomMargin: 4
                            text: group.modelData.name + (group.modelData.ready ? "" : "  ·  not set up")
                            color: Theme.surfaceVariantText
                            font.pixelSize: 11
                            font.weight: Font.DemiBold
                            font.letterSpacing: 0.4
                        }
                    }
                    Repeater {
                        model: group.modelData.models
                        Rectangle {
                            id: row
                            required property var modelData
                            readonly property bool here: modelData.provider === menu.client.provider && modelData.id === menu.client.model
                            readonly property bool handless: modelData.tools === false
                            width: group.width
                            height: 48
                            radius: 10
                            color: rowMouse.containsMouse ? Qt.alpha(Theme.surfaceText, 0.06) : "transparent"
                            Rectangle {
                                id: mBadge
                                anchors.left: parent.left
                                anchors.leftMargin: 8
                                anchors.verticalCenter: parent.verticalCenter
                                width: 32
                                height: 32
                                radius: 16
                                color: row.here ? Theme.primary : Theme.surfaceContainerHighest
                                DIcon {
                                    anchors.centerIn: parent
                                    name: row.modelData.provider === "ollama" || row.modelData.provider === "lmstudio" || row.modelData.provider === "custom" ? "computer" : /opus/i.test(row.modelData.name) ? "neurology" : /haiku|mini|flash/i.test(row.modelData.name) ? "bolt" : "auto_awesome"
                                    size: 16
                                    color: row.here ? Theme.onPrimary : Theme.surfaceVariantText
                                }
                            }
                            Column {
                                anchors.left: mBadge.right
                                anchors.leftMargin: 12
                                anchors.right: noTools.visible ? noTools.left : mCheck.left
                                anchors.rightMargin: 8
                                anchors.verticalCenter: parent.verticalCenter
                                spacing: 1
                                Text {
                                    width: parent.width
                                    text: row.modelData.name
                                    elide: Text.ElideRight
                                    color: Theme.surfaceText
                                    font.pixelSize: 13
                                    font.weight: row.here ? Font.DemiBold : Font.Medium
                                }
                                Text {
                                    width: parent.width
                                    visible: text !== ""
                                    text: Models.facts(row.modelData)
                                    elide: Text.ElideRight
                                    color: row.here ? Theme.primary : Theme.surfaceVariantText
                                    font.pixelSize: 11
                                }
                            }
                            // no PC control with this one
                            Rectangle {
                                id: noTools
                                visible: row.handless
                                anchors.right: mCheck.left
                                anchors.rightMargin: 6
                                anchors.verticalCenter: parent.verticalCenter
                                width: noToolsText.implicitWidth + 12
                                height: 20
                                radius: 10
                                color: Theme.surfaceContainerHighest
                                Text {
                                    id: noToolsText
                                    anchors.centerIn: parent
                                    text: "no tools"
                                    color: Theme.surfaceVariantText
                                    font.pixelSize: 10
                                    font.weight: Font.DemiBold
                                }
                            }
                            DIcon {
                                id: mCheck
                                anchors.right: parent.right
                                anchors.rightMargin: 8
                                anchors.verticalCenter: parent.verticalCenter
                                name: "check"
                                size: 18
                                color: Theme.primary
                                opacity: row.here ? 1 : 0
                            }
                            MouseArea {
                                id: rowMouse
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: menu.picked(row.modelData.provider, row.modelData.id)
                            }
                        }
                    }
                }
            }
        }
    }
    MenuRule {}
    Rectangle {
        id: more
        width: parent.width
        height: 40
        radius: 10
        color: moreMouse.containsMouse ? Qt.alpha(Theme.surfaceText, 0.06) : "transparent"
        DIcon {
            id: moreIcon
            anchors.left: parent.left
            anchors.leftMargin: 16
            anchors.verticalCenter: parent.verticalCenter
            name: "tune"
            size: 18
            color: Theme.surfaceVariantText
        }
        Text {
            anchors.left: moreIcon.right
            anchors.leftMargin: 16
            anchors.verticalCenter: parent.verticalCenter
            text: "More models and providers…"
            color: Theme.surfaceText
            font.pixelSize: 13
        }
        MouseArea {
            id: moreMouse
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: menu.settingsRequested()
        }
    }
}

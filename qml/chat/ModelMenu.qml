pragma ComponentBehavior: Bound

import QtQuick
import qs.Common
import qs.DCommon.Widgets

// The models: Claude's, then what else was found on the PC (not wired yet)
GlassMenu {
    id: menu

    required property Client client
    signal picked(string id)

    MenuTitle {
        text: "Model"
    }
    Repeater {
        model: menu.client.models.concat(menu.client.others)
        Rectangle {
            id: row
            required property var modelData
            readonly property bool here: modelData.id === menu.client.model
            readonly property bool soon: !!modelData.soon
            width: parent.width
            height: 48
            radius: 10
            color: rowMouse.containsMouse && !soon ? Qt.alpha(Theme.surfaceText, 0.06) : "transparent"
            opacity: soon ? 0.45 : 1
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
                    name: row.soon ? "schedule" : /opus/i.test(row.modelData.name) ? "neurology" : /haiku/i.test(row.modelData.name) ? "bolt" : "auto_awesome"
                    size: 16
                    color: row.here ? Theme.onPrimary : Theme.surfaceVariantText
                }
            }
            Column {
                anchors.left: mBadge.right
                anchors.leftMargin: 12
                anchors.right: mCheck.left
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
                    text: row.soon ? "Soon" : row.modelData.about ?? ""
                    elide: Text.ElideRight
                    color: row.here ? Theme.primary : Theme.surfaceVariantText
                    font.pixelSize: 11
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
                enabled: !row.soon
                cursorShape: Qt.PointingHandCursor
                onClicked: menu.picked(row.modelData.id)
            }
        }
    }
}

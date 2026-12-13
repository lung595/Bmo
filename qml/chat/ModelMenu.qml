pragma ComponentBehavior: Bound

import QtQuick
import "../common/models.mjs" as Models
import "../common"

// The models pinned in Settings › Model, grouped by provider, the one in use checked; a model that cannot use
// the PC tools says so. The last row opens the settings to browse and pin more.
MenuSurface {
    id: menu

    required property Client client
    signal picked(string provider, string id)
    signal settingsRequested

    readonly property var grouped: Models.groups(client.models, client.providers)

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
                        M3Text {
                            role: M3E.type.labelMedium
                            anchors.left: parent.left
                            anchors.leftMargin: 12
                            anchors.bottom: parent.bottom
                            anchors.bottomMargin: 4
                            text: group.modelData.name + (group.modelData.ready ? "" : "  ·  not set up")
                            color: M3E.color.onSurfaceVariant
                        }
                    }
                    Repeater {
                        model: group.modelData.models
                        MenuItem {
                            id: row
                            required property var modelData
                            readonly property bool here: modelData.provider === menu.client.provider && modelData.id === menu.client.model
                            width: group.width
                            icon: modelData.provider === "ollama" || modelData.provider === "lmstudio" || modelData.provider === "custom" ? "computer" : /opus/i.test(modelData.name) ? "neurology" : /haiku|mini|flash/i.test(modelData.name) ? "bolt" : "auto_awesome"
                            label: modelData.name
                            supporting: Models.facts(modelData)
                            // no PC control with this one
                            badge: modelData.tools === false ? "no tools" : ""
                            selected: here
                            onClicked: menu.picked(row.modelData.provider, row.modelData.id)
                        }
                    }
                }
            }
        }
    }
    MenuRule {}
    MenuItem {
        id: more
        icon: "tune"
        label: "More models and providers…"
        onClicked: menu.settingsRequested()
    }
}

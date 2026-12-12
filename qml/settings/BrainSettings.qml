pragma ComponentBehavior: Bound

import QtQuick
import qs.Common
import qs.DCommon.Widgets
import qs.Widgets

// Settings › Brain: which provider BMO thinks with and how to reach it, its models, and the failover chain.
// Everything here lives in the daemon (BrainLink), keys in the keyring; only the provider and model in use are
// also plugin settings, so the chat follows.
Column {
    id: brain

    // saves a plugin setting (PluginSettings.saveValue)
    required property var save
    // the page's line to the daemon
    required property BrainLink daemon

    // the provider whose setup shows: the one in use until another tile is clicked
    property string shown: ""
    readonly property string shownId: shown || brain.daemon.provider
    readonly property var shownInfo: brain.daemon.providers.find(p => p.id === shownId) ?? null

    function use(provider, model) {
        save("provider", provider);
        save("model", model);
        brain.daemon.select(provider, model);
    }

    width: parent?.width ?? 0
    spacing: Theme.spacingL

    Column {
        width: parent.width
        spacing: Theme.spacingXS
        StyledText {
            text: "Brain"
            font.pixelSize: Theme.fontSizeLarge
            font.weight: Theme.fontWeightMedium
            color: Theme.surfaceText
        }
        StyledText {
            width: parent.width
            wrapMode: Text.WordWrap
            text: brain.daemon.connected ? "What BMO thinks with. Pick a provider to set it up, then a model; the chat's model menu shows the pinned ones." : "Waking BMO's daemon up…"
            font.pixelSize: Theme.fontSizeSmall
            color: Theme.surfaceVariantText
        }
    }

    // the providers as tiles: name, and what is missing or the one in use
    Flow {
        width: parent.width
        spacing: Theme.spacingS
        Repeater {
            model: brain.daemon.providers
            Rectangle {
                id: tile
                required property var modelData
                readonly property bool inUse: modelData.id === brain.daemon.provider
                readonly property bool picked: modelData.id === brain.shownId
                width: (brain.width - 3 * Theme.spacingS) / 4
                height: 72
                radius: picked ? Theme.cornerRadiusXL : Theme.cornerRadiusL
                color: picked ? Theme.primaryContainer : tileMouse.containsMouse ? Theme.surfaceContainerHighest : Theme.surfaceContainerHigh
                border.width: inUse && !picked ? 2 : 0
                border.color: Theme.primary
                Behavior on radius {
                    NumberAnimation {
                        duration: 220
                        easing.type: Easing.OutBack
                    }
                }
                Behavior on color {
                    ColorAnimation {
                        duration: 160
                    }
                }
                DIcon {
                    x: Theme.spacingM
                    y: Theme.spacingM
                    name: tile.modelData.kind === "cli" ? "terminal" : tile.modelData.kind === "local" ? "computer" : "cloud"
                    size: 20
                    color: tile.picked ? Theme.primary : Theme.surfaceVariantText
                }
                DIcon {
                    anchors.right: parent.right
                    anchors.rightMargin: Theme.spacingM
                    y: Theme.spacingM
                    visible: tile.inUse
                    name: "check_circle"
                    filled: true
                    size: 18
                    color: Theme.primary
                }
                Column {
                    x: Theme.spacingM
                    anchors.bottom: parent.bottom
                    anchors.bottomMargin: Theme.spacingS
                    width: parent.width - 2 * Theme.spacingM
                    StyledText {
                        width: parent.width
                        text: tile.modelData.name
                        elide: Text.ElideRight
                        color: Theme.surfaceText
                        font.pixelSize: Theme.fontSizeMedium
                        font.weight: Font.Medium
                    }
                    StyledText {
                        width: parent.width
                        text: tile.inUse ? "In use" : !tile.modelData.ready ? (tile.modelData.needsKey ? "No key" : "No URL") : tile.modelData.key ? "Key " + tile.modelData.key : tile.modelData.kind === "local" ? tile.modelData.url.replace(/^https?:\/\//, "") : "Ready"
                        elide: Text.ElideRight
                        color: tile.inUse ? Theme.primary : Theme.surfaceVariantText
                        font.pixelSize: Theme.fontSizeSmall
                    }
                }
                MouseArea {
                    id: tileMouse
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: brain.shown = tile.modelData.id
                }
            }
        }
    }

    // the provider's setup and models, on a surface of their own
    Rectangle {
        width: parent.width
        height: setup.implicitHeight + 2 * Theme.spacingL
        radius: Theme.cornerRadiusXL
        color: Theme.surfaceContainer
        visible: !!brain.shownInfo
        Column {
            id: setup
            x: Theme.spacingL
            y: Theme.spacingL
            width: parent.width - 2 * Theme.spacingL
            spacing: Theme.spacingL
            StyledText {
                text: brain.shownInfo?.name ?? ""
                font.pixelSize: Theme.fontSizeLarge
                font.weight: Theme.fontWeightMedium
                color: Theme.surfaceText
            }
            ProviderPanel {
                width: parent.width
                link: brain.daemon
                info: brain.shownInfo
            }
            Rectangle {
                width: parent.width
                height: 1
                color: Theme.outlineVariant
            }
            StyledText {
                text: "Models"
                font.pixelSize: Theme.fontSizeMedium
                font.weight: Theme.fontWeightMedium
                color: Theme.surfaceText
            }
            ModelBrowser {
                width: parent.width
                link: brain.daemon
                pid: brain.shownId
                onUsed: (provider, model) => brain.use(provider, model)
            }
        }
    }

    FailoverList {
        width: parent.width
        link: brain.daemon
    }
}

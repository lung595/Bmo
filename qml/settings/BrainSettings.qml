pragma ComponentBehavior: Bound

import QtQuick
import qs.Common
import qs.DCommon.Widgets
import qs.Widgets
import "../common"

// Settings › Brain: which provider BMO thinks with and how to reach it, its models, the failover chain and the
// speed (quick commands, the PC profile, the automatic model).
// Everything here lives in the daemon (BrainLink), keys in the keyring; only the provider and model in use are
// also plugin settings, so the chat follows.
Column {
    id: brain

    // the plugin's settings: the provider and model in use, so the chat follows
    required property Store store
    // the page's line to the daemon
    required property BrainLink daemon

    // the provider whose setup shows: the one in use until another tile is clicked
    property string shown: ""
    readonly property string shownId: shown || brain.daemon.provider
    readonly property var shownInfo: brain.daemon.providers.find(p => p.id === shownId) ?? null

    function use(provider, model) {
        brain.store.setModel(provider, model);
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
                height: 80
                // a selectable card: the one shown in the secondary container, its corners growing on the fast spatial spring
                radius: picked ? M3E.shape.large : M3E.shape.medium
                color: picked ? M3E.color.secondaryContainer : M3E.layer(M3E.color.surfaceContainerHigh, M3E.color.onSurface, tileMouse.pressed ? M3E.state.pressed : tileMouse.containsMouse ? M3E.state.hover : 0)
                border.width: inUse && !picked ? 2 : 0
                border.color: M3E.color.primary
                Behavior on radius {
                    NumberAnimation {
                        duration: M3E.motion.fastSpatial.duration
                        easing.type: Easing.BezierSpline
                        easing.bezierCurve: M3E.motion.fastSpatial.curve
                    }
                }
                Behavior on color {
                    ColorAnimation {
                        duration: M3E.motion.fastEffects.duration
                        easing.type: Easing.BezierSpline
                        easing.bezierCurve: M3E.motion.fastEffects.curve
                    }
                }
                DIcon {
                    x: Theme.spacingM
                    y: Theme.spacingM
                    name: tile.modelData.kind === "cli" ? "terminal" : tile.modelData.kind === "local" ? "computer" : "cloud"
                    size: 20
                    color: tile.picked ? M3E.color.onSecondaryContainer : M3E.color.onSurfaceVariant
                }
                DIcon {
                    anchors.right: parent.right
                    anchors.rightMargin: Theme.spacingM
                    y: Theme.spacingM
                    visible: tile.inUse
                    name: "check_circle"
                    filled: true
                    size: 18
                    color: M3E.color.primary
                }
                // one line each: a long name elides instead of wrapping up over the icon
                Column {
                    x: Theme.spacingM
                    anchors.bottom: parent.bottom
                    anchors.bottomMargin: Theme.spacingS
                    width: parent.width - 2 * Theme.spacingM
                    M3Text {
                        role: M3E.type.titleSmall
                        width: parent.width
                        text: tile.modelData.name
                        elide: Text.ElideRight
                        color: tile.picked ? M3E.color.onSecondaryContainer : M3E.color.onSurface
                    }
                    M3Text {
                        role: M3E.type.bodySmall
                        width: parent.width
                        text: tile.inUse ? "In use" : tile.modelData.managed ? (tile.modelData.ready ? "Ready" : "Not set up") : !tile.modelData.ready ? (tile.modelData.needsKey ? "No key" : "No URL") : tile.modelData.key ? "Key " + tile.modelData.key : tile.modelData.kind === "local" ? tile.modelData.url.replace(/^https?:\/\//, "") : "Ready"
                        elide: Text.ElideRight
                        color: tile.inUse && !tile.picked ? M3E.color.primary : tile.picked ? M3E.color.onSecondaryContainer : M3E.color.onSurfaceVariant
                    }
                }
                MouseArea {
                    id: tileMouse
                    Accessible.role: Accessible.RadioButton
                    Accessible.name: tile.modelData.name
                    Accessible.checked: tile.picked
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
        radius: M3E.shape.extraLarge
        color: M3E.color.surfaceContainer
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

    SpeedSettings {
        width: parent.width
        link: brain.daemon
    }
}

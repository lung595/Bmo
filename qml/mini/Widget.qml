pragma ComponentBehavior: Bound

import QtQuick
import qs.Common
import qs.Services
import qs.Modules.Plugins

// heyBMO as a DankBar widget (Settings › Widgets › Add widget, left or right section): BMO's screen fills the
// pill, 34 x 28 on a 28 px pill. Everything he shows is the plugin's (Plugin.qml, its Presence); a widget on two
// bars is two faces of the same BMO. Hidden bar, locked or dark screen: nothing runs.
PluginComponent {
    id: root

    readonly property var plugin: PluginService.pluginDaemonInstances[pluginId] ?? null
    // the pill's padding, as DMS's BarPill computes it: his screen covers it, edge to edge
    readonly property real pad: (barConfig?.widgetPadding ?? SettingsData.barWidgetPaddingDefault) * widgetThickness / 30
    // the bar's edge: a drop lands where the pointer is on the screen (the bar's window spans its edge)
    readonly property string edge: SettingsData.positionToSide(barConfig?.position ?? 0) || "top"
    readonly property bool unseen: !_barRevealed || SessionService.locked || IdleService.isShellLocked || IdleService.monitorsOff
    // Settings › Bar & Island › Screens: only on the screen in focus
    readonly property bool here: (plugin?.store.miniScreens ?? "all") !== "active" || !parentScreen || CompositorService.getFocusedScreenName() === parentScreen.name
    onHereChanged: here ? clearVisibilityOverride() : setVisibilityOverride(false)
    Component.onCompleted: if (!here)
        setVisibilityOverride(false)

    pluginId: "heybmo"
    pluginService: PluginService
    layerNamespacePlugin: "heybmo"
    // the pill's edges open the chat too, as a click on him does
    pillClickAction: () => root.plugin?.openFromMini()

    // no popout: hovering him only wakes him
    function triggerHoverPopout() {
    }

    component Pill: Item {
        id: pill
        required property real fullWidth
        required property real fullHeight

        implicitWidth: Math.max(1, fullWidth - 2 * root.pad)
        implicitHeight: Math.max(1, fullHeight - 2 * root.pad)

        MiniBmo {
            anchors.centerIn: parent
            width: pill.fullWidth
            height: pill.fullHeight
            plugin: root.plugin
            screen: root.parentScreen
            origin: Qt.point(root.edge === "right" ? (root.parentScreen?.width ?? 0) - Window.width : 0, root.edge === "bottom" ? (root.parentScreen?.height ?? 0) - Window.height : 0)
            shown: !root.unseen
        }
    }

    horizontalBarPill: Component {
        Pill {
            fullWidth: Math.round(root.widgetThickness * 34 / 28)
            fullHeight: root.widgetThickness
        }
    }
    verticalBarPill: Component {
        Pill {
            fullWidth: root.widgetThickness
            fullHeight: Math.round(root.widgetThickness * 28 / 34)
        }
    }
}

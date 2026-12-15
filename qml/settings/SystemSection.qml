import QtQuick
import Quickshell
import "../common"
import "../install"

// Settings › System: the dependencies (the installer's own page, qml/install), the logs, and about heyBMO (its
// version, where BMO keeps things, the DMS page, the source).
Column {
    id: section

    required property Store store
    // every section gets the store and the daemon's line (SettingsPage.load)
    required property BrainLink link
    // false on the DMS page itself
    property bool dmsLink: true

    readonly property string version: store.pluginService?.availablePlugins?.[store.pluginId]?.version ?? ""

    width: parent?.width ?? 0
    spacing: 24

    Group {
        title: "Dependencies"
        Dependencies {
            engine: section.store.voiceEngine
        }
    }
    Group {
        title: "Logs"
        SettingRow {
            settingKey: "logs"
        }
    }
    Group {
        title: "About"
        SettingRow {
            settingKey: "about"
            help: "heyBMO" + (section.version ? " " + section.version : "") + ", MIT. BMO keeps your settings in ~/.config/heybmo and his history in ~/.local/share/heybmo, readable only by you."
            below: Row {
                spacing: 8
                M3Button {
                    visible: section.dmsLink
                    variant: "tonal"
                    size: "s"
                    icon: "settings"
                    label: "DMS page"
                    onClicked: Quickshell.execDetached(["dms", "ipc", "call", "settings", "openWith", "plugin:" + section.store.pluginId])
                }
                M3Button {
                    variant: "outlined"
                    size: "s"
                    icon: "folder_open"
                    label: "His files"
                    onClicked: Quickshell.execDetached(["xdg-open", Quickshell.env("HOME") + "/.local/share/heybmo"])
                }
            }
        }
    }
}

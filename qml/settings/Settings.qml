pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Widgets
import qs.Modals.Common
import qs.Modules.Plugins
import qs.Services
import "../common"
import "defaults.mjs" as Defaults
import "entries.mjs" as Entries

// Settings › heyBMO, the page DMS shows for the plugin: the seven sections of BMO's own settings page
// (SettingsPage.qml) in the rail's order, each under its title, from the same files and the same store, so a change
// made on one shows on the other at once (DMS's pluginDataChanged). No rail, no search and no BMO here: DMS's page
// scrolls. The source's link at its foot. Clear history asks first, then the daemon (started if needed) erases it.
PluginSettings {
    id: page

    pluginId: Defaults.PLUGIN_ID

    // a link from a section to another's row: the page scrolls to it and lights it
    function reveal(key) {
        const row = rowOf(page, key);
        if (!row)
            return;
        page.ensureItemVisible(row);
        row.light();
    }
    function rowOf(item, key) {
        if (item.settingKey === key && item.light)
            return item;
        for (const child of item.children) {
            const found = rowOf(child, key);
            if (found)
                return found;
        }
        return null;
    }
    function askClear() {
        confirmLoader.active = true;
        (confirmLoader.item as ConfirmModal)?.showWithOptions({
            "title": "Clear history?",
            "message": "Every exchange with BMO is erased from this PC, with every copy of it (Claude's own transcripts of his conversations, the pictures you pasted), and his next message starts a new conversation. What he remembers of you stays. This cannot be undone.",
            "confirmText": "Clear",
            "danger": true,
            "onConfirm": () => clearer.running = true
        });
    }

    Store {
        id: prefs
        pluginService: page.pluginService
    }
    // the page's line to the daemon: the brains, the dictionary and the approvals live there
    BrainLink {
        id: daemonLink
    }
    Clearing {
        id: clearer
        onDone: ok => ok ? ToastService.showInfo("BMO's history is cleared") : ToastService.showError("BMO's history was not cleared")
    }

    Column {
        width: parent?.width ?? 0
        spacing: 24
        Repeater {
            model: Entries.SECTIONS
            Column {
                id: block
                required property var modelData
                width: parent.width
                spacing: 16
                // its title, as the page's header has it: its M3E shape and icon, its name and help
                Row {
                    readonly property string sectionId: block.modelData.id
                    topPadding: 16
                    spacing: 16
                    DMaterialShape {
                        width: 44
                        height: 44
                        shape: block.modelData.shape
                        color: M3E.color.primaryContainer
                        DIcon {
                            anchors.centerIn: parent
                            name: block.modelData.icon
                            size: 24
                            filled: true
                            color: M3E.color.onPrimaryContainer
                        }
                    }
                    Column {
                        anchors.verticalCenter: parent.verticalCenter
                        M3Text {
                            text: block.modelData.name
                            role: M3E.type.headlineSmall
                            emphasized: true
                        }
                        M3Text {
                            text: block.modelData.help
                            role: M3E.type.bodySmall
                            color: M3E.color.onSurfaceVariant
                        }
                    }
                }
                // the section, by its file as on BMO's page; System without its link to this very page
                Loader {
                    id: body
                    width: parent.width
                    Component.onCompleted: {
                        const id = block.modelData.id;
                        const props = {
                            "store": prefs,
                            "link": daemonLink
                        };
                        if (id === "system")
                            props.dmsLink = false;
                        setSource(Qt.resolvedUrl(id.charAt(0).toUpperCase() + id.slice(1) + "Section.qml"), props);
                    }
                    onLoaded: {
                        const general = item as GeneralSection;
                        if (general)
                            general.clearing = Qt.binding(() => clearer.running);
                    }
                }
                Connections {
                    target: body.item
                    ignoreUnknownSignals: true
                    function onGo(id, key) {
                        page.reveal(key);
                    }
                    function onClearAsked() {
                        page.askClear();
                    }
                }
            }
        }
        // the source, at the page's foot
        Item {
            width: parent.width
            height: 56
            M3Button {
                anchors.centerIn: parent
                variant: "text"
                size: "xs"
                icon: "code"
                label: Entries.REPO.replace(/^https:\/\//, "")
                Accessible.name: "heyBMO's source code on GitHub"
                onClicked: Qt.openUrlExternally(Entries.REPO)
            }
        }
    }

    Loader {
        id: confirmLoader
        active: false
        sourceComponent: ConfirmModal {}
    }
}

pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Widgets
import qs.Modals.Common
import qs.Modules.Plugins
import qs.Services
import "../common"
import "defaults.mjs" as Defaults
import "entries.mjs" as Entries
import "search.mjs" as Search

// Settings › heyBMO, the page DMS shows for the plugin, laid out as Shelf's and Sands' pages are: the search on top,
// the rail on the left (BMO's page's own, the names beside the icons; the icons alone when DMS's window is made
// narrow, each name beside it on hover or focus), one section at a time on its right, the source's link at the foot.
// The sections, their rows and the search are BMO's page's (entries.mjs, the <Id>Section.qml files, search.mjs) on
// the same store, so a change made on one shows on the other at once (DMS's pluginDataChanged). DMS's page scrolls
// and has no BMO. "/" goes to the search, Escape clears it; Enter opens the first result and lights its row. Ask BMO
// sends the words to his chat. Clear history asks first, then the daemon (started if needed) erases it.
PluginSettings {
    id: page

    pluginId: Defaults.PLUGIN_ID

    // below this width the rail keeps its icons only (DMS's settings window made small)
    readonly property int narrowBelow: 520
    // the section shown
    property string section: "general"
    readonly property alias query: search.text
    readonly property bool searching: query.trim() !== ""
    readonly property var index: Search.prepare(Entries.ENTRIES)
    readonly property var results: searching ? Search.search(index, query) : []
    readonly property var grouped: Search.group(results, Entries.BY_ID)
    readonly property var current: searching ? Entries.SEARCHING : Entries.section(section)
    // the setting the search or a link brought you to, lit once its section has loaded
    property string pending: ""

    // a section (and a row of it) from the rail, a link or the search
    function open(id, key) {
        if (!Entries.section(id))
            return;
        search.text = "";
        pending = key ?? "";
        if (id === section && body.item)
            revealer.restart();
        section = id;
    }
    function load() {
        const props = {
            "store": prefs,
            "link": daemonLink
        };
        if (section === "system")
            props.dmsLink = false;
        body.setSource(Qt.resolvedUrl(section.charAt(0).toUpperCase() + section.slice(1) + "Section.qml"), props);
    }
    onSectionChanged: load()
    Component.onCompleted: load()
    // DMS's page scrolls to the pending row, which lights
    function reveal() {
        const key = pending;
        pending = "";
        const row = key ? rowOf(body.item, key) : null;
        if (!row)
            return;
        page.ensureItemVisible(row);
        row.light();
    }
    function rowOf(item, key) {
        if (!item)
            return null;
        if (item.settingKey === key && item.light && item.visible !== false)
            return item;
        for (const child of item.children) {
            const found = rowOf(child, key);
            if (found)
                return found;
        }
        return null;
    }
    // Ask BMO: the words go to his chat (the plugin's daemon opens it)
    function askBmo(words) {
        page.pluginService?.pluginDaemonInstances?.[page.pluginId]?.askSettings(words);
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
    // the section's rows are laid out a moment after it loads: then its row can be found where it is
    Timer {
        id: revealer
        interval: 50
        onTriggered: page.reveal()
    }

    FocusScope {
        id: view
        width: parent?.width ?? 0
        implicitHeight: column.implicitHeight

        // "/" reaches the search unless a field has the keyboard (DMS keeps Ctrl+F for its own search)
        Keys.onPressed: event => {
            if (event.text === "/" && !(event.modifiers & (Qt.ControlModifier | Qt.AltModifier))) {
                search.take(true);
                event.accepted = true;
            } else if (event.key === Qt.Key_Escape && page.searching) {
                search.text = "";
                event.accepted = true;
            }
        }
        // a click on the page gives it the keys; the controls keep their own clicks
        TapHandler {
            gesturePolicy: TapHandler.ReleaseWithinBounds
            grabPermissions: PointerHandler.ApprovesTakeOverByAnything
            onTapped: view.forceActiveFocus()
        }

        Column {
            id: column
            width: parent.width
            spacing: 16

            SearchBar {
                id: search
                width: parent.width
                focus: false
                onEntered: {
                    const first = page.grouped.first;
                    if (first)
                        page.open(first.section, first.id);
                }
                onEscaped: {
                    if (text)
                        text = "";
                    else
                        view.forceActiveFocus();
                }
            }
            // the rail on the left, the section (or the results) on its right
            Item {
                width: parent.width
                height: Math.max(rail.implicitHeight, main.height)
                Rail {
                    id: rail
                    // over the section, so a narrow rail's names show above it
                    z: 1
                    titled: false
                    labels: false
                    compact: view.width < page.narrowBelow
                    current: page.searching ? "" : page.section
                    searching: page.searching
                    counts: page.grouped.counts
                    onPicked: id => page.open(id)
                }
                Column {
                    id: main
                    x: rail.width + 16
                    width: parent.width - x
                    spacing: 16
                    // the section's title, as BMO's page has it: its M3E shape and icon, its name and help
                    Row {
                        width: parent.width
                        spacing: 16
                        DMaterialShape {
                            width: 44
                            height: 44
                            shape: page.current.shape
                            color: M3E.color.primaryContainer
                            DIcon {
                                anchors.centerIn: parent
                                name: page.current.icon
                                size: 24
                                filled: true
                                color: M3E.color.onPrimaryContainer
                            }
                        }
                        Column {
                            width: parent.width - 60
                            anchors.verticalCenter: parent.verticalCenter
                            M3Text {
                                text: page.current.name
                                role: M3E.type.headlineSmall
                                emphasized: true
                            }
                            M3Text {
                                width: parent.width
                                text: page.current.help
                                role: M3E.type.bodySmall
                                wrapMode: Text.Wrap
                                color: M3E.color.onSurfaceVariant
                            }
                        }
                    }
                    Results {
                        visible: page.searching
                        query: page.query
                        results: page.results
                        onPicked: id => page.open(Entries.BY_ID[id].section, id)
                        onAsk: page.askBmo(page.query.trim())
                    }
                    // the section, by its file as on BMO's page: only the one shown is made; System without its
                    // link to this very page
                    Loader {
                        id: body
                        visible: !page.searching
                        width: parent.width
                        onLoaded: {
                            const general = item as GeneralSection;
                            if (general)
                                general.clearing = Qt.binding(() => clearer.running);
                            revealer.restart();
                        }
                    }
                    Connections {
                        target: body.item
                        ignoreUnknownSignals: true
                        function onGo(id, key) {
                            page.open(id, key);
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
                Rectangle {
                    width: parent.width
                    height: 1
                    color: M3E.color.outlineVariant
                }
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
    }

    Loader {
        id: confirmLoader
        active: false
        sourceComponent: ConfirmModal {}
    }
}

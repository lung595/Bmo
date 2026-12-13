pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Widgets
import qs.Widgets
import "../common"
import "entries.mjs" as Entries
import "reactions.mjs" as Reactions
import "search.mjs" as Search

// The settings page in BMO's window (960 × 640) and in the Island's sheet (720 × 528, `compact`), Material 3
// Expressive: the navigation rail (expanded in the window, collapsed in the Island), a one-line header with the
// section's shape morphing from the last one's (BMO sits there in the Island), the search and the close button, then
// the section or the search's results; BMO plays what you change (Stage). The DMS page (Settings.qml) shows the same
// sections from the same store. The search finds by meaning (search.mjs); Enter opens the first result, scrolls to
// its row and lights it.
FocusScope {
    id: page

    required property Store store
    property bool compact: false
    // the section shown
    property string section: "general"
    // another Dependencies component for System (null: SystemSection's own, qml/install)
    property Component dependencies: null
    // the plugin's Wardrobe, in the chat (DMS's page has none): his sweater's scene played here counts as played
    property var wardrobe: null
    readonly property alias query: search.text
    readonly property bool searching: query.trim() !== ""
    readonly property var index: Search.prepare(Entries.ENTRIES)
    readonly property var results: searching ? Search.search(index, query) : []
    readonly property var grouped: Search.group(results, Entries.BY_ID)
    readonly property var current: searching ? Entries.SEARCHING : Entries.section(section)
    // the setting the search brought you to, lit once its section has loaded
    property string pending: ""
    signal closed
    // Ask BMO: the words go to him in the chat
    signal askBmo(string question)

    // a section (and a row of it) from the rail, a link or the search
    function open(id, key) {
        if (!Entries.section(id))
            return;
        search.text = "";
        pending = key ?? "";
        if (id === section && body.item) {
            revealer.restart();
        } else {
            // another section starts at its top at once, not at the last one's scroll (or glide) until reveal()
            glide.stop();
            flick.contentY = 0;
        }
        section = id;
        content.forceActiveFocus();
    }
    function load() {
        const props = {
            "store": store,
            "link": daemonLink
        };
        if (section === "system" && dependencies)
            props.dependencies = dependencies;
        body.setSource(Qt.resolvedUrl(section.charAt(0).toUpperCase() + section.slice(1) + "Section.qml"), props);
    }
    onSectionChanged: load()
    Component.onCompleted: load()
    // the search with these words, the field taking the keyboard
    function find(text) {
        search.text = text;
        search.take(false);
    }
    function focusSearch() {
        search.take(true);
    }
    // scroll to the pending row and light it
    function reveal() {
        const key = pending;
        pending = "";
        glide.stop();
        const row = key ? rowOf(body.item, key) : null;
        if (!row) {
            flick.contentY = 0;
            return;
        }
        const y = row.mapToItem(column, 0, 0).y;
        glide.to = Math.max(0, Math.min(y - 24, flick.contentHeight - flick.height));
        glide.restart();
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

    onQueryChanged: {
        glide.stop();
        flick.contentY = 0;
    }
    Keys.onPressed: event => {
        if (event.key === Qt.Key_Slash && !search.activeFocus) {
            search.take(true);
            event.accepted = true;
        } else if (event.key === Qt.Key_Escape) {
            page.closed();
            event.accepted = true;
        }
    }

    BrainLink {
        id: daemonLink
    }
    // the section's rows are laid out a moment after it loads: then its row can be found where it is
    Timer {
        id: revealer
        interval: 50
        onTriggered: page.reveal()
    }
    Clearing {
        id: clearer
        onDone: ok => {
            if (ok)
                stage.play("history", true);
            confirm.result = ok ? "" : "BMO's history was not cleared.";
        }
    }

    Rectangle {
        anchors.fill: parent
        color: M3E.color.surfaceContainerLow
    }
    Rail {
        id: rail
        height: parent.height
        compact: page.compact
        // above BMO's seat in the window
        sectionsEnd: page.compact ? height - 8 : stage.seat.y - 8
        current: page.searching ? "" : page.section
        searching: page.searching
        counts: page.grouped.counts
        onPicked: id => page.open(id)
    }
    // the pane: the header, then the section or the results
    Rectangle {
        id: pane
        x: rail.width
        y: 8
        width: parent.width - x - 8
        height: parent.height - 16
        radius: page.compact ? 24 : M3E.shape.extraLarge
        color: M3E.color.surfaceContainer
        clip: true

        // the section's shape, morphing from the last one's; BMO sits in its place in the Island
        MorphShape {
            id: shape
            visible: !page.compact
            x: 20
            y: 20
            width: 44
            height: 44
            color: M3E.color.primaryContainer
            fromShape: "cookie4"
            toShape: page.current.shape
            onToShapeChanged: {
                morph.stop();
                progress = 0;
                morph.start();
            }
            NumberAnimation on progress {
                id: morph
                running: false
                from: 0
                to: 1
                duration: M3E.motion.defaultSpatial.duration
                easing.type: Easing.BezierSpline
                easing.bezierCurve: M3E.motion.defaultSpatial.curve
                onFinished: shape.fromShape = shape.toShape
            }
            DIcon {
                anchors.centerIn: parent
                name: page.current.icon
                size: 24
                filled: true
                color: M3E.color.onPrimaryContainer
            }
        }
        Column {
            id: title
            x: page.compact ? 76 : 76
            anchors.verticalCenter: shape.verticalCenter
            M3Text {
                text: page.current.name
                role: M3E.type.headlineSmall
                emphasized: true
            }
            M3Text {
                visible: !page.compact
                text: page.current.help
                role: M3E.type.bodySmall
                color: M3E.color.onSurfaceVariant
            }
        }
        SearchBar {
            id: search
            x: close.x - 12 - width
            anchors.verticalCenter: shape.verticalCenter
            width: Math.min(page.compact ? 374 : 406, close.x - 12 - (title.x + title.width + 24))
            onEntered: {
                const first = page.grouped.first;
                if (first)
                    page.open(first.section, first.id);
            }
            onEscaped: {
                if (text)
                    text = "";
                else
                    content.forceActiveFocus();
            }
        }
        M3Button {
            id: close
            x: parent.width - width - 12
            anchors.verticalCenter: shape.verticalCenter
            variant: "standard"
            icon: "close"
            Accessible.name: "Close the settings"
            onClicked: page.closed()
        }
        Rectangle {
            y: 83
            width: parent.width
            height: 1
            color: M3E.color.outlineVariant
            opacity: flick.contentY > 2 ? 1 : 0
            Behavior on opacity {
                NumberAnimation {
                    duration: M3E.motion.fastEffects.duration
                }
            }
        }

        FocusScope {
            id: content
            y: 84
            width: parent.width
            height: parent.height - y - foot.height
            activeFocusOnTab: false
            Flickable {
                id: flick
                anchors.fill: parent
                contentHeight: column.height + 24
                boundsBehavior: Flickable.StopAtBounds
                clip: true
                // the search takes you to a row: the page glides there
                NumberAnimation on contentY {
                    id: glide
                    running: false
                    duration: M3E.motion.slowSpatial.duration
                    easing.type: Easing.BezierSpline
                    easing.bezierCurve: M3E.easing.emphasizedDecelerate
                }
                Column {
                    id: column
                    x: 20
                    width: flick.width - 40
                    spacing: 24
                    Results {
                        visible: page.searching
                        query: page.query
                        results: page.results
                        onPicked: id => page.open(Entries.BY_ID[id].section, id)
                        onAsk: page.askBmo(page.query.trim())
                    }
                    // the section, by its file: only the one shown is made (Brain's and Permissions' need the shell)
                    Loader {
                        id: body
                        visible: !page.searching
                        width: parent.width
                        onLoaded: {
                            const section = item as GeneralSection;
                            if (section)
                                section.clearing = Qt.binding(() => clearer.running);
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
                            confirm.open = true;
                        }
                    }
                }
            }
        }
        // the source, always at the pane's foot; a hairline while the page goes on under it
        Item {
            id: foot
            anchors.bottom: parent.bottom
            width: parent.width
            height: 40
            Rectangle {
                width: parent.width
                height: 1
                color: M3E.color.outlineVariant
                opacity: flick.contentY < flick.contentHeight - flick.height - 2 ? 1 : 0
                Behavior on opacity {
                    NumberAnimation {
                        duration: M3E.motion.fastEffects.duration
                    }
                }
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

    // BMO: at the rail's foot in the window, in the header's seat in the Island (his card pops out in the corner
    // farthest from the pointer)
    Stage {
        id: stage
        store: page.store
        link: daemonLink
        wardrobe: page.wardrobe
        docked: !page.compact
        seat: page.compact ? Qt.point(pane.x + 20, pane.y + 20) : Qt.point(14, page.height - 150 - 12)
        onPlacing: {
            const p = pointer.hovered ? pointer.point.position : null;
            const c = Reactions.farCorner(p ? {
                "x": p.x,
                "y": p.y
            } : null, {
                "w": page.width,
                // above the source's link
                "h": page.height - foot.height
            }, rail.width, {
                "w": stage.card.width,
                "h": stage.card.height
            });
            stage.corner = Qt.point(c.x, c.y);
        }
    }
    HoverHandler {
        id: pointer
    }

    // Clear history asks first, in the page (M3 dialog): what goes, what stays
    Item {
        id: confirm
        property bool open: false
        // what went wrong, else empty
        property string result: ""
        anchors.fill: parent
        visible: open
        z: 10
        Rectangle {
            anchors.fill: parent
            color: M3E.color.scrim
            opacity: 0.4
            MouseArea {
                anchors.fill: parent
                onClicked: confirm.open = false
            }
        }
        Rectangle {
            anchors.centerIn: parent
            width: Math.min(400, parent.width - 48)
            height: dialog.height + 48
            radius: M3E.shape.extraLarge
            color: M3E.color.surfaceContainerHigh
            Column {
                id: dialog
                x: 24
                y: 24
                width: parent.width - 48
                spacing: 16
                DIcon {
                    anchors.horizontalCenter: parent.horizontalCenter
                    name: "delete_sweep"
                    size: 24
                    color: M3E.color.error
                }
                M3Text {
                    width: parent.width
                    horizontalAlignment: Text.AlignHCenter
                    text: "Clear history?"
                    role: M3E.type.headlineSmall
                }
                M3Text {
                    width: parent.width
                    text: "Every exchange with BMO is erased from this PC, with every copy of it (Claude's own transcripts of his conversations, the pictures you pasted), and his next message starts a new conversation. What he remembers of you stays. This cannot be undone."
                    role: M3E.type.bodyMedium
                    wrapMode: Text.Wrap
                    color: M3E.color.onSurfaceVariant
                }
                Row {
                    anchors.right: parent.right
                    spacing: 8
                    M3Button {
                        variant: "text"
                        label: "Cancel"
                        onClicked: confirm.open = false
                    }
                    M3Button {
                        variant: "filled"
                        label: "Clear"
                        roles: Object.assign({}, M3E.color, {
                            "primary": M3E.color.error,
                            "onPrimary": M3E.color.onError
                        })
                        onClicked: {
                            confirm.open = false;
                            clearer.running = true;
                        }
                    }
                }
            }
        }
    }
}

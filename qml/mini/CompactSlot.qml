pragma ComponentBehavior: Bound

import QtQuick
import qs.Common
import qs.Services

// BMO in the closed Island, by its clock. DMS 2.1 has no plugin group in the Island's home row ("Home compact"),
// so like IslandSlot.qml he borrows a place: his face is put in the row HomeCompact lays out, before or after the
// clock group, and the Island widens by itself (HomeCompact measures its row). Every read of DMS's insides is
// checked first: a DMS that renames one leaves the Island as it is. Off in the settings: this is not loaded.
Item {
    id: slot

    required property var plugin
    // "left" or "right" of the clock; "all" screens or only the "active" one
    property string side: "left"
    property string screens: "all"
    // times a face was put in place, for the live tests
    property int settles: 0

    // the Islands, as DMS registers them: { key, host }
    readonly property var islands: {
        if (typeof IslandHostRegistry === "undefined")
            return [];
        const hosts = IslandHostRegistry.hosts ?? {};
        return Object.keys(hosts).filter(k => hosts[k]?.surface && (screens !== "active" || hosts[k]?.screen?.name === focused)).map(k => ({
                    "key": k,
                    "host": hosts[k]
                }));
    }
    function focusedName() {
        if (typeof CompositorService.getFocusedScreenName === "function")
            return CompositorService.getFocusedScreenName() || "";
        return CompositorService.getFocusedScreen?.()?.name ?? "";
    }
    // the screen in focus (read through the compositor's service, so it follows): with "active", he moves there
    readonly property string focused: screens === "active" ? focusedName() : ""

    // HomeCompact under an Island's surface, and in it the row (or the column, on a side bar) holding the clock
    function homeOf(node) {
        if (!node)
            return null;
        if (typeof node.pushMeasuredLength === "function" && node.groupIds !== undefined)
            return node;
        const kids = node.children ?? [];
        for (let i = 0; i < kids.length; i++) {
            const found = homeOf(kids[i]);
            if (found)
                return found;
        }
        return null;
    }
    function clockOf(row) {
        return (row?.children ?? []).find(c => c?.groupId === "clock") ?? null;
    }
    function rowOf(home) {
        return (home?.children ?? []).find(c => !!clockOf(c)) ?? null;
    }

    Instantiator {
        model: slot.islands

        // his place in one Island's row: the row's height, his screen centred in it
        delegate: Item {
            id: place

            required property var modelData
            readonly property var controller: modelData.host?.islandController ?? null
            property var row: null
            readonly property bool vertical: controller?.isVertical === true
            readonly property real face: Math.max(12, Math.min(28, (vertical ? row?.width : row?.height) ?? 28))
            property int tries: 0

            width: vertical ? (row?.width ?? 34) : Math.round(face * 34 / 28)
            height: vertical ? Math.round((row?.width ?? 34) * 28 / 34) : (row?.height ?? 28)

            // into the row, by the clock; again whenever the row is rebuilt or loses him. QML cannot restack an item,
            // so the groups that must follow him are moved to the row's end after him, in order (through the
            // row's parent, never out of the window). The Repeater building the groups is never moved.
            property bool moving: false
            function settle() {
                slot.settles++;
                const home = slot.homeOf(modelData.host?.surface);
                row = slot.rowOf(home);
                if (!row) {
                    if (++tries < 20)
                        again.restart();
                    return;
                }
                tries = 0;
                const groups = Array.from(row.children).filter(c => c !== place && c.groupId !== undefined && c.slotIndex !== undefined).sort((a, b) => a.slotIndex - b.slotIndex);
                const clock = groups.findIndex(g => g.groupId === "clock"), cut = clock < 0 ? groups.length : clock + (slot.side === "right" ? 1 : 0);
                const want = groups.slice(0, cut).concat([place], groups.slice(cut));
                if (place.parent !== row) {
                    moving = true;
                    place.parent = row;
                    moving = false;
                }
                const now = Array.from(row.children).filter(c => want.includes(c));
                let i = 0;
                while (i < want.length && now[i] === want[i])
                    i++;
                if (i === want.length)
                    return;
                moving = true;
                for (const c of want.slice(i)) {
                    if (c.parent === row)
                        c.parent = home;
                    c.parent = row;
                }
                moving = false;
            }
            Timer {
                id: again
                interval: 500
                onTriggered: place.settle()
            }
            Connections {
                target: place.row
                ignoreUnknownSignals: true
                function onChildrenChanged() {
                    Qt.callLater(place.settle);
                }
            }
            onParentChanged: if (!parent && !moving)
                Qt.callLater(settle)
            Component.onCompleted: settle()
            Connections {
                target: slot
                function onSideChanged() {
                    place.settle();
                }
            }

            // the Island must not open while the pointer is on him: he counts as one of its slots
            property bool hoverCounted: false
            function countHover(on) {
                if (on === hoverCounted || typeof controller?.slotHoverEntered !== "function")
                    return;
                hoverCounted = on;
                if (on)
                    controller.slotHoverEntered();
                else
                    controller.slotHoverExited();
            }
            Component.onDestruction: countHover(false)

            MiniBmo {
                anchors.centerIn: parent
                width: place.vertical ? place.width : Math.round(place.face * 34 / 28)
                height: place.vertical ? place.height : place.face
                plugin: slot.plugin
                screen: place.modelData.host?.screen ?? null
                origin: Qt.point(place.controller?.sectionOriginX ?? 0, place.controller?.sectionOriginY ?? 0)
                shown: !SessionService.locked && !IdleService.isShellLocked && !IdleService.monitorsOff && place.controller?.expanded !== true
                onHoveredChanged: place.countHover(hovered)
            }
        }
    }
}

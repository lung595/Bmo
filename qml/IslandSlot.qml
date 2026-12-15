import QtQuick
import qs.Common
import qs.Services

// The Island's power menu slot, borrowed. DMS 2.1 has no plugin face for the Island (IslandActivityService comes
// later, see ROADMAP): like Sands, Bmo lends his sheet to the power menu slot and gives the slot back once the
// Island has closed. Every internal read is checked first, so a DMS that renames one makes open() answer
// "no Island" instead of breaking.
Item {
    id: slot

    // what goes in the slot while Bmo has it
    property Component sheet
    // The Island the sheet is lent to, { content, controller }, or null, and the power menu it replaced
    property var lent: null
    property var original: null
    readonly property var controller: lent?.controller ?? null
    readonly property bool showing: !!lent && lent.controller.expanded === true && lent.controller.activeActivity === "powermenu"
    // the slot went back to the power menu
    signal returned

    // The Island of the screen named `name` if Bmo can borrow its power menu slot, or null
    function islandOf(name) {
        if (typeof IslandHostRegistry === "undefined")
            return null;
        const hosts = Object.values(IslandHostRegistry.hosts ?? {});
        for (let i = 0; i < hosts.length; i++) {
            const h = hosts[i], c = h?.islandController;
            if (name && h?.screen?.name !== name)
                continue;
            if (!["requestActivity", "requestCollapse", "markVisualsReady", "setVisualsReady", "setPowerMenuContentWidth", "setDestinationContentHeight"].every(f => typeof c?.[f] === "function") || typeof c.expanded !== "boolean" || typeof c.activeActivity !== "string" || !c.destinationState?.powermenu)
                continue;
            const content = contentOf(h.surface);
            if (content)
                return {
                    "content": content,
                    "controller": c
                };
        }
        return null;
    }
    function contentOf(node) {
        if (!node)
            return null;
        if (node.powerMenuExpandedComponent !== undefined)
            return node;
        const kids = node.children ?? [];
        for (let i = 0; i < kids.length; i++) {
            const found = contentOf(kids[i]);
            if (found)
                return found;
        }
        return null;
    }
    function focusedName() {
        if (typeof CompositorService.getFocusedScreenName === "function")
            return CompositorService.getFocusedScreenName() || "";
        return CompositorService.getFocusedScreen?.()?.name ?? "";
    }

    // Borrows the slot of the focused screen's Island (else any) and opens it: "shown", or why not. keys: the Island
    // takes the keyboard (the chat's field, talk mode's review and approval); false gives it back while it shows
    // (talk mode while BMO works or answers: your app keeps typing)
    function open(keys = true) {
        giveBackLater.stop();
        if (!lent) {
            const at = islandOf(focusedName()) ?? islandOf("");
            if (!at)
                return "no Island";
            original = at.content.powerMenuExpandedComponent;
            at.content.powerMenuExpandedComponent = sheet;
            lent = at;
        }
        const c = lent.controller;
        if (!c.requestActivity("powermenu", true, keys)) {
            giveBack();
            return "the Island is busy";
        }
        // an Island already open keeps the keyboard on a request without it: DMS has no call that gives it back
        if (!keys && typeof c.keyboardDismissRequested === "boolean")
            c.keyboardDismissRequested = false;
        return "shown";
    }
    function close() {
        if (lent && showing)
            lent.controller.requestCollapse();
        giveBackLater.restart();
    }
    function giveBack() {
        if (!lent)
            return;
        try {
            if (lent.content.powerMenuExpandedComponent === sheet)
                lent.content.powerMenuExpandedComponent = original;
        } catch (e) {} // the Island left first (screen unplugged)
        lent = null;
        original = null;
        returned();
    }

    // talk mode's sheet swapped for the chat while lent: the Island shows the new one
    onSheetChanged: if (lent)
        lent.content.powerMenuExpandedComponent = sheet

    // The Island closed or moved to something else: the slot goes back to the power menu
    Connections {
        target: slot.controller
        ignoreUnknownSignals: true
        function onExpandedChanged() {
            giveBackLater.restart();
        }
        function onActiveActivityChanged() {
            giveBackLater.restart();
        }
    }
    // Waits for the Island's closing morph, so the power menu does not flash in it
    Timer {
        id: giveBackLater
        interval: 600
        onTriggered: if (!slot.showing)
            slot.giveBack()
    }

    Component.onDestruction: {
        if (showing)
            lent.controller.requestCollapse();
        giveBack();
    }
}

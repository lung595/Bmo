import QtQuick
import Quickshell
import Quickshell.Io
import qs.Common
import qs.Services

// Bmo, instantiated once. `dms ipc call bmo toggle` (niri: Mod+Shift+B) shows
// the 3D Bmo in the Island of the focused screen.
//
// DMS 2.1 has no plugin face for the Island (IslandActivityService comes
// later, see ROADMAP): like Sands, Bmo lends its face to the power menu slot
// and gives the slot back once the Island has closed. Every internal read is
// checked first, so a DMS that renames one makes `toggle` answer "no Island".
Item {
    id: root

    property string pluginId: "bmo"
    property var pluginService: null

    // The Island the face is lent to, { content, controller }, or null
    property var lent: null
    property var original: null
    // Read again at each opening (the query skips QML's component cache), so
    // a change to the face shows without restarting DMS
    property url faceUrl: ""
    // "2d": drawn like the show; "3d": the Blender model with toon shading
    property string look: "2d"
    // The face once loaded, and a scene waiting for it
    property var faceItem: null
    property string pendingScene: ""
    // Settings › Motion: "smooth" (60 fps) or "spiderverse" (12 drawings a second)
    property string motion: pluginService ? pluginService.loadPluginData(pluginId, "motion", "smooth") : "smooth"
    readonly property real poseRate: motion === "spiderverse" ? 12 : 0

    Connections {
        target: root.pluginService
        function onPluginDataChanged(id) {
            if (id === root.pluginId)
                root.motion = root.pluginService.loadPluginData(root.pluginId, "motion", "smooth");
        }
    }

    readonly property bool showing: !!lent && lent.controller.expanded === true && lent.controller.activeActivity === "powermenu"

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
                return { "content": content, "controller": c };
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

    function show() {
        if (showing)
            return "shown";
        giveBackLater.stop();
        if (!lent) {
            faceUrl = faceFile();
            const at = islandOf(focusedName()) ?? islandOf("");
            if (!at)
                return "no Island";
            original = at.content.powerMenuExpandedComponent;
            at.content.powerMenuExpandedComponent = face;
            lent = at;
        }
        // true: the Island takes the keyboard, for the chat's field
        if (!lent.controller.requestActivity("powermenu", true, true)) {
            giveBack();
            return "the Island is busy";
        }
        return "shown";
    }
    function faceFile() {
        return Qt.resolvedUrl(look === "3d" ? "components/BmoFace.qml" : "components/BmoChat.qml") + "?v=" + Date.now();
    }
    function setLook(name) {
        if (name !== "2d" && name !== "3d")
            return "2d or 3d";
        look = name;
        if (lent)
            faceUrl = faceFile();
        return "look " + name;
    }
    function hide() {
        if (lent && showing)
            lent.controller.requestCollapse();
        giveBackLater.restart();
        return "hidden";
    }
    function giveBack() {
        if (!lent)
            return;
        try {
            if (lent.content.powerMenuExpandedComponent === face)
                lent.content.powerMenuExpandedComponent = original;
        } catch (e) {} // the Island left first (screen unplugged)
        lent = null;
        original = null;
        faceItem = null;
    }
    // Opens the Island if needed and plays a scene there (the 2D face only)
    function play(name) {
        if (look !== "2d")
            return "scenes need the 2D look";
        pendingScene = name;
        const r = show();
        if (r !== "shown")
            return r;
        if (faceItem && typeof faceItem.play === "function") {
            faceItem.play(name);
            pendingScene = "";
        }
        return "playing " + name;
    }

    Component {
        id: face
        Loader {
            // the Island calls this once it gave the sheet the keyboard
            function focusFace() {
                item?.focusFace?.();
            }
            focus: true
            source: root.faceUrl
            onLoaded: {
                item.controller = Qt.binding(() => root.lent?.controller ?? null);
                root.faceItem = item;
                if (item.poseRate !== undefined)
                    item.poseRate = Qt.binding(() => root.poseRate);
                if (item.comic !== undefined)
                    item.comic = Qt.binding(() => root.motion === "spiderverse");
                if (root.pendingScene && typeof item.play === "function") {
                    item.play(root.pendingScene);
                    root.pendingScene = "";
                }
            }
        }
    }

    // The Island closed or moved to something else: the slot goes back to the power menu
    Connections {
        target: root.lent?.controller ?? null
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
        onTriggered: if (!root.showing)
            root.giveBack()
    }

    Component.onDestruction: {
        if (showing)
            lent.controller.requestCollapse();
        giveBack();
    }

    IpcHandler {
        target: "bmo"

        // dms ipc call bmo toggle
        function toggle(): string {
            return root.showing ? root.hide() : root.show();
        }
        function show(): string {
            return root.show();
        }
        function hide(): string {
            return root.hide();
        }
        // dms ipc call bmo swap: the battery swap scene, to test it on a PC with no battery
        function swap(): string {
            return root.play("swap");
        }
        // dms ipc call bmo snap /path.png: saves the open sheet as an image (a screenshot would
        // put its own notice in the Island and push Bmo out)
        function snap(path: string): string {
            if (!root.faceItem)
                return "not open";
            root.faceItem.grabToImage(r => r.saveToFile(path));
            return "saving " + path;
        }
        // dms ipc call bmo look 2d|3d
        function look(name: string): string {
            return root.setLook(name);
        }
    }
}

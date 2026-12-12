import QtQuick
import Quickshell
import Quickshell.Io
import qs.Common
import qs.Services
import qs.Widgets
import "components/recharge.mjs" as Recharge

// Bmo, instantiated once. `dms ipc call heybmo toggle` (niri: Mod+Shift+B) shows
// the 3D Bmo in the Island of the focused screen.
//
// DMS 2.1 has no plugin face for the Island (IslandActivityService comes
// later, see ROADMAP): like Sands, Bmo lends its face to the power menu slot
// and gives the slot back once the Island has closed. Every internal read is
// checked first, so a DMS that renames one makes `toggle` answer "no Island".
Item {
    id: root

    property string pluginId: "heybmo"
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
    // Settings › Shortcut: "last" brings back the window while it is open, "island" always opens the Island
    property string shortcut: pluginService ? pluginService.loadPluginData(pluginId, "shortcut", "last") : "last"
    // Settings › Fart sound
    property bool fartSound: pluginService ? pluginService.loadPluginData(pluginId, "fartSound", false) : false
    // Settings › Dictation language and Reply language: "fr", "en" or "auto"
    property string voiceLang: pluginService ? pluginService.loadPluginData(pluginId, "voiceLang", "fr") : "fr"
    property string chatLang: pluginService ? pluginService.loadPluginData(pluginId, "chatLang", "fr") : "fr"
    // Settings › Model
    property string model: pluginService ? pluginService.loadPluginData(pluginId, "model", "claude-opus-5-5") : "claude-opus-5-5"
    // Bmo in his own window (never at the same time as the Island)
    property bool windowOpen: false
    // the exchange on screen (its time), carried from the Island to the window and back; the daemon keeps the rest
    property real selectedAt: 0
    function keepSelected(item) {
        if (item.selectedAt === undefined)
            return;
        item.selectedAt = selectedAt;
        item.selectedAtChanged.connect(() => root.selectedAt = item.selectedAt);
    }

    Connections {
        target: root.pluginService
        function onPluginDataChanged(id) {
            if (id === root.pluginId)
{
                root.motion = root.pluginService.loadPluginData(root.pluginId, "motion", "smooth");
                root.shortcut = root.pluginService.loadPluginData(root.pluginId, "shortcut", "last");
                root.fartSound = root.pluginService.loadPluginData(root.pluginId, "fartSound", false);
                root.voiceLang = root.pluginService.loadPluginData(root.pluginId, "voiceLang", "fr");
                root.chatLang = root.pluginService.loadPluginData(root.pluginId, "chatLang", "fr");
                root.model = root.pluginService.loadPluginData(root.pluginId, "model", "claude-opus-5-5");
            }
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

    // Island → window: the Island closes, the window opens with the same conversation (the daemon keeps it)
    function detach() {
        hide();
        windowOpen = true;
        return "window";
    }
    // window → Island
    function attach() {
        windowOpen = false;
        attachLater.restart();
        return "island";
    }
    Timer {
        id: attachLater
        interval: 150
        onTriggered: root.show()
    }
    // the shortcut: the open window comes to the front, else the Island opens or closes
    function toggle() {
        if (windowOpen && shortcut === "last") {
            focusWindow.running = true;
            return "window";
        }
        windowOpen = false;
        return showing ? hide() : show();
    }
    Process {
        id: focusWindow
        command: ["niri", "msg", "-j", "windows"]
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    const w = JSON.parse(text).find(w => w.title === "heyBMO" && w.pid === Quickshell.processId);
                    if (w)
                        Quickshell.execDetached(["niri", "msg", "action", "focus-window", "--id", String(w.id)]);
                } catch (e) {}
            }
        }
    }

    function show() {
        // never both: with the window open, it is the one that comes forward
        if (windowOpen) {
            focusWindow.running = true;
            return "window";
        }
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
        // after a detach, faceItem is already the window's chat
        if (!windowOpen)
            faceItem = null;
    }
    // Opens the Island if needed and plays a scene there (the 2D face only); in the window when it is open
    function play(name) {
        if (windowOpen && faceItem) {
            faceItem.play(name);
            return "playing " + name;
        }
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

    // Bmo picks his look in the chat: it is the Motion setting, so the settings page follows
    function setMotion(v) {
        if (pluginService && (v === "smooth" || v === "spiderverse"))
            pluginService.savePluginData(pluginId, "motion", v);
    }
    // The strip's language button is the Dictation language setting
    function setVoiceLang(v) {
        if (pluginService && ["fr", "en", "auto"].includes(v))
            pluginService.savePluginData(pluginId, "voiceLang", v);
    }
    // A model picked in the chat's menu becomes Settings › Model
    function setModel(v) {
        if (pluginService && v)
            pluginService.savePluginData(pluginId, "model", v);
    }

    // The charger plugged in on a low battery: Bmo swaps his batteries (the rule is in recharge.mjs)
    property var charge: null
    Component.onCompleted: charge = { "armed": true, "plugged": BatteryService.isPluggedIn }
    function chargerCheck() {
        if (!BatteryService.batteryAvailable || !charge)
            return;
        charge = Recharge.next(charge, {
            "plugged": BatteryService.isPluggedIn,
            "level": BatteryService.batteryLevel,
            "threshold": SettingsData.batteryLowThreshold,
            "dnd": SessionData.doNotDisturb,
            "fullscreen": typeof CompositorService.fullscreenToplevelOnScreen === "function" && CompositorService.fullscreenToplevelOnScreen(focusedName())
        });
        if (charge.play)
            play("swap");
    }
    Connections {
        target: BatteryService
        function onIsPluggedInChanged() {
            root.chargerCheck();
        }
        function onBatteryLevelChanged() {
            root.chargerCheck();
        }
    }

    // Now and then, while the open chat sits idle, BMO lets one go on his own: at most once an hour
    property real lastFart: Date.now()
    Timer {
        interval: 60000
        repeat: true
        running: !!root.faceItem
        onTriggered: if (Date.now() - root.lastFart > 3600000 && Math.random() < 0.05 && root.faceItem?.idle?.()) {
            root.lastFart = Date.now();
            root.faceItem.play("fart");
        }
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
                root.keepSelected(item);
                item.detachRequested?.connect(root.detach);
                item.lookRequested?.connect(root.setMotion);
                root.faceItem = item;
                if (item.poseRate !== undefined)
                    item.poseRate = Qt.binding(() => root.poseRate);
                if (item.comic !== undefined)
                    item.comic = Qt.binding(() => root.motion === "spiderverse");
                if (item.fartSound !== undefined)
                    item.fartSound = Qt.binding(() => root.fartSound);
                item.langRequested?.connect(root.setVoiceLang);
                if (item.lang !== undefined)
                    item.lang = Qt.binding(() => root.voiceLang);
                if (item.chatLang !== undefined)
                    item.chatLang = Qt.binding(() => root.chatLang);
                item.modelRequested?.connect(root.setModel);
                if (item.defaultModel !== undefined)
                    item.defaultModel = Qt.binding(() => root.model);
                if (root.pendingScene && typeof item.play === "function") {
                    item.play(root.pendingScene);
                    root.pendingScene = "";
                }
            }
        }
    }

    // The window: a regular niri window, resized and moved like any other; closing it ends it
    LazyLoader {
        active: root.windowOpen
        // DMS's own window: your transparency and blur settings apply to it
        DFloatingWindow {
            title: "heyBMO"
            implicitWidth: 720
            implicitHeight: 528
            visible: true
            onVisibleChanged: if (!visible)
                root.windowOpen = false
            Loader {
                anchors.fill: parent
                focus: true
                source: Qt.resolvedUrl("components/BmoChat.qml") + "?v=" + Date.now()
                onLoaded: {
                    item.windowed = true;
                    root.keepSelected(item);
                    item.attachRequested.connect(root.attach);
                    item.lookRequested.connect(root.setMotion);
                    root.faceItem = item;
                    if (item.poseRate !== undefined)
                        item.poseRate = Qt.binding(() => root.poseRate);
                    if (item.comic !== undefined)
                        item.comic = Qt.binding(() => root.motion === "spiderverse");
                    item.fartSound = Qt.binding(() => root.fartSound);
                    item.langRequested.connect(root.setVoiceLang);
                    item.lang = Qt.binding(() => root.voiceLang);
                    item.chatLang = Qt.binding(() => root.chatLang);
                    item.modelRequested.connect(root.setModel);
                    item.defaultModel = Qt.binding(() => root.model);
                    item.focusFace?.();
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
        target: "heybmo"

        // dms ipc call heybmo toggle
        function toggle(): string {
            return root.toggle();
        }
        // dms ipc call heybmo window: Bmo in his own window
        function window(): string {
            return root.detach();
        }
        function show(): string {
            return root.show();
        }
        function hide(): string {
            return root.hide();
        }
        // dms ipc call heybmo swap: the battery swap scene, to test it on a PC with no battery
        function swap(): string {
            return root.play("swap");
        }
        // dms ipc call heybmo fart
        function fart(): string {
            return root.play("fart");
        }
        // dms ipc call heybmo hey: the hey face (it comes by itself after a greeting, in Spider-Verse)
        function hey(): string {
            return root.play("hey");
        }
        // dms ipc call heybmo fall back|belly|side|roll|head|dizzy|sit: knocks him over, to test the falls
        function fall(kind: string): string {
            return root.play("fall:" + kind);
        }
        // dms ipc call heybmo snap /path.png: saves the open sheet as an image (a screenshot would
        // put its own notice in the Island and push Bmo out)
        function snap(path: string): string {
            if (!root.faceItem)
                return "not open";
            root.faceItem.grabToImage(r => r.saveToFile(path));
            return "saving " + path;
        }
        // dms ipc call heybmo look 2d|3d
        function look(name: string): string {
            return root.setLook(name);
        }
    }
}

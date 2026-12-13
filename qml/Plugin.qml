pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Io
import qs.Common
import qs.Services
import qs.Widgets
import "common/recharge.mjs" as Recharge
import "settings"
import "settings/entries.mjs" as Entries
import "install"

// heyBMO, the DMS daemon plugin, instantiated once. `dms ipc call heybmo toggle` (niri: Mod+Shift+B) shows
// Bmo and his chat in the Island of the focused screen (IslandSlot), or brings back his own window. It also
// plays the battery swap when the charger comes in on a low battery, and now and then a gag.
Item {
    id: root

    property string pluginId: "heybmo"
    property var pluginService: null

    // The chat, read again at each opening (the query skips QML's component cache), so a change to Chat.qml
    // shows without restarting DMS; the files it uses need `dms restart`
    property url chatUrl: ""
    // The chat once loaded (in the Island or the window), and a scene waiting for it
    property var chat: null
    property string pendingScene: ""
    // words from DMS's settings page for BMO, waiting for the chat to open
    property string pendingAsk: ""
    // Settings › Motion in Spider-Verse holds each drawing for 1/12 s
    readonly property real poseRate: settings.motion === "spiderverse" ? 12 : 0
    // Bmo in his own window (never at the same time as the Island)
    property bool windowOpen: false
    // the exchange on screen (its time, 0: the last one), carried from the Island to the window and back, and kept
    // in the plugin's state so a DMS restart or a reboot opens on it too; the daemon keeps the rest
    property real selectedAt: 0
    onPluginServiceChanged: if (pluginService)
        selectedAt = Number(pluginService.loadPluginState(pluginId, "selectedAt", 0)) || 0
    onSelectedAtChanged: pluginService?.savePluginState(pluginId, "selectedAt", selectedAt)
    readonly property bool showing: island.showing

    Store {
        id: settings
        pluginService: root.pluginService
    }

    // deleting heyBMO's folder removes what the installer downloaded (qml/install/UninstallSweep.qml)
    UninstallSweep {}

    IslandSlot {
        id: island
        sheet: islandSheet
        // after a detach, the chat is already the window's
        onReturned: if (!root.windowOpen)
            root.chat = null
    }

    function chatFile() {
        return Qt.resolvedUrl("chat/Chat.qml") + "?v=" + Date.now();
    }
    // What the Island's chat and the window's share: the settings, and the requests that change them
    function connectChat(item) {
        root.chat = item;
        item.showAt(selectedAt);
        item.selectedAtChanged.connect(() => root.selectedAt = item.selectedAt);
        item.store = settings;
        item.lookRequested.connect(settings.setMotion);
        item.langRequested.connect(settings.setVoiceLang);
        item.chatLangRequested.connect(settings.setChatLang);
        item.voiceRequested.connect(settings.setVoice);
        item.modelRequested.connect(settings.setModel);
        item.voiceToggled.connect(settings.toggleVoice);
        item.poseRate = Qt.binding(() => root.poseRate);
        item.comic = Qt.binding(() => settings.comic);
        item.danceMusic = Qt.binding(() => settings.danceMusic);
        item.thinkDance = Qt.binding(() => settings.thinkDance);
        item.onAC = Qt.binding(() => !BatteryService.batteryAvailable || BatteryService.isPluggedIn);
        item.voice = Qt.binding(() => settings.voice);
        item.voiceEngine = Qt.binding(() => settings.voiceEngine);
        item.expressiveVoice = Qt.binding(() => settings.expressiveVoice);
        item.lang = Qt.binding(() => settings.voiceLang);
        item.chatLang = Qt.binding(() => settings.chatLang);
        item.defaultProvider = Qt.binding(() => settings.provider);
        item.defaultModel = Qt.binding(() => settings.model);
    }

    // The chat in the Island: told the Island's controller, it can move to the window, and plays what waited
    function chatInIsland(item) {
        item.controller = Qt.binding(() => island.controller);
        item.shown = Qt.binding(() => island.showing);
        connectChat(item);
        item.detachRequested.connect(detach);
        if (pendingScene) {
            item.play(pendingScene);
            pendingScene = "";
        }
        if (pendingAsk) {
            item.askAboutSettings(pendingAsk);
            pendingAsk = "";
        }
    }
    // The chat in the window: it can go back to the Island, and takes the keyboard at once
    function chatInWindow(item) {
        item.windowed = true;
        item.shown = true;
        connectChat(item);
        item.attachRequested.connect(attach);
        item.focusFace();
    }
    // The Island calls this once it gave the sheet the keyboard
    function focusChat(item) {
        item?.focusFace();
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
        if (windowOpen && settings.shortcut === "last") {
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
        if (!island.lent)
            chatUrl = chatFile();
        return island.open();
    }
    function hide() {
        island.close();
        return "hidden";
    }
    // Opens the Island if needed and plays a scene there; in the window when it is open
    function play(name) {
        if (windowOpen && chat) {
            chat.play(name);
            return "playing " + name;
        }
        pendingScene = name;
        const r = show();
        if (r !== "shown")
            return r;
        if (chat) {
            chat.play(name);
            pendingScene = "";
        }
        return "playing " + name;
    }

    // DMS's settings page found nothing and asks BMO: the words go to him in the chat, the window's when it is open,
    // else the Island's (opened first; a chat not yet linked to the daemon keeps them in its field)
    function askSettings(words) {
        if (windowOpen && chat) {
            chat.askAboutSettings(words);
            focusWindow.running = true;
            return "asked";
        }
        pendingAsk = words;
        const r = show();
        if (r !== "shown")
            return r;
        if (chat) {
            chat.askAboutSettings(words);
            pendingAsk = "";
        }
        return "asked";
    }

    // The charger plugged in on a low battery: Bmo swaps his batteries (the rule is in recharge.mjs)
    property var charge: null
    Component.onCompleted: charge = {
        "armed": true,
        "plugged": BatteryService.isPluggedIn
    }
    function chargerCheck() {
        if (!BatteryService.batteryAvailable || !charge)
            return;
        charge = Recharge.next(charge, {
            "plugged": BatteryService.isPluggedIn,
            "level": BatteryService.batteryLevel,
            "threshold": SettingsData.batteryLowThreshold,
            "dnd": SessionData.doNotDisturb,
            "fullscreen": typeof CompositorService.fullscreenToplevelOnScreen === "function" && CompositorService.fullscreenToplevelOnScreen(island.focusedName())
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
        running: !!root.chat
        onTriggered: if (Date.now() - root.lastFart > 3600000 && Math.random() < 0.05 && root.chat?.idle()) {
            root.lastFart = Date.now();
            root.chat.play("fart");
        }
    }

    // The chat in the Island's slot
    Component {
        id: islandSheet
        Loader {
            // the Island calls this once it gave the sheet the keyboard
            function focusFace() {
                root.focusChat(item);
            }
            focus: true
            source: root.chatUrl
            onLoaded: root.chatInIsland(item)
        }
    }

    // The window: a regular niri window, resized and moved like any other; closing it ends it
    LazyLoader {
        active: root.windowOpen
        // DMS's own window: your transparency and blur settings apply to it
        DFloatingWindow {
            title: "heyBMO"
            // the settings' wide page needs it; the chat stretches
            implicitWidth: 960
            implicitHeight: 640
            visible: true
            onVisibleChanged: if (!visible)
                root.windowOpen = false
            Loader {
                anchors.fill: parent
                focus: true
                source: root.chatFile()
                onLoaded: root.chatInWindow(item)
            }
        }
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
        // dms ipc call heybmo island: from his window back to the Island
        function island(): string {
            return root.attach();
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
        // dms ipc call heybmo rizz: the rizz face and its line (it comes by itself now and then: daemon/src/rizz.ts)
        function rizz(): string {
            return root.play("rizz");
        }
        // dms ipc call heybmo fall back|belly|side|roll|head|dizzy|sit: knocks him over, to test the falls
        function fall(kind: string): string {
            return root.play("fall:" + kind);
        }
        // dms ipc call heybmo timeline: the open chat's timeline as JSON (for tests: steps, the one on screen,
        // where to right-click a step and where Delete exchange is once its menu is open)
        function timeline(): string {
            return root.chat ? JSON.stringify(root.chat.timelineState()) : "not open";
        }
        // dms ipc call heybmo select <i>: shows exchange i; stepmenu <i>: opens its step's menu, as a right click
        function select(i: int): string {
            if (!root.chat)
                return "not open";
            root.chat.selectExchange(i);
            return "selected " + i;
        }
        function stepmenu(i: int): string {
            return !root.chat ? "not open" : root.chat.exchangeMenuOf(i) ? "menu " + i : "no step " + i;
        }
        // dms ipc call heybmo skate kickflip|random|combo|bail, or a list (kickflip,manual): his skateboard;
        // ":bail" after a trick makes it fail, ":clean" lands them all (else one in six fails)
        function skate(tricks: string): string {
            return root.play("skate:" + tricks);
        }
        // dms ipc call heybmo move frontflip, or frontflip:5: a named move, done that many times in a row (at most 5)
        function move(spec: string): string {
            return root.play("move:" + spec);
        }
        // dms ipc call heybmo dico: the voice dictionary's panel over the open chat
        function dico(): string {
            if (!root.chat)
                return "not open";
            root.chat.openDictionary();
            return "dictionary";
        }
        // dms ipc call heybmo setup [step]: BMO's first run over the open chat as a dry run, nothing sent or installed
        // (hello, voice, dictation, brain, local, list, done)
        function setup(step: string): string {
            if (!root.chat)
                return "not open";
            root.chat.previewSetup(step);
            return "setup " + (step || "hello") + " (dry run)";
        }
        // dms ipc call heybmo music: what plays as BMO sees it (music or video, the tempo, his beat against the
        // player's), as JSON
        function music(): string {
            return root.chat ? JSON.stringify(root.chat.musicState()) : "not open";
        }
        // dms ipc call heybmo openSettings voice: the settings page at a section, in the open chat's place
        function openSettings(section: string): string {
            if (!root.chat)
                return "not open";
            root.chat.openSettings(section);
            return "settings " + root.chat.settingsSection;
        }
        // dms ipc call heybmo getSettings: the settings BMO may change, their values and choices, as JSON (his
        // bmo_settings tool reads it); setSetting <key> <value> changes one (the tool asks the user first)
        function getSettings(): string {
            return JSON.stringify(Entries.choicesOf(settings));
        }
        function setSetting(key: string, value: string): string {
            const v = Entries.choiceValue(key, value);
            if (v === undefined)
                return "refused: " + key + " cannot be " + value;
            settings.save(key, v);
            return "ok";
        }
        // setModel <provider> <model>: the brain's model, in Settings › Brain as the chat's menu sets it (bmo_settings,
        // after its card; the open chat then tells the daemon)
        function setModel(provider: string, model: string): string {
            if (!/^[a-z]{1,30}$/.test(provider) || !/^\S{1,200}$/.test(model))
                return "refused: " + provider + "/" + model;
            settings.setModel(provider, model);
            return "ok";
        }
        // dms ipc call heybmo snap /path.png: saves the open sheet as an image (a screenshot would
        // put its own notice in the Island and push Bmo out)
        function snap(path: string): string {
            if (!root.chat)
                return "not open";
            root.chat.grabToImage(r => r.saveToFile(path));
            return "saving " + path;
        }
    }
}

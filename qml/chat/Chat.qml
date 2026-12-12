import QtQuick
import QtQuick.Shapes
import QtQuick.Effects
import Quickshell
import Quickshell.Io
import qs.Common
import qs.Services
import qs.DCommon.Common
import qs.DCommon.Widgets
import qs.Widgets
import "../face"
import "../widgets"

// The chat in the open Island: Bmo on the left in a box of his own, where he dances while he
// works and listens while you talk; on the right a timeline of the exchanges (a rail that zooms on
// the chosen one, the mic at its end), the reply in Bmo's green screen, and the field. Hold Space
// on the empty field to talk: the field turns into the mic pill, and on release what he understood
// lands in the field to read; Enter sends it. Talks to the daemon (daemon/src/bmo.ts) over its Unix
// socket, in JSON lines, and starts it when nothing answers.
FocusScope {
    id: chat
    focus: true

    // The Island's controller, told the size of the sheet
    property var controller: null
    // In its own window (detached) rather than the Island; the buttons ask the plugin to swap
    property bool windowed: false
    signal detachRequested
    signal attachRequested
    // Bmo asked to change his look (bmo_act's look): the plugin writes Settings › Motion
    signal lookRequested(string look)
    // the strip's language button: the plugin writes Settings › Dictation language, which comes back in lang
    signal langRequested(string lang)
    // Settings › Reply language, passed on to the daemon
    property string chatLang: "fr"
    onChatLangChanged: setConfig({ "chatLang": chatLang })
    // Settings › Model: the model a new daemon starts with; picking one in the menu writes it
    signal modelRequested(string id)
    property string defaultModel: ""
    onDefaultModelChanged: if (models.some(m => m.id === defaultModel)) setConfig({ "model": defaultModel })
    // Passed on to the face by the plugin (Settings › Motion)
    property alias poseRate: face.poseRate
    property alias comic: face.comic
    // Settings › Fart sound
    property bool fartSound: false

    readonly property int sheetWidth: 720
    readonly property int sheetHeight: 528
    implicitWidth: sheetWidth
    implicitHeight: sheetHeight
    // an open card makes the Island taller by what it needs beyond the strip it had, so the reply keeps its height;
    // the Island caps it to the screen (then the strip scrolls). The window keeps its size and scrolls.
    readonly property int islandHeight: {
        if (windowed || !cards.visible)
            return sheetHeight;
        // the screen's room at the usual height (as in screen.room, with sheetHeight for height)
        const room = sheetHeight - 52 - bottomBar.height - screen.y - right.spacing, free = room - Math.min(room - 44, screenCol.height + 36);
        return sheetHeight + Math.max(0, Math.ceil(cardsCol.need - free));
    }
    onIslandHeightChanged: controller?.setDestinationContentHeight("powermenu", islandHeight)

    // One exchange per question: { at, ask, reply, tools }
    property var exchanges: []
    property int selected: -1
    // the exchange on screen by its time (0: the last one, following new ones): the plugin keeps it while BMO
    // moves between the Island and the window
    property real selectedAt: 0
    onSelectedChanged: selectedAt = selected < exchanges.length - 1 ? exchanges[selected]?.at ?? 0 : 0
    readonly property var shown: selected >= 0 && selected < exchanges.length ? exchanges[selected] : null
    property bool busy: false
    // a reply as rich text: `commands` and ```blocks``` become links that copy themselves
    function rich(s) {
        const codes = [];
        const esc = t => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const link = (code, block) => {
            codes.push(code.trim());
            const body = esc(code.trim()).replace(/\n/g, "<br>");
            return '<a href="copy:' + (codes.length - 1) + '">' + body + '</a>' + (block ? "<br>" : "");
        };
        let html = "", rest = s;
        const re = /```[a-z]*\n?([\s\S]*?)```|`([^`\n]+)`/g;
        let m, last = 0;
        while ((m = re.exec(s))) {
            html += esc(s.slice(last, m.index)).replace(/\n/g, "<br>") + link(m[1] ?? m[2], m[1] !== undefined);
            last = re.lastIndex;
        }
        html += esc(s.slice(last)).replace(/\n/g, "<br>");
        return { "html": html, "codes": codes };
    }
    // the command just copied, shown a moment on the screen
    property string copied: ""
    Timer {
        id: copiedClear
        interval: 1400
        onTriggered: chat.copied = ""
    }
    function copy(code) {
        Quickshell.execDetached(["wl-copy", "--", code]);
        copied = code.length > 40 ? code.slice(0, 40) + "…" : code;
        copiedClear.restart();
    }
    // what a bmo-pc tool asks you (run a command, read or write a file): the first one is on the screen
    property var asks: []
    // the Island's Stop on a running command
    function stopCmd(id) {
        socket.write(JSON.stringify({ "type": "stop", "id": id }) + "\n");
        socket.flush();
    }
    function answer(yes) {
        if (!asks.length || !socket.connected)
            return;
        socket.write(JSON.stringify({ "type": "answer", "id": asks[0].id, "yes": yes }) + "\n");
        socket.flush();
        asks = asks.slice(1);
    }
    // the voice: recording now, the live levels (0..1, newest last), the mic warning, the phrase to review
    property bool listening: false
    // a start was sent and its answer is not back yet
    property bool listenAsked: false
    property var levels: []
    property string warn: ""
    property string lang: "fr"
    property real listenStart: 0
    property int mutedNudge: 0
    // ↑ history: how far back (-1: not walking), and the field as it was before
    property int recall: -1
    property string recallDraft: ""
    readonly property bool muted: AudioService.source?.audio?.muted ?? false
    // levels kept: enough to fill the widest field (one bar every 6 px)
    readonly property int levelCount: 160
    // exchanges from this index on pop into the timeline (older ones came with the history)
    property int popFrom: 0
    readonly property var topics: ({
            "media_control": ["music_note", "music"],
            "volume": ["volume_up", "volume"],
            "list_windows": ["select_window", "windows"],
            "focus_window": ["select_window", "windows"],
            "list_apps": ["apps", "apps"],
            "open_app": ["apps", "apps"],
            "run_shell": ["terminal", "command"],
            "read_file": ["description", "file"],
            "write_file": ["edit_document", "file"],
            "audio_output": ["speaker", "output"],
            "wifi": ["wifi", "wi-fi"],
            "bluetooth": ["bluetooth", "bluetooth"],
            "screen": ["brightness_medium", "screen"],
            "power_profile": ["battery_std", "power"],
            "show_widget": ["widgets", "card"]
        })

    // The live cards under the screen: the exchange shown last gets real ones, older ones only what changed.
    // A card shows when a tool for it ran in the exchange (the sheet tells the daemon, which keeps it in the
    // history), or when Bmo asked for it (show_widget).
    readonly property var widgetFor: ({
            "volume": "audio",
            "media_control": "audio",
            "audio_output": "audio",
            "wifi": "network",
            "bluetooth": "network",
            "screen": "screen",
            "power_profile": "power"
        })
    readonly property bool liveShown: selected >= 0 && selected === exchanges.length - 1
    readonly property var liveWidgets: liveShown ? shown?.widgets ?? [] : []
    // what the cards show, in words: an exchange keeps only what changed during it (Volume 47% → 30%)
    function snapshot() {
        const sink = AudioService.sink;
        const on = b => b ? "on" : "off";
        const screen = {
            "Night mode": on(NightModeService.nightModeEnabled),
            "Night temperature": SessionData.nightModeTemperature + " K"
        };
        for (const d of BrightnessService.devices ?? [])
            if (d.class !== "leds")
                screen["Brightness " + BrightnessService.deviceTitle(d)] = Math.round(BrightnessService.getDeviceBrightness(d.name)) + "%";
        return {
            "network": {
                "Wi-Fi": on(NetworkService.wifiEnabled),
                "Network": NetworkService.currentWifiSSID || "none",
                "Bluetooth": on(BluetoothService.enabled),
                "Connected": (BluetoothService.pairedDevices ?? []).filter(d => d.connected).map(d => d.name).join(", ") || "none"
            },
            "screen": screen,
            "power": {
                "Power profile": Theme.getPowerProfileLabel(PowerProfileWatcher.currentProfile)
            },
            "audio": {
                "Volume": !sink?.audio ? "none" : sink.audio.muted ? "muted" : Math.round(sink.audio.volume * 100) + "%",
                "Output": sink ? AudioService.displayName(sink) : "none"
            }
        };
    }
    function changesOf(e) {
        const now = snapshot(), out = [];
        for (const w of e.widgets ?? [])
            for (const k in now[w] ?? {})
                if (e.before?.[w]?.[k] !== undefined && e.before[w][k] !== now[w][k])
                    out.push(k + " " + e.before[w][k] + " → " + now[w][k]);
        return out;
    }
    // the user kept their value against a change from elsewhere: the daemon tells the tool
    function overrode(key, value) {
        socket.write(JSON.stringify({ "type": "override", "key": key, "value": String(value) }) + "\n");
        socket.flush();
    }

    // The icon and the word for an exchange: from the first tool it used, else its first words
    function topic(e) {
        const t = topics[e?.tools?.[0]];
        if (t)
            return { "icon": t[0], "label": t[1] };
        const words = (e?.ask ?? "").split(/\s+/).slice(0, 3).join(" ");
        return { "icon": "chat_bubble", "label": words };
    }
    property bool startTried: false
    readonly property string daemon: Qt.resolvedUrl("../../daemon/src/bmo.ts").toString().replace(/^file:\/\//, "").replace(/\?.*$/, "")

    // a scene, or a gag: fart, hey
    function play(name) {
        if (name === "fart" || name === "hey")
            doAct(name, "");
        else if (name.startsWith("fall"))
            face.fall(1, 0, name.split(":")[1]);
        else
            face.play(name);
    }
    function doAct(move, mood, keys) {
        face.doAct(move, mood, keys);
        if (face.act === "fart" && fartSound)
            fartNoise.restart();
    }
    // nothing going on: no reply, no scene or move, nobody typing or talking
    function idle() {
        return !busy && !listening && !listenAsked && !input.text && !face.scene && face.actX() >= face.actLen;
    }
    // the sound comes with the cloud
    Timer {
        id: fartNoise
        interval: 1000
        onTriggered: Quickshell.execDetached(["node", chat.daemon.replace(/bmo\.ts$/, "fart.ts")])
    }

    function listen(on) {
        if (!socket.connected)
            return;
        if (on && muted) {
            mutedNudge++;
            return;
        }
        socket.write(JSON.stringify(on ? { "type": "listen", "on": true, "lang": lang } : { "type": "listen", "on": false }) + "\n");
        socket.flush();
    }
    function cancelListen() {
        socket.write(JSON.stringify({ "type": "listen", "cancel": true }) + "\n");
        socket.flush();
    }
    function sendField() {
        if (send(input.text, images)) {
            input.text = "";
            images = [];
            recall = -1;
        }
    }

    function send(text, pics) {
        text = text.trim();
        if ((!text && !(pics?.length)) || !socket.connected)
            return false;
        socket.write(JSON.stringify({ "type": "say", "text": text, "images": pics ?? [], "look": comic ? "spiderverse" : "smooth" }) + "\n");
        socket.flush();
        return true;
    }

    // pictures for the next message: only image files, each once
    property var images: []
    function attach(paths) {
        const ok = paths.filter(p => /\.(png|jpe?g|gif|webp)$/i.test(p) && !images.includes(p));
        if (ok.length)
            images = images.concat(ok);
        return ok.length > 0;
    }

    // the model and the speed, as the daemon has them
    property string model: ""
    property bool fast: false
    property var models: []
    // other AIs found on the PC: shown, not wired yet
    property var others: []
    Process {
        running: true
        command: ["sh", "-c", "for c in codex ollama gemini; do command -v $c >/dev/null && echo $c; done"]
        stdout: StdioCollector {
            onStreamFinished: chat.others = text.split("\n").filter(s => s).map(c => ({ "id": c, "name": ({ "codex": "Codex CLI", "ollama": "Ollama (local)", "gemini": "Gemini CLI" })[c], "soon": true }))
        }
    }
    function setConfig(o) {
        if (!socket.connected)
            return;
        socket.write(JSON.stringify(Object.assign({ "type": "set" }, o)) + "\n");
        socket.flush();
    }

    // the strip under the composer: the exchange shown, then the conversation
    property real now: Date.now()
    Timer {
        interval: 30000
        running: true
        repeat: true
        onTriggered: chat.now = Date.now()
    }
    // The strip's segments for the exchange on screen: icon, value, unit, and what a hover tells more.
    // The context is a ring (ctx: 0..1); the cost is the conversation's, the reply's in the hover.
    readonly property var info: {
        const s = shown?.stats, ls = [...exchanges].reverse().find(e => e.stats)?.stats;
        const k = n => n >= 1000 ? (n / 1000).toFixed(1) + "k" : String(n);
        const usd = n => "$" + n.toFixed(n < 0.1 ? 3 : 2);
        const out = [];
        if (s) {
            out.push({ "icon": "speed", "value": String(s.tps), "unit": "tok/s", "tip": "Speed of this reply" });
            out.push({ "icon": "data_usage", "value": k(s.in) + " / " + k(s.out), "unit": "tokens", "tip": "Tokens read / written for this reply" });
        }
        if (ls) {
            out.push({ "icon": "payments", "value": usd(ls.conv), "unit": "", "tip": "This conversation" + (s ? " · this reply " + usd(s.cost) : "") });
            if (ls.window)
                out.push({ "ring": Math.min(1, ls.ctx / ls.window), "value": Math.max(1, Math.round(ls.ctx / ls.window * 100)) + "%", "unit": "context", "tip": k(ls.ctx) + " of " + k(ls.window) + " tokens of context used" });
        }
        return out;
    }

    // exchanges is replaced, never changed in place, so the bindings see each change
    function update(fn) {
        const list = exchanges.slice();
        fn(list);
        const follow = selected === exchanges.length - 1 || selected < 0;
        exchanges = list;
        if (follow)
            selected = list.length - 1;
    }

    function handle(line) {
        let ev;
        try {
            ev = JSON.parse(line);
        } catch (e) {
            return;
        }
        if (ev.type === "history") {
            const list = [];
            for (const m of ev.messages) {
                if (m.role === "user")
                    list.push({ "at": m.at, "ask": m.text, "reply": "", "tools": m.tools ?? [], "widgets": m.widgets ?? [], "changes": m.changes ?? [] });
                else if (list.length) {
                    list[list.length - 1].reply = m.text;
                    list[list.length - 1].stats = m.stats;
                    list[list.length - 1].cmds = m.cmds ?? [];
                }
            }
            popFrom = list.length;
            // shortcut: the last exchange's values from before it are lost when the sheet reloads; from now on, then
            if (list.length)
                list[list.length - 1].before = snapshot();
            // a reply still streaming: its words and commands so far
            if (ev.busy && list.length)
                Object.assign(list[list.length - 1], { "reply": ev.reply ?? "", "cmds": ev.cmds ?? [] });
            const keep = list.findIndex(e => e.at === selectedAt);
            exchanges = list;
            selected = keep >= 0 ? keep : list.length - 1;
            busy = !!ev.busy;
        } else if (ev.type === "user") {
            update(l => {
                // the exchange that ends keeps what changed during it, here and in the daemon's history
                const last = l[l.length - 1], changes = last?.before ? changesOf(last) : [];
                if (changes.length) {
                    l[l.length - 1] = Object.assign({}, last, { "changes": changes });
                    socket.write(JSON.stringify({ "type": "changes", "at": last.at, "changes": changes }) + "\n");
                    socket.flush();
                }
                l.push({ "at": ev.at || Date.now(), "ask": ev.text, "reply": "", "tools": [], "widgets": [], "changes": [], "before": snapshot() });
            });
            busy = true;
        } else if (ev.type === "delta") {
            update(l => {
                if (l.length)
                    l[l.length - 1] = Object.assign({}, l[l.length - 1], { "reply": l[l.length - 1].reply + ev.text });
            });
            talkHold.restart();
        } else if (ev.type === "tool") {
            if (widgetFor[ev.name]) {
                socket.write(JSON.stringify({ "type": "widget", "name": widgetFor[ev.name] }) + "\n");
                socket.flush();
            }
            update(l => {
                if (l.length)
                    l[l.length - 1] = Object.assign({}, l[l.length - 1], { "tools": l[l.length - 1].tools.concat([ev.name]) });
            });
        } else if (ev.type === "done") {
            update(l => {
                if (l.length)
                    l[l.length - 1] = Object.assign({}, l[l.length - 1], ev.text ? { "reply": ev.text, "stats": ev.stats, "cmds": ev.cmds ?? [] } : { "stats": ev.stats, "cmds": ev.cmds ?? [] });
            });
            busy = false;
        } else if (ev.type === "listen") {
            listening = ev.on;
            listenAsked = false;
            if (ev.on) {
                levels = [];
                listenStart = Date.now();
                selected = exchanges.length - 1;
            }
        } else if (ev.type === "level") {
            // a soft curve, so speech fills the bars and silence stays low
            const l = levels.length >= levelCount ? levels.slice(1) : levels.slice();
            l.push(Math.min(1, Math.sqrt(ev.rms) * 1.6));
            levels = l;
        } else if (ev.type === "warn") {
            warn = ev.warn || "";
        } else if (ev.type === "heard") {
            // what whisper understood goes in the field, to read before Enter
            if (ev.text)
                input.text = (input.text ? input.text + " " : "") + ev.text;
            input.cursorPosition = input.text.length;
            input.forceActiveFocus();
        } else if (ev.type === "cmd") {
            // what a tool asked or ran this turn: kept on the last exchange, with what it printed
            update(l => {
                if (!l.length)
                    return;
                const e = l[l.length - 1], list = (e.cmds ?? []).slice(), i = list.findIndex(c => c.id === ev.cmd.id);
                list[i < 0 ? list.length : i] = Object.assign({ "out": "" }, i < 0 ? {} : list[i], ev.cmd);
                l[l.length - 1] = Object.assign({}, e, { "cmds": list });
            });
        } else if (ev.type === "out") {
            update(l => {
                if (!l.length)
                    return;
                const e = l[l.length - 1], list = (e.cmds ?? []).map(c => c.id === ev.id ? Object.assign({}, c, { "out": (c.out + ev.text).slice(-20000) }) : c);
                l[l.length - 1] = Object.assign({}, e, { "cmds": list });
            });
        } else if (ev.type === "widget") {
            update(l => {
                if (l.length && !(l[l.length - 1].widgets ?? []).includes(ev.name))
                    l[l.length - 1] = Object.assign({}, l[l.length - 1], { "widgets": (l[l.length - 1].widgets ?? []).concat([ev.name]) });
            });
        } else if (ev.type === "act") {
            if (ev.look)
                lookRequested(ev.look);
            if (ev.move === "recharge")
                play("swap");
            else
                doAct(ev.move, ev.mood, ev.keys);
        } else if (ev.type === "hey") {
            face.doAct("hey", "");
        } else if (ev.type === "config") {
            model = ev.model;
            fast = ev.fast;
            models = ev.models;
            if (ev.chatLang !== chatLang)
                setConfig({ "chatLang": chatLang });
            // only a model the daemon knows, or the two would answer each other forever
            if (ev.model !== defaultModel && ev.models.some(m => m.id === defaultModel))
                setConfig({ "model": defaultModel });
        } else if (ev.type === "ask") {
            if (!asks.some(a => a.id === ev.id))
                asks = asks.concat([ev]);
        } else if (ev.type === "answered") {
            asks = asks.filter(a => a.id !== ev.id);
        } else if (ev.type === "error") {
            update(l => {
                if (l.length)
                    l[l.length - 1] = Object.assign({}, l[l.length - 1], { "reply": l[l.length - 1].reply + "\n⚠ " + ev.message });
            });
            busy = false;
            listening = false;
        }
    }

    Socket {
        id: socket
        path: (Quickshell.env("XDG_RUNTIME_DIR") || "/tmp") + "/heybmo.sock"
        connected: true
        parser: SplitParser {
            onRead: data => chat.handle(data)
        }
        onConnectedChanged: {
            if (connected) {
                retry.stop();
                // the daemon may quit later (idle, restart): then it is started again, and reloads its history
                retry.tries = 0;
                chat.startTried = false;
            } else
                retry.start();
        }
        onError: retry.start()
    }
    // Nothing answers: start the daemon once (detached, it outlives DMS), then try again
    Timer {
        id: retry
        interval: 400
        repeat: true
        property int tries: 0
        onTriggered: {
            if (socket.connected || ++tries > 25) {
                stop();
                return;
            }
            if (!chat.startTried) {
                chat.startTried = true;
                Quickshell.execDetached(["node", chat.daemon, "--start"]);
            }
            socket.connected = false;
            socket.connected = true;
        }
    }
    // the mouth keeps moving a moment after the last words arrived
    Timer {
        id: talkHold
        interval: 350
    }

    // The plugin hands the controller over once the chat is loaded, after onCompleted
    onControllerChanged: {
        controller?.setPowerMenuContentWidth(sheetWidth);
        controller?.setDestinationContentHeight("powermenu", islandHeight);
        controller?.markVisualsReady("powermenu");
    }
    // The Island calls this (through the plugin's loader) when it gives the sheet the keyboard;
    // the sheet also takes it itself once open, since the Island may focus only its own wrapper
    function focusFace() {
        input.forceActiveFocus();
    }
    Connections {
        target: chat.controller
        function onExpandedChanged() {
            if (chat.controller.expanded)
                Qt.callLater(chat.focusFace);
        }
    }
    Component.onCompleted: Qt.callLater(focusFace)


    // A menu over the chat: frosted glass (what is behind blurred, the surface at 80 %), the DMS
    // elevation shadow, 16 px inside on every side; opens with a short fade and lift.
    component GlassMenu: Item {
        id: gm
        property bool open: false
        property Item backdrop
        default property alias content: gmCol.data
        visible: opacity > 0
        opacity: open ? 1 : 0
        scale: open ? 1 : 0.96
        transformOrigin: Item.BottomRight
        Behavior on opacity { NumberAnimation { duration: 140; easing.type: Easing.OutCubic } }
        Behavior on scale { NumberAnimation { duration: 180; easing.type: Easing.OutCubic } }
        z: 100
        width: 320
        height: gmCol.implicitHeight + 16
        ElevationShadow {
            anchors.fill: parent
            z: -1
            level: Theme.elevationLevel2
            targetRadius: 16
            targetColor: "transparent"
            shadowEnabled: Theme.elevationEnabled
        }
        ShaderEffectSource {
            id: gmBehind
            anchors.fill: parent
            visible: false
            sourceItem: gm.backdrop
            sourceRect: Qt.rect(gm.x, gm.y, gm.width, gm.height)
            live: gm.visible
        }
        Rectangle {
            id: gmMask
            anchors.fill: parent
            radius: 16
            visible: false
            layer.enabled: true
        }
        MultiEffect {
            anchors.fill: parent
            source: gmBehind
            autoPaddingEnabled: false
            blurEnabled: true
            blur: 1.0
            blurMax: 48
            maskEnabled: true
            maskSource: gmMask
        }
        Rectangle {
            anchors.fill: parent
            radius: 16
            color: Qt.alpha(Theme.surfaceContainer, 0.8)
            border.width: 1
            border.color: Qt.alpha(Theme.outline, 0.18)
        }
        Column {
            id: gmCol
            x: 8
            y: 8
            width: parent.width - 16
            spacing: 2
        }
    }
    // a menu's title row: 16 px from the edge like everything inside
    component MenuTitle: Item {
        property alias text: mtText.text
        width: parent?.width ?? 0
        height: 40
        Text {
            id: mtText
            anchors.left: parent.left
            anchors.leftMargin: 8
            anchors.verticalCenter: parent.verticalCenter
            color: Theme.surfaceText
            font.pixelSize: 13
            font.weight: Font.DemiBold
        }
    }
    component MenuRule: Rectangle {
        width: parent?.width ?? 0
        height: 1
        color: Qt.alpha(Theme.outline, 0.15)
    }

    FontLoader {
        id: vt323
        source: "../../assets/fonts/VT323-Regular.ttf"
    }
    Component.onDestruction: controller?.setVisualsReady("powermenu", false)

    // Bmo's own box, on the left; he leans in to listen
    // what the menus blur behind them
    Item {
        id: stage
        anchors.fill: parent

    Item {
        id: box
        x: 6
        y: 6
        width: 262
        height: bottomBar.y - y - 4
        Face {
            id: face
            // his drawing sits high in its frame (room for the swap's jump): lowered to the box's middle
            anchors.fill: parent
            anchors.topMargin: 44
            dancing: chat.busy
            talking: talkHold.running
            // knocked over: once he is up, a line in a bubble over him, in the reply language
            onFell: (reaction, upAt) => {
                const fr = chat.chatLang !== "en", says = {
                    "vexed": fr ? ["Hé ! BMO dansait !", "Pas gentil ! BMO était occupé.", "Aïe ! On ne pousse pas BMO !"] : ["Hey! BMO was dancing!", "Not nice! BMO was busy.", "Ow! No pushing BMO!"],
                    "dazed": fr ? ["Ouh... BMO voit des étoiles.", "Où suis-je ? Ah, chez moi."] : ["Ooh... BMO sees stars.", "Where am I? Oh, home."],
                    "laugh": fr ? ["Hihi ! Encore !", "BMO a fait exprès. Si si."] : ["Hehe! Again!", "BMO did that on purpose. Really."]
                }[reaction];
                fallLine.text = says[Math.floor(Math.random() * says.length)];
                fallSay.interval = upAt * 1000;
                fallSay.restart();
            }
            Timer {
                id: fallSay
                onTriggered: { fallBubble.opacity = 1; fallHide.restart(); }
            }
            Timer {
                id: fallHide
                interval: 2600
                onTriggered: fallBubble.opacity = 0
            }
            Rectangle {
                id: fallBubble
                anchors.horizontalCenter: parent.horizontalCenter
                y: -34
                width: fallLine.implicitWidth + 20
                height: fallLine.implicitHeight + 10
                radius: 10
                color: "#fffbe6"
                border.color: "#1c1c1c"
                border.width: 2
                opacity: 0
                visible: opacity > 0
                Behavior on opacity { NumberAnimation { duration: 160 } }
                Text {
                    id: fallLine
                    anchors.centerIn: parent
                    color: "#1c1c1c"
                    font.pixelSize: 12
                    font.weight: Font.Bold
                }
            }
            rotation: chat.listening ? 7 : 0
            transformOrigin: Item.Bottom
            Behavior on rotation {
                SpringAnimation {
                    spring: 3
                    damping: 0.3
                }
            }
        }
    }

    Column {
        id: right
        x: box.x + box.width + 14
        y: 20
        width: parent.width - x - 22
        height: bottomBar.y - y - 18
        spacing: cards.visible ? 10 : 16

        // The timeline: a rail with one step per question. The chosen one is big (icon, time, what
        // it was about), its neighbours shrink step by step to an icon, then to dots. It stays in the
        // middle, except near the end, where the rail ends right against the mic; the wheel (or a
        // click) moves along the rail and the reply follows.
        Item {
            width: parent.width
            height: 48
            Item {
                id: bar
                width: parent.width - slot.width - 8
                height: 48
                clip: true
                Behavior on width {
                    NumberAnimation {
                        duration: 220
                        easing.type: Easing.OutCubic
                    }
                }

                // width of a step by its distance to the chosen one (the layout below uses the same)
                function stepWidth(d) {
                    return [168, 92, 78, 24, 10][d] ?? 6;
                }
                readonly property var centers: {
                    const out = [];
                    let x = 0;
                    for (let i = 0; i < chat.exchanges.length; i++) {
                        const w = stepWidth(Math.min(Math.abs(i - chat.selected), 5));
                        out.push(x + w / 2);
                        x += w + rail.spacing;
                    }
                    return out;
                }
                readonly property real railWidth: chat.exchanges.length ? (centers[centers.length - 1] + stepWidth(Math.min(Math.abs(chat.exchanges.length - 1 - chat.selected), 5)) / 2) : 0

                Rectangle {
                    x: rail.x + (bar.centers[0] ?? 0)
                    width: (bar.centers[bar.centers.length - 1] ?? 0) - (bar.centers[0] ?? 0)
                    anchors.verticalCenter: parent.verticalCenter
                    height: 2
                    radius: 1
                    color: Theme.outline
                    opacity: 0.45
                }
                Row {
                    id: rail
                    height: parent.height
                    spacing: 8
                    // the chosen one in the middle, but the rail's end never leaves a gap before the mic
                    x: Math.max(bar.width / 2 - (bar.centers[chat.selected] ?? 0), bar.width - bar.railWidth)
                    Behavior on x {
                        SpringAnimation {
                            spring: 3.5
                            damping: 0.32
                        }
                    }
                    Repeater {
                        model: chat.exchanges.length
                        Rectangle {
                            id: step
                            required property int index
                            readonly property int d: Math.min(Math.abs(index - chat.selected), 5)
                            readonly property var topic: chat.topic(chat.exchanges[index])
                            anchors.verticalCenter: parent.verticalCenter
                            width: bar.stepWidth(d)
                            height: [38, 32, 28, 24, 8][d] ?? 6
                            // flat: barely rounded tabs; the chosen one a quiet tint of your colour
                            radius: d < 4 ? 8 : height / 2
                            // opaque, so the rail's line never shows through the chosen one
                            color: d === 0 ? Qt.tint(Theme.surfaceContainer, Qt.alpha(Theme.primary, 0.14)) : d < 4 ? Theme.surfaceContainer : Theme.outline
                            border.width: d === 0 ? 1 : 0
                            border.color: Qt.alpha(Theme.primary, 0.35)
                            opacity: d === 5 ? 0.5 : 1
                            clip: true
                            Behavior on width {
                                SpringAnimation {
                                    spring: 3.5
                                    damping: 0.32
                                }
                            }
                            Behavior on height {
                                SpringAnimation {
                                    spring: 3.5
                                    damping: 0.32
                                }
                            }
                            Behavior on color {
                                ColorAnimation {
                                    duration: 180
                                }
                            }
                            // a new exchange pops in
                            Component.onCompleted: {
                                if (index >= chat.popFrom)
                                    pop.start();
                            }
                            NumberAnimation on scale {
                                id: pop
                                running: false
                                from: 0
                                to: 1
                                duration: 450
                                easing.type: Easing.OutBack
                                easing.overshoot: 2.2
                            }
                            Row {
                                anchors.centerIn: parent
                                spacing: 6
                                visible: step.d < 4
                                DIcon {
                                    anchors.verticalCenter: parent.verticalCenter
                                    name: step.topic.icon
                                    size: step.d === 0 ? 18 : step.d === 3 ? 12 : 15
                                    filled: step.d === 0
                                    color: step.d === 0 ? Theme.primary : step.d === 1 ? Theme.surfaceText : Theme.surfaceVariantText
                                }
                                Text {
                                    anchors.verticalCenter: parent.verticalCenter
                                    visible: step.d < 3
                                    text: Qt.formatTime(new Date(chat.exchanges[step.index]?.at ?? 0), "HH:mm") + (step.d === 0 ? "  ·  " + step.topic.label : "")
                                    width: Math.min(implicitWidth, step.width - 50)
                                    elide: Text.ElideRight
                                    color: step.d === 0 ? Theme.primary : step.d === 1 ? Theme.surfaceText : Theme.surfaceVariantText
                                    font.pixelSize: step.d === 0 ? 13 : step.d === 1 ? 12 : 11
                                    font.weight: step.d === 0 ? Font.DemiBold : Font.Medium
                                }
                            }
                            MouseArea {
                                anchors.fill: parent
                                anchors.margins: -4
                                cursorShape: Qt.PointingHandCursor
                                onClicked: chat.selected = step.index
                            }
                        }
                    }
                }
                // grab and drag the rail sideways: one step per 70 px
                DragHandler {
                    property real last: 0
                    target: null
                    xAxis.enabled: true
                    yAxis.enabled: false
                    cursorShape: active ? Qt.ClosedHandCursor : Qt.ArrowCursor
                    onActiveChanged: last = 0
                    onTranslationChanged: {
                        while (Math.abs(translation.x - last) >= 70) {
                            const dir = translation.x - last > 0 ? -1 : 1;
                            last -= dir * 70;
                            chat.selected = Math.max(0, Math.min(chat.exchanges.length - 1, chat.selected + dir));
                        }
                    }
                }
                // the wheel walks the rail, one step per notch (a touchpad adds up its small moves)
                WheelHandler {
                    property real acc: 0
                    onWheel: e => {
                        acc += Math.abs(e.angleDelta.x) > Math.abs(e.angleDelta.y) ? e.angleDelta.x : -e.angleDelta.y;
                        while (Math.abs(acc) >= 120) {
                            const dir = acc > 0 ? 1 : -1;
                            acc -= dir * 120;
                            chat.selected = Math.max(0, Math.min(chat.exchanges.length - 1, chat.selected + dir));
                        }
                    }
                }
            }
            // its own slot on the right, so it never covers the rail: back to now, and the mic
            Row {
                id: slot
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                spacing: 8
                DButton {
                    anchors.verticalCenter: parent.verticalCenter
                    visible: chat.selected < chat.exchanges.length - 2
                    text: "Now"
                    onClicked: chat.selected = chat.exchanges.length - 1
                }
                component TopButton: Rectangle {
                    id: tb
                    property string icon
                    signal clicked
                    anchors.verticalCenter: parent.verticalCenter
                    width: 36
                    height: 36
                    radius: 8
                    color: tbMouse.containsMouse ? Theme.surfaceContainerHigh : "transparent"
                    border.width: 1
                    border.color: Qt.alpha(Theme.outline, 0.4)
                    DIcon {
                        anchors.centerIn: parent
                        name: tb.icon
                        size: 18
                        color: Theme.surfaceVariantText
                    }
                    MouseArea {
                        id: tbMouse
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: tb.clicked()
                    }
                }
                // to its own window, or back to the Island
                TopButton {
                    icon: chat.windowed ? "vertical_align_top" : "open_in_new"
                    onClicked: chat.windowed ? chat.attachRequested() : chat.detachRequested()
                }
                TopButton {
                    icon: "settings"
                    onClicked: {
                        if (!chat.windowed)
                            chat.controller?.requestCollapse();
                        Quickshell.execDetached(["dms", "ipc", "call", "settings", "openWith", "plugin:heybmo"]);
                    }
                }
            }
        }

        // Bmo's green screen: the chosen exchange, or what you are saying / just said
        Rectangle {
            id: screen
            width: parent.width
            // as tall as its text: the reply takes the room it needs, the cards keep a 44 px strip under it. An open
            // card takes its height from the screen, down to 104 px (the title and two lines), and gives it back closed
            readonly property real room: right.height - y - (cards.visible ? right.spacing : 0)
            height: Math.min(room - (cards.visible ? Math.max(44, Math.min(cardsCol.need, room - 104)) : 0), screenCol.height + 36)
            radius: 10
            Behavior on height {
                DAnim {
                    duration: Style.expressiveDurations.expressiveDefaultSpatial
                    easing.bezierCurve: Style.expressiveCurves.expressiveDefaultSpatial
                }
            }
            // a question from Bmo needs the screen: an open card folds
            onAskChanged: if (ask)
                cardsCol.close()
            // Bmo's own colour, a quiet green
            color: "#21322a"
            border.width: 1
            border.color: Qt.alpha("#6fc596", 0.12)
            readonly property bool live: chat.listening
            readonly property var ask: chat.asks[0] ?? null
            readonly property string label: face.scene ? "> RECHARGING…" : ask ? "> " + ask.title.toUpperCase() : chat.listening ? "> LISTENING…" : chat.copied ? "> COPIED ✓  " + chat.copied : chat.shown ? "> " + chat.shown.ask.toUpperCase() : "> BEEP!"
            Flickable {
                id: replyView
                anchors.fill: parent
                anchors.margins: 18
                contentHeight: screenCol.height
                clip: true
                boundsBehavior: Flickable.StopAtBounds
                Column {
                    id: screenCol
                    width: replyView.width
                    spacing: 4
                    // another exchange fades and slides in
                    Connections {
                        target: chat
                        function onSelectedChanged() {
                            replyView.contentY = 0;
                            cardsCol.open = "";
                            swap.restart();
                        }
                    }
                    ParallelAnimation {
                        id: swap
                        NumberAnimation { target: screenCol; property: "opacity"; from: 0; to: 1; duration: 220; easing.type: Easing.OutCubic }
                        NumberAnimation { target: screenCol; property: "y"; from: 8; to: 0; duration: 260; easing.type: Easing.OutCubic }
                    }
                    Text {
                        width: parent.width
                        text: screen.label
                        // your words in your DMS colour, Bmo's in his green
                        color: chat.listening ? "#6fc596" : Theme.primary
                        font.family: vt323.name
                        font.pixelSize: 17
                        elide: Text.ElideRight
                    }
                    // what Bmo ran for this exchange: the command, why, its state, and what it printed
                    // (live while it runs, a click on the line shows it again afterwards)
                    Repeater {
                        model: screen.ask ? [] : chat.shown?.cmds ?? []
                        Column {
                            id: cmdItem
                            required property var modelData
                            property bool open: modelData.state === "running"
                            width: screenCol.width
                            spacing: 4
                            topPadding: 6
                            Row {
                                width: parent.width
                                spacing: 8
                                Text {
                                    width: parent.width - stateText.width - stopBtn.width - 16
                                    text: (cmdItem.modelData.kind === "read" ? "read " : cmdItem.modelData.kind === "write" ? "write " : "$ ") + (cmdItem.modelData.admin ? "🔒 " : "") + cmdItem.modelData.command.split("\n")[0]
                                    color: "#ffcf7a"
                                    font.family: "monospace"
                                    font.pixelSize: 13
                                    elide: Text.ElideRight
                                    MouseArea {
                                        anchors.fill: parent
                                        cursorShape: Qt.PointingHandCursor
                                        onClicked: cmdItem.open = !cmdItem.open
                                    }
                                }
                                Text {
                                    id: stateText
                                    readonly property var st: cmdItem.modelData
                                    text: st.state === "running" ? "running…" : st.state === "denied" ? "denied" : st.state === "ask" ? "waiting" : st.code === undefined || st.code === 0 ? "✓" : "✗ " + st.code
                                    color: st.state === "done" && st.code ? "#ff8a80" : "#9fe3bb"
                                    font.pixelSize: 12
                                    font.weight: Font.DemiBold
                                }
                                Rectangle {
                                    id: stopBtn
                                    visible: cmdItem.modelData.state === "running" && cmdItem.modelData.kind === "shell"
                                    width: visible ? 44 : 0
                                    height: 20
                                    radius: 5
                                    color: "transparent"
                                    border.width: 1
                                    border.color: "#ff8a80"
                                    Text {
                                        anchors.centerIn: parent
                                        text: "Stop"
                                        color: "#ff8a80"
                                        font.pixelSize: 11
                                    }
                                    MouseArea {
                                        anchors.fill: parent
                                        cursorShape: Qt.PointingHandCursor
                                        onClicked: chat.stopCmd(cmdItem.modelData.id)
                                    }
                                }
                            }
                            Text {
                                width: parent.width
                                visible: !!cmdItem.modelData.why
                                text: cmdItem.modelData.why
                                color: "#7fbf9a"
                                font.pixelSize: 12
                                wrapMode: Text.Wrap
                            }
                            // the output, newest at the bottom
                            Rectangle {
                                width: parent.width
                                visible: cmdItem.open && cmdItem.modelData.out !== ""
                                height: Math.min(outText.implicitHeight + 16, 140)
                                radius: 6
                                color: "#101b16"
                                clip: true
                                Text {
                                    id: outText
                                    x: 8
                                    width: parent.width - 16
                                    y: Math.min(8, parent.height - implicitHeight - 8)
                                    text: cmdItem.modelData.out.slice(-6000)
                                    color: "#cfe9da"
                                    font.family: "monospace"
                                    font.pixelSize: 11
                                    wrapMode: Text.WrapAnywhere
                                }
                            }
                        }
                    }
                    // the reply, or the phrase to review (editable once you type)
                    // Bmo asks before he runs a command or touches a file: the exact thing, then yes or no
                    Column {
                        width: parent.width
                        visible: !!screen.ask
                        spacing: 12
                        Text {
                            width: parent.width
                            visible: !!screen.ask?.why || !!screen.ask?.admin
                            text: (screen.ask?.admin ? "🔒 as admin: the system asks your password   " : "") + (screen.ask?.why ?? "")
                            color: "#9fe3bb"
                            font.pixelSize: 13
                            wrapMode: Text.Wrap
                        }
                        Rectangle {
                            width: parent.width
                            height: Math.min(askText.implicitHeight + 20, 150)
                            radius: 6
                            color: "#172620"
                            clip: true
                            Text {
                                id: askText
                                x: 10
                                y: 10
                                width: parent.width - 20
                                text: screen.ask?.detail ?? ""
                                color: "#e8fff0"
                                font.family: "monospace"
                                font.pixelSize: 13
                                wrapMode: Text.WrapAnywhere
                            }
                        }
                        Row {
                            spacing: 8
                            Repeater {
                                model: [{ "yes": false, "label": "Deny", "key": "Esc" }, { "yes": true, "label": "Allow", "key": "Enter" }]
                                Rectangle {
                                    required property var modelData
                                    width: askBtn.implicitWidth + 28
                                    height: 34
                                    radius: 8
                                    color: modelData.yes ? "#6fc596" : "transparent"
                                    border.width: modelData.yes ? 0 : 1
                                    border.color: Qt.alpha("#6fc596", 0.5)
                                    Text {
                                        id: askBtn
                                        anchors.centerIn: parent
                                        text: modelData.label + "  ·  " + modelData.key
                                        color: modelData.yes ? "#10241a" : "#b9f5cf"
                                        font.pixelSize: 13
                                        font.weight: Font.DemiBold
                                    }
                                    MouseArea {
                                        anchors.fill: parent
                                        cursorShape: Qt.PointingHandCursor
                                        onClicked: chat.answer(modelData.yes)
                                    }
                                }
                            }
                        }
                    }
                    Text {
                        id: replyText
                        width: parent.width
                        visible: !screen.live && !screen.ask
                        readonly property var r: chat.rich(chat.shown ? (chat.shown.reply || "") : "Write to me below, or hold Space and talk.")
                        textFormat: Text.RichText
                        text: "<style>a { color: #ffcf7a; text-decoration: none; font-family: monospace; font-size: 15px; }</style>" + r.html + (chat.busy && chat.selected === chat.exchanges.length - 1 ? " █" : "")
                        onLinkActivated: link => chat.copy(r.codes[Number(link.slice(5))] ?? "")
                        HoverHandler {
                            cursorShape: replyText.hoveredLink ? Qt.PointingHandCursor : Qt.ArrowCursor
                        }
                        color: "#b9f5cf"
                        font.family: vt323.name
                        font.pixelSize: 23
                        wrapMode: Text.Wrap
                        lineHeight: 0.95
                    }
                    Text {
                        visible: chat.listening
                        text: "█"
                        color: "#b9f5cf"
                        font.family: vt323.name
                        font.pixelSize: 23
                        SequentialAnimation on opacity {
                            running: chat.listening
                            loops: Animation.Infinite
                            NumberAnimation { to: 0; duration: 450 }
                            NumberAnimation { to: 1; duration: 450 }
                        }
                    }
                    // what he touched: what changed, on an older exchange; the tools no live card shows
                    Flow {
                        width: parent.width
                        spacing: 6
                        topPadding: 8
                        visible: !screen.live && !screen.ask
                        Repeater {
                            model: !chat.liveShown && chat.shown?.changes?.length ? chat.shown.changes : (chat.shown?.tools ?? []).filter(t => !["run_shell", "read_file", "write_file"].includes(t) && !(chat.liveShown && chat.widgetFor[t]))
                            Rectangle {
                                required property string modelData
                                width: chip.implicitWidth + 16
                                height: 24
                                radius: 6
                                color: "#2c5240"
                                Text {
                                    id: chip
                                    anchors.centerIn: parent
                                    text: modelData
                                    color: "#9fe3bb"
                                    font.family: vt323.name
                                    font.pixelSize: 16
                                }
                            }
                        }
                    }
                }
            }
            // more text below: the last line fades out instead of being cut
            Rectangle {
                x: replyView.x
                y: replyView.y + replyView.height - height
                width: replyView.width
                height: 22
                visible: !replyView.atYEnd
                gradient: Gradient {
                    GradientStop { position: 0; color: Qt.alpha(screen.color, 0) }
                    GradientStop { position: 1; color: screen.color }
                }
            }
        }

        // The live cards of the exchange shown last, under the screen. Closed, a 44 px band; an open card is
        // given its height (down to a screen that still shows a few lines), the screen's text scrolls meanwhile
        DFlickable {
            id: cards
            width: parent.width
            height: right.height - y
            visible: chat.liveWidgets.length > 0
            contentHeight: cardsCol.height
            clip: true
            // one card: a line across; several: DMS's carousel (DCarousel), the card in focus wide, the others
            // narrower; a click on a narrow card scrolls it into focus.
            // An open card leaves the carousel: it grows from its slot to the strip's full width (container transform)
            Item {
                id: cardsCol
                readonly property var names: ["network", "audio", "screen", "power"].filter(n => chat.liveWidgets.includes(n))
                // the card open across the strip, if any
                property string open: ""
                readonly property string across: names.includes(open) ? open : names.length === 1 ? names[0] : ""
                // the strip's height once the open card has grown (the screen makes room for it)
                readonly property real need: single.item?.full ? single.item.fullHeight : 44
                // where the open card comes from in the carousel, 0 to 1 while it grows to the full width
                property real fromX: 0
                property real fromWidth: width
                property real grown: 1
                function compFor(name) {
                    return ({ "network": netComp, "audio": audioComp, "screen": screenComp, "power": powerComp })[name] ?? null;
                }
                function openFrom(name, slot) {
                    const p = slot.mapToItem(cardsCol, 0, 0);
                    fromX = p.x;
                    fromWidth = slot.width;
                    open = name;
                    grown = 0;
                    grow.to = 1;
                    grow.restart();
                    single.item.full = true;
                }
                function close() {
                    if (single.item)
                        single.item.full = false;
                }
                width: cards.width
                height: single.item ? single.item.height : names.length > 1 ? carousel.height : 0

                DAnim {
                    id: grow
                    target: cardsCol
                    property: "grown"
                    duration: Style.expressiveDurations.expressiveDefaultSpatial
                    easing.bezierCurve: Style.expressiveCurves.expressiveDefaultSpatial
                    // folded back into its slot: the carousel takes over
                    onFinished: if (to === 0)
                        cardsCol.open = ""
                }
                Loader {
                    id: single
                    x: cardsCol.fromX * (1 - cardsCol.grown)
                    width: cardsCol.fromWidth + (cardsCol.width - cardsCol.fromWidth) * cardsCol.grown
                    active: cardsCol.across !== ""
                    sourceComponent: active ? cardsCol.compFor(cardsCol.across) : null
                }
                Connections {
                    target: single.item
                    function onFullChanged() {
                        // closed while several cards show: it folds back into its slot first
                        if (!single.item.full && cardsCol.names.length > 1) {
                            grow.to = 0;
                            grow.restart();
                        } else {
                            cardsCol.open = single.item.full ? cardsCol.across : "";
                        }
                    }
                }
                // M3's hero layout on DMS's carousel: the card in focus large, the others pills (two cards: the other one
                // keeps its title). The stock multi-browse keylines never let a middle card of 3 or 4 grow, so a click
                // could not bring it into focus. One wheel notch (DCarousel steps by itemWidth + spacing) moves one card.
                DCarousel {
                    id: carousel
                    readonly property real stride: itemWidth + spacing
                    // the card in focus, fractional while it moves
                    readonly property real at: (contentX - originX) / stride
                    readonly property real medium: count === 2 ? 140 : smallItemWidth
                    readonly property real large: width - (count - 1) * spacing - medium - (count - 2) * smallItemWidth
                    function sizeAt(i) {
                        const d = Math.abs(i - at);
                        return d < 1 ? large + (medium - large) * d : medium + (smallItemWidth - medium) * Math.min(1, d - 1);
                    }
                    function xAt(i) {
                        let x = 0;
                        for (let k = 0; k < i; k++)
                            x += sizeAt(k) + spacing;
                        return x;
                    }
                    function focusOn(i) {
                        scrollTo.to = originX + Math.max(0, Math.min(count - 1, i)) * stride;
                        scrollTo.restart();
                    }
                    width: parent.width
                    height: 44
                    visible: cardsCol.names.length > 1 && !single.item
                    // kept while a card is open, so the carousel comes back where it was
                    model: cardsCol.names.length > 1 ? cardsCol.names : []
                    // the pill is a 44 px touch target
                    smallItemWidth: 44
                    spacing: 8
                    // every card stays loaded, its pill drawn wherever the focus is
                    displayMarginBeginning: count * stride
                    displayMarginEnd: count * stride
                    // room to scroll the last card into focus
                    footer: Item {
                        width: carousel.width - carousel.itemWidth
                    }
                    // a touchpad stops between two cards: settle on the nearest
                    onContentXChanged: if (!scrollTo.running && !moving)
                        settle.restart()
                    onMovementEnded: settle.restart()
                    Timer {
                        id: settle
                        interval: 150
                        onTriggered: if (Math.abs(carousel.at - Math.round(carousel.at)) > 0.01)
                            carousel.focusOn(Math.round(carousel.at))
                    }
                    DAnim {
                        id: scrollTo
                        target: carousel
                        property: "contentX"
                        duration: Style.expressiveDurations.expressiveDefaultSpatial
                        easing.bezierCurve: Style.expressiveCurves.expressiveDefaultSpatial
                    }
                    delegate: Item {
                        id: cardSlot
                        required property string modelData
                        required property int index
                        width: carousel.itemWidth
                        height: carousel.height
                        Loader {
                            id: slotCard
                            x: carousel.xAt(cardSlot.index) - (cardSlot.x - carousel.contentX)
                            width: carousel.sizeAt(cardSlot.index)
                            sourceComponent: cardsCol.compFor(cardSlot.modelData)
                            onLoaded: item.inRow = true
                        }
                        Binding {
                            target: slotCard.item
                            property: "pill"
                            value: slotCard.width < 90
                            when: slotCard.item !== null
                        }
                        Binding {
                            target: slotCard.item
                            property: "focused"
                            value: Math.round(carousel.at) === cardSlot.index
                            when: slotCard.item !== null
                        }
                        Connections {
                            target: slotCard.item
                            function onPicked() {
                                carousel.focusOn(cardSlot.index);
                            }
                            function onOpenRequested() {
                                cardsCol.openFrom(cardSlot.modelData, slotCard);
                            }
                        }
                    }
                }
            }
            Component {
                id: netComp
                NetworkWidget {
                    width: parent?.width ?? 0
                    onKept: (k, v) => chat.overrode(k, v)
                }
            }
            Component {
                id: audioComp
                AudioWidget {
                    width: parent?.width ?? 0
                    onKept: (k, v) => chat.overrode(k, v)
                }
            }
            Component {
                id: screenComp
                ScreenWidget {
                    width: parent?.width ?? 0
                    onKept: (k, v) => chat.overrode(k, v)
                }
            }
            Component {
                id: powerComp
                PowerWidget {
                    width: parent?.width ?? 0
                    onKept: (k, v) => chat.overrode(k, v)
                }
            }
        }
    }

    // The composer, at the foot of the sheet, in two parts: an opaque card where you write (it grows
    // with the text), with its tools under the text, and a see-through strip under it with the numbers
    // of the exchange shown and the mic. While you talk, the level replaces the text.
    Column {
        id: bottomBar
        x: 22
        width: parent.width - 44
        y: parent.height - 14 - height
        // the strip tucks under the card
        spacing: -14

        Rectangle {
            id: card
            z: 1
            width: parent.width
            height: cardCol.implicitHeight + 20
            radius: 14
            color: Theme.surfaceContainer
            border.width: 1
            border.color: input.activeFocus ? Qt.alpha(Theme.primary, 0.35) : Qt.alpha(Theme.outline, 0.18)
            Behavior on border.color {
                ColorAnimation {
                    duration: 160
                }
            }
            // a picture dropped anywhere on the composer joins the message
            DropArea {
                anchors.fill: parent
                onDropped: drop => chat.attach(drop.urls.map(u => decodeURIComponent(u.toString().replace(/^file:\/\//, ""))))
            }
            Column {
                id: cardCol
                x: 16
                y: 10
                width: parent.width - 32
                spacing: 6

                // the pictures that go with the message; × takes one away
                Flow {
                    width: parent.width
                    spacing: 8
                    visible: chat.images.length > 0
                    topPadding: 4
                    Repeater {
                        model: chat.images
                        Item {
                            required property string modelData
                            required property int index
                            width: 64
                            height: 48
                            Image {
                                anchors.fill: parent
                                source: "file://" + modelData
                                fillMode: Image.PreserveAspectCrop
                                sourceSize.width: 128
                                asynchronous: true
                                layer.enabled: true
                            }
                            Rectangle {
                                anchors.fill: parent
                                color: "transparent"
                                radius: 8
                                border.width: 1
                                border.color: Qt.alpha(Theme.outline, 0.4)
                            }
                            Rectangle {
                                x: parent.width - 12
                                y: -6
                                width: 18
                                height: 18
                                radius: 9
                                color: Theme.surfaceContainerHighest
                                DIcon {
                                    anchors.centerIn: parent
                                    name: "close"
                                    size: 12
                                    color: Theme.surfaceText
                                }
                                MouseArea {
                                    anchors.fill: parent
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: chat.images = chat.images.filter((_, i) => i !== index)
                                }
                            }
                        }
                    }
                }

                // the text (or the level while you talk), the mic on its right
                Item {
                    width: parent.width
                    height: Math.max(36, Math.min(input.contentHeight, 120))
                    Flickable {
                        id: inputView
                        anchors.left: parent.left
                        anchors.right: micBtn.left
                        anchors.rightMargin: 8
                        height: parent.height
                        contentHeight: input.contentHeight
                        clip: true
                        boundsBehavior: Flickable.StopAtBounds
                        visible: !chat.listening
                        TextEdit {
                            id: input
                            width: inputView.width
                            height: Math.max(36, contentHeight)
                            verticalAlignment: TextEdit.AlignVCenter
                            wrapMode: TextEdit.Wrap
                            color: Theme.surfaceText
                            selectionColor: Theme.primary
                            selectedTextColor: Theme.onPrimary
                            font.pixelSize: Theme.fontSizeMedium
                            focus: true
                            onCursorRectangleChanged: {
                                if (cursorRectangle.y < inputView.contentY)
                                    inputView.contentY = cursorRectangle.y;
                                else if (cursorRectangle.y + cursorRectangle.height > inputView.contentY + inputView.height)
                                    inputView.contentY = cursorRectangle.y + cursorRectangle.height - inputView.height;
                            }
                            Text {
                                anchors.verticalCenter: parent.verticalCenter
                                visible: !input.text && !input.preeditText
                                text: !socket.connected ? "BMO is waking up…" : chat.asks.length ? "Enter to allow, Esc to deny" : "Write to BMO…"
                                color: Theme.surfaceVariantText
                                font: input.font
                            }
                            // Space held a moment on an empty field talks; a tap, or Space in text being
                            // written (an input method may still hold it as preedit), is a space
                            Timer {
                                id: hold
                                interval: 250
                                onTriggered: {
                                    chat.listenAsked = true;
                                    chat.listen(true);
                                }
                            }
                            Keys.priority: Keys.BeforeItem
                            Keys.onPressed: event => {
                                if (event.key === Qt.Key_Space && (chat.listening || chat.listenAsked || hold.running)) {
                                    event.accepted = true;
                                } else if (event.key === Qt.Key_Space && input.text === "" && input.preeditText === "") {
                                    // the first press can arrive marked as a repeat, so any press counts
                                    hold.start();
                                    event.accepted = true;
                                } else if (event.key === Qt.Key_V && (event.modifiers & Qt.ControlModifier)) {
                                    // a copied picture (or picture files) joins the message; text pastes as usual
                                    paste.running = true;
                                    event.accepted = true;
                                } else if ((event.key === Qt.Key_Return || event.key === Qt.Key_Enter) && (event.modifiers & Qt.ShiftModifier)) {
                                    input.insert(input.cursorPosition, "\n");
                                    event.accepted = true;
                                } else if ((event.key === Qt.Key_Return || event.key === Qt.Key_Enter) && chat.asks.length && input.text === "") {
                                    chat.answer(true);
                                    event.accepted = true;
                                } else if (event.key === Qt.Key_Escape && chat.asks.length) {
                                    chat.answer(false);
                                    event.accepted = true;
                                } else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) {
                                    chat.sendField();
                                    event.accepted = true;
                                } else if (event.key === Qt.Key_Escape) {
                                    if (chat.listening)
                                        chat.cancelListen();
                                    else if (modelMenu.open || sourceMenu.open)
                                        modelMenu.open = sourceMenu.open = false;
                                    else if (input.text || chat.images.length) {
                                        input.text = "";
                                        chat.images = [];
                                    } else if (!chat.windowed)
                                        chat.controller?.requestCollapse();
                                    event.accepted = true;
                                } else if ((event.key === Qt.Key_Up && input.cursorRectangle.y < input.cursorRectangle.height) || (event.key === Qt.Key_Down && chat.recall >= 0 && input.cursorRectangle.y + input.cursorRectangle.height >= input.contentHeight - 1)) {
                                    // ↑ / ↓ walk back through what you asked, like a shell; past the newest, the field is as you left it
                                    const asks = chat.exchanges.map(e => e.ask).filter((a, i, l) => a && a !== l[i - 1]);
                                    if (chat.recall < 0 && (event.key === Qt.Key_Down || !asks.length || (input.text && input.text.indexOf("\n") >= 0)))
                                        return;
                                    if (chat.recall < 0)
                                        chat.recallDraft = input.text;
                                    const n = Math.max(-1, Math.min(asks.length - 1, chat.recall + (event.key === Qt.Key_Up ? 1 : -1)));
                                    chat.recall = n;
                                    input.text = n < 0 ? chat.recallDraft : asks[asks.length - 1 - n];
                                    input.cursorPosition = input.text.length;
                                    event.accepted = true;
                                } else if ((event.key === Qt.Key_Left || event.key === Qt.Key_Right) && input.text === "") {
                                    chat.selected = Math.max(0, Math.min(chat.exchanges.length - 1, chat.selected + (event.key === Qt.Key_Left ? -1 : 1)));
                                    event.accepted = true;
                                }
                            }
                            Keys.onReleased: event => {
                                if (event.key !== Qt.Key_Space || event.isAutoRepeat)
                                    return;
                                if (hold.running) {
                                    hold.stop();
                                    event.accepted = true;
                                } else if (chat.listening || chat.listenAsked) {
                                    chat.listen(false);
                                    chat.listenAsked = false;
                                    event.accepted = true;
                                }
                            }
                        }
                    }
                    // while you talk: your level and the time
                    Row {
                        anchors.left: parent.left
                        anchors.right: micBtn.left
                        anchors.rightMargin: 14
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 12
                        visible: chat.listening
                        LevelBars {
                            anchors.verticalCenter: parent.verticalCenter
                            width: parent.width - clock.width - 10
                            height: 28
                            levels: chat.levels
                            // as many bars as the width holds
                            count: Math.max(8, Math.floor((width + spacing) / (barWidth + spacing)))
                            color: Theme.primary
                        }
                        Text {
                            id: clock
                            anchors.verticalCenter: parent.verticalCenter
                            property real now: Date.now()
                            Timer {
                                running: chat.listening
                                interval: 250
                                repeat: true
                                onTriggered: clock.now = Date.now()
                            }
                            text: { const s = Math.max(0, Math.floor((clock.now - chat.listenStart) / 1000)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
                            color: Theme.primary
                            font.pixelSize: 13
                            font.weight: Font.Bold
                        }
                    }
                    Rectangle {
                        id: micBtn
                        anchors.right: parent.right
                        anchors.verticalCenter: parent.verticalCenter
                        width: 34
                        height: 34
                        radius: 8
                        color: chat.listening ? Theme.primary : micMouse.containsMouse ? Theme.surfaceContainerHigh : "transparent"
                        DIcon {
                            anchors.centerIn: parent
                            name: chat.muted ? "mic_off" : "mic"
                            size: 19
                            color: chat.listening ? Theme.onPrimary : chat.muted ? Theme.error : Theme.surfaceVariantText
                        }
                        // a click talks until the next click
                        MouseArea {
                            id: micMouse
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: chat.listen(!chat.listening)
                        }
                    }
                }

                // the tools: attach, then the speed, the model and send
                Row {
                    width: parent.width
                    height: 34
                    spacing: 4
                    component Tool: Rectangle {
                        id: tool
                        property string icon
                        property string label
                        property bool on: false
                        property bool framed: false
                        signal clicked
                        anchors.verticalCenter: parent.verticalCenter
                        width: toolRow.implicitWidth + 20
                        height: 32
                        radius: 8
                        color: on ? Qt.alpha(Theme.primary, 0.14) : toolMouse.containsMouse ? Theme.surfaceContainerHigh : "transparent"
                        border.width: framed ? 1 : 0
                        border.color: Qt.alpha(Theme.outline, 0.35)
                        Row {
                            id: toolRow
                            anchors.centerIn: parent
                            spacing: 6
                            DIcon {
                                anchors.verticalCenter: parent.verticalCenter
                                visible: tool.icon !== ""
                                name: tool.icon
                                size: 17
                                color: tool.on ? Theme.primary : Theme.surfaceText
                            }
                            Text {
                                anchors.verticalCenter: parent.verticalCenter
                                visible: tool.label !== ""
                                text: tool.label
                                color: tool.on ? Theme.primary : Theme.surfaceText
                                font.pixelSize: 13
                                font.weight: Font.DemiBold
                            }
                        }
                        MouseArea {
                            id: toolMouse
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: tool.clicked()
                        }
                    }
                    Tool {
                        icon: "attach_file"
                        onClicked: pick.running = true
                    }
                    Item {
                        width: parent.width - parent.children[0].width - fastTool.width - modelTool.width - sendTool.width - 4 * parent.spacing
                        height: 1
                    }
                    Tool {
                        id: fastTool
                        icon: "bolt"
                        label: "Fast"
                        on: chat.fast
                        onClicked: chat.setConfig({ "fast": !chat.fast })
                    }
                    Tool {
                        id: modelTool
                        label: (chat.models.find(m => m.id === chat.model)?.name ?? chat.model) + "  ▾"
                        framed: true
                        onClicked: modelMenu.open = !modelMenu.open
                    }
                    Rectangle {
                        id: sendTool
                        anchors.verticalCenter: parent.verticalCenter
                        readonly property bool ready: socket.connected && (input.text.trim().length > 0 || chat.images.length > 0)
                        width: 36
                        height: 32
                        radius: 8
                        color: ready ? Theme.primary : "transparent"
                        Behavior on color {
                            ColorAnimation {
                                duration: 160
                            }
                        }
                        DIcon {
                            anchors.centerIn: parent
                            name: "send"
                            size: 18
                            filled: sendTool.ready
                            color: sendTool.ready ? Theme.onPrimary : Theme.surfaceVariantText
                        }
                        MouseArea {
                            anchors.fill: parent
                            enabled: sendTool.ready
                            cursorShape: Qt.PointingHandCursor
                            onClicked: chat.sendField()
                        }
                    }
                }
            }

        }

        // the see-through strip: the numbers of the exchange shown, then the mic and the language
        Rectangle {
            width: parent.width
            height: 34 + 14
            radius: 14
            color: Qt.alpha(Theme.surfaceText, 0.02)
            border.width: 1
            border.color: Qt.alpha(Theme.outline, 0.12)
            Row {
                anchors.left: parent.left
                anchors.leftMargin: 16
                anchors.bottom: parent.bottom
                height: 34
                spacing: 0
                Repeater {
                    model: chat.info
                    Item {
                        id: seg
                        required property var modelData
                        required property int index
                        anchors.verticalCenter: parent.verticalCenter
                        width: segRow.implicitWidth
                        height: 20
                    Row {
                        id: segRow
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 6
                        // a hairline between segments
                        Rectangle {
                            anchors.verticalCenter: parent.verticalCenter
                            visible: seg.index > 0
                            width: 1
                            height: 12
                            color: Qt.alpha(Theme.outline, 0.3)
                        }
                        Item {
                            visible: seg.index > 0
                            width: 6
                            height: 1
                        }
                        DIcon {
                            anchors.verticalCenter: parent.verticalCenter
                            visible: !!seg.modelData.icon
                            name: seg.modelData.icon ?? ""
                            size: 14
                            color: Theme.surfaceVariantText
                        }
                        // the context as a small ring that fills
                        Shape {
                            anchors.verticalCenter: parent.verticalCenter
                            visible: seg.modelData.ring !== undefined
                            width: 14
                            height: 14
                            preferredRendererType: Shape.CurveRenderer
                            ShapePath {
                                strokeColor: Qt.alpha(Theme.outline, 0.35)
                                strokeWidth: 2
                                fillColor: "transparent"
                                PathAngleArc { centerX: 7; centerY: 7; radiusX: 5.5; radiusY: 5.5; startAngle: 0; sweepAngle: 360 }
                            }
                            ShapePath {
                                strokeColor: Theme.primary
                                strokeWidth: 2
                                fillColor: "transparent"
                                capStyle: ShapePath.RoundCap
                                PathAngleArc { centerX: 7; centerY: 7; radiusX: 5.5; radiusY: 5.5; startAngle: -90; sweepAngle: 360 * Math.max(0.02, seg.modelData.ring ?? 0) }
                            }
                        }
                        Text {
                            anchors.verticalCenter: parent.verticalCenter
                            text: seg.modelData.value
                            color: Theme.surfaceText
                            font.pixelSize: 12
                            font.weight: Font.DemiBold
                            font.features: { "tnum": 1 }
                        }
                        Text {
                            anchors.verticalCenter: parent.verticalCenter
                            visible: seg.modelData.unit !== ""
                            text: seg.modelData.unit
                            color: Theme.surfaceVariantText
                            font.pixelSize: 11
                        }
                        Item {
                            width: 6
                            height: 1
                        }
                    }
                        HoverHandler {
                            id: segHover
                        }
                        // what the hover tells more, above the segment
                        Rectangle {
                            visible: segHover.hovered
                            z: 10
                            y: -height - 12
                            width: tipText.implicitWidth + 16
                            height: 24
                            radius: 6
                            color: Theme.surfaceContainerHighest
                            border.width: 1
                            border.color: Qt.alpha(Theme.outline, 0.25)
                            Text {
                                id: tipText
                                anchors.centerIn: parent
                                text: seg.modelData.tip
                                color: Theme.surfaceText
                                font.pixelSize: 11
                            }
                        }
                    }
                }
            }
            Row {
                id: micInfo
                anchors.right: parent.right
                anchors.rightMargin: 12
                anchors.bottom: parent.bottom
                height: 34
                spacing: 8
                Text {
                    anchors.verticalCenter: parent.verticalCenter
                    visible: chat.warn !== ""
                    text: chat.warn === "clip" ? "clipping: turn the mic down" : "mic too quiet: turn it up"
                    color: Theme.error
                    font.pixelSize: 12
                    font.weight: Font.DemiBold
                }
                // the mic: its name in the hover, so the numbers keep the room
                DIcon {
                    anchors.verticalCenter: parent.verticalCenter
                    name: chat.muted ? "mic_off" : "mic"
                    size: 14
                    color: chat.muted ? Theme.error : Theme.surfaceVariantText
                    HoverHandler {
                        id: micHover
                        cursorShape: Qt.PointingHandCursor
                    }
                    TapHandler {
                        onTapped: sourceMenu.open = !sourceMenu.open
                    }
                    Rectangle {
                        visible: micHover.hovered && !sourceMenu.open
                        z: 10
                        anchors.right: parent.right
                        y: -height - 12
                        width: micTip.implicitWidth + 16
                        height: 24
                        radius: 6
                        color: Theme.surfaceContainerHighest
                        border.width: 1
                        border.color: Qt.alpha(Theme.outline, 0.25)
                        Text {
                            id: micTip
                            anchors.centerIn: parent
                            text: AudioService.displayName(AudioService.source)
                            color: Theme.surfaceText
                            font.pixelSize: 11
                        }
                    }
                }
                Rectangle {
                    anchors.verticalCenter: parent.verticalCenter
                    width: langText.implicitWidth + 12
                    height: 20
                    radius: 5
                    color: Theme.surfaceContainerHigh
                    Text {
                        id: langText
                        anchors.centerIn: parent
                        text: chat.lang.toUpperCase()
                        color: Theme.surfaceText
                        font.pixelSize: 11
                        font.weight: Font.Bold
                    }
                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: chat.langRequested(({ "fr": "en", "en": "auto", "auto": "fr" })[chat.lang])
                    }
                }
            }
        }
    }

    // a click anywhere else closes the menu
    }

    MouseArea {
        anchors.fill: parent
        z: 99
        visible: modelMenu.open || sourceMenu.open
        onClicked: modelMenu.open = sourceMenu.open = false
    }
    // the models: Claude's, then what else was found on the PC (not wired yet)
    GlassMenu {
        id: modelMenu
        backdrop: stage
        x: bottomBar.x + card.width - 50 - width
        y: bottomBar.y + card.height - 46 - height
        MenuTitle {
            text: "Model"
        }
        Repeater {
            model: chat.models.concat(chat.others)
            Rectangle {
                required property var modelData
                readonly property bool here: modelData.id === chat.model
                readonly property bool soon: !!modelData.soon
                width: parent.width
                height: 48
                radius: 10
                color: rowMouse.containsMouse && !soon ? Qt.alpha(Theme.surfaceText, 0.06) : "transparent"
                opacity: soon ? 0.45 : 1
                Rectangle {
                    id: mBadge
                    anchors.left: parent.left
                    anchors.leftMargin: 8
                    anchors.verticalCenter: parent.verticalCenter
                    width: 32
                    height: 32
                    radius: 16
                    color: here ? Theme.primary : Theme.surfaceContainerHighest
                    DIcon {
                        anchors.centerIn: parent
                        name: soon ? "schedule" : /opus/i.test(modelData.name) ? "neurology" : /haiku/i.test(modelData.name) ? "bolt" : "auto_awesome"
                        size: 16
                        color: here ? Theme.onPrimary : Theme.surfaceVariantText
                    }
                }
                Column {
                    anchors.left: mBadge.right
                    anchors.leftMargin: 12
                    anchors.right: mCheck.left
                    anchors.rightMargin: 8
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 1
                    Text {
                        width: parent.width
                        text: modelData.name
                        elide: Text.ElideRight
                        color: Theme.surfaceText
                        font.pixelSize: 13
                        font.weight: here ? Font.DemiBold : Font.Medium
                    }
                    Text {
                        width: parent.width
                        text: soon ? "Soon" : modelData.about ?? ""
                        elide: Text.ElideRight
                        color: here ? Theme.primary : Theme.surfaceVariantText
                        font.pixelSize: 11
                    }
                }
                DIcon {
                    id: mCheck
                    anchors.right: parent.right
                    anchors.rightMargin: 8
                    anchors.verticalCenter: parent.verticalCenter
                    name: "check"
                    size: 18
                    color: Theme.primary
                    opacity: here ? 1 : 0
                }
                MouseArea {
                    id: rowMouse
                    anchors.fill: parent
                    hoverEnabled: true
                    enabled: !soon
                    cursorShape: Qt.PointingHandCursor
                    onClicked: {
                        chat.setConfig({ "model": modelData.id });
                        chat.modelRequested(modelData.id);
                        modelMenu.open = false;
                        input.forceActiveFocus();
                    }
                }
            }
        }
    }

    // The microphone menu: mute and volume on top, then the sources DMS shows in its input panel
    // (hidden ones left out); a click makes one the default.
    GlassMenu {
        id: sourceMenu
        backdrop: stage
        // above the strip, its right edge on the field's
        x: bottomBar.x + bottomBar.width - width
        y: bottomBar.y + bottomBar.height - 44 - height
    // title and mute
        Item {
            width: parent.width
            height: 40
            Text {
                anchors.left: parent.left
                anchors.leftMargin: 8
                anchors.verticalCenter: parent.verticalCenter
                text: "Microphone"
                color: Theme.surfaceText
                font.pixelSize: 13
                font.weight: Font.DemiBold
            }
            Rectangle {
                anchors.right: parent.right
                anchors.rightMargin: 8
                anchors.verticalCenter: parent.verticalCenter
                width: muteRow.implicitWidth + 20
                height: 28
                radius: 14
                color: chat.muted ? Qt.alpha(Theme.error, 0.16) : muteMouse.containsMouse ? Theme.surfaceContainerHigh : "transparent"
                border.width: 1
                border.color: chat.muted ? Qt.alpha(Theme.error, 0.4) : Qt.alpha(Theme.outline, 0.25)
                Row {
                    id: muteRow
                    anchors.centerIn: parent
                    spacing: 6
                    DIcon {
                        anchors.verticalCenter: parent.verticalCenter
                        name: chat.muted ? "mic_off" : "mic"
                        size: 14
                        color: chat.muted ? Theme.error : Theme.surfaceVariantText
                    }
                    Text {
                        anchors.verticalCenter: parent.verticalCenter
                        text: chat.muted ? "Muted" : "Mute"
                        color: chat.muted ? Theme.error : Theme.surfaceVariantText
                        font.pixelSize: 12
                    }
                }
                MouseArea {
                    id: muteMouse
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: AudioService.toggleMicMute()
                }
            }
        }
        // the volume, its value written beside it (the slider's own bubble would cover the title row)
        Item {
            width: parent.width
            height: 40
            DSlider {
                x: 8
                width: parent.width - 16 - 48
                height: 40
                minimum: 0
                maximum: 100
                value: AudioService.sourceVolumePercent
                startIcon: "mic"
                showValue: false
                enabled: !chat.muted
                onSliderValueChanged: v => AudioService.setMicVolume(v)
            }
            Text {
                anchors.right: parent.right
                anchors.rightMargin: 8
                anchors.verticalCenter: parent.verticalCenter
                width: 40
                horizontalAlignment: Text.AlignRight
                text: AudioService.sourceVolumePercent + "%"
                color: chat.muted ? Theme.surfaceVariantText : Theme.surfaceText
                font.pixelSize: 12
                font.weight: Font.DemiBold
                font.features: { "tnum": 1 }
            }
        }
        MenuRule {}
    Repeater {
            model: {
                const hidden = SessionData.hiddenInputDeviceNames ?? [];
                return AudioService.allNodes.filter(n => n.audio && !n.isSink && !n.isStream && !hidden.includes(n.name));
            }
            Rectangle {
                required property var modelData
                readonly property bool here: modelData === AudioService.source
                width: parent.width
                height: 48
                radius: 10
                color: srcMouse.containsMouse ? Qt.alpha(Theme.surfaceText, 0.06) : "transparent"
                Rectangle {
                    id: srcBadge
                    anchors.left: parent.left
                    anchors.leftMargin: 8
                    anchors.verticalCenter: parent.verticalCenter
                    width: 32
                    height: 32
                    radius: 16
                    color: here ? Theme.primary : Theme.surfaceContainerHighest
                    DIcon {
                        anchors.centerIn: parent
                        name: /usb|scarlett|focusrite|interface/i.test(modelData.name + modelData.description) ? "settings_input_component" : /blue|headset|bluez/i.test(modelData.name) ? "headset_mic" : /webcam|camera|video/i.test(modelData.name + modelData.description) ? "videocam" : "mic"
                        size: 16
                        color: here ? Theme.onPrimary : Theme.surfaceVariantText
                    }
                }
                Column {
                    anchors.left: srcBadge.right
                    anchors.leftMargin: 12
                    anchors.right: srcCheck.left
                    anchors.rightMargin: 8
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 1
                    Text {
                        width: parent.width
                        text: AudioService.displayName(modelData)
                        elide: Text.ElideRight
                        color: Theme.surfaceText
                        font.pixelSize: 13
                        font.weight: here ? Font.DemiBold : Font.Medium
                    }
                    Text {
                        width: parent.width
                        text: here ? "In use" : "Available"
                        color: here ? Theme.primary : Theme.surfaceVariantText
                        font.pixelSize: 11
                    }
                }
                DIcon {
                    id: srcCheck
                    anchors.right: parent.right
                    anchors.rightMargin: 8
                    anchors.verticalCenter: parent.verticalCenter
                    name: "check"
                    size: 18
                    color: Theme.primary
                    opacity: here ? 1 : 0
                }
                MouseArea {
                    id: srcMouse
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: {
                        if (modelData?.name)
                            AudioService.setDefaultSourceByName(modelData.name);
                        sourceMenu.open = false;
                        input.forceActiveFocus();
                    }
                }
            }
        }
    }

    // Ctrl+V: a copied picture is saved and attached, copied picture files are attached, else the text pastes
    Process {
        id: paste
        command: ["sh", "-c", "t=$(wl-paste -l 2>/dev/null); if printf '%s\\n' \"$t\" | grep -q '^image/png'; then f=\"$XDG_RUNTIME_DIR/heybmo-paste-$(date +%s%N).png\"; wl-paste -t image/png > \"$f\" && echo \"$f\"; elif printf '%s\\n' \"$t\" | grep -q '^text/uri-list'; then wl-paste -t text/uri-list | tr -d '\\r' | sed -n 's#^file://##p'; fi"]
        stdout: StdioCollector {
            onStreamFinished: {
                const files = text.split("\n").map(s => decodeURIComponent(s.trim())).filter(s => s);
                if (!chat.attach(files))
                    input.paste();
            }
        }
    }
    // the paper clip: pick pictures
    Process {
        id: pick
        command: ["zenity", "--file-selection", "--multiple", "--separator=\n", "--title=Pictures for BMO", "--file-filter=Images | *.png *.jpg *.jpeg *.gif *.webp"]
        stdout: StdioCollector {
            onStreamFinished: chat.attach(text.split("\n").filter(s => s))
        }
    }
}

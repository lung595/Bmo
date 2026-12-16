pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.Services
import "../chat"
import "talk.mjs" as Talk

// Talk mode (Super+Space, `dms ipc call heybmo talk`, shared/shortcut.ts): held, BMO listens; let go, your words wait
// in the Island to be read and fixed; Enter sends them; his answer shows small, or he says it, and the Island closes
// by itself. A tap opens DMS's launcher, as the key did before. The state, with no view: the Island's sheet
// (TalkSheet.qml) reads it and calls it. Its Client lives only while talk mode is on, on the daemon's one conversation,
// so the chat shows the same exchanges. niri fires a bind on press only: while the keys are held, a 1 px layer takes the
// keyboard to see Super let go (Space's release never comes). Whenever BMO speaks aloud with no chat on screen (talk
// mode's answer or any other), the closed Island shows him speaking (voiced: VoicePill.qml in IslandSlot's folded face).
Item {
    id: talk

    // IslandSlot, and the sheet talk mode lends it
    required property var island
    property Component sheet
    // the plugin's settings (Store): the Client follows them as the chat's does
    property var store: null
    // Presence: his voice heard on the daemon's line whether talk mode is on or not (no Client of its own)
    property var presence: null
    // he speaks, or did a moment ago (talk.mjs voiceHolds): his pill shows in the closed Island; quietAt: when his
    // voice last ended
    property bool voiced: false
    property real quietAt: 0

    // idle, pressed (held, nothing drawn yet: it may be a tap) and the states of talk.mjs
    property string mode: "idle"
    readonly property var client: link.item
    // the press: when, when Super was let go (0: not yet), when the catcher had the keyboard (0: not yet); the state
    // it came from (Super+Space held in review adds to the words)
    property real pressAt: 0
    property real releaseAt: 0
    property real focusAt: 0
    property string from: "idle"
    readonly property bool holding: mode === "pressed" || mode === "listening" || mode === "waking"
    // the field's words, and what whisper heard of them (the dictionary learns from your fixes)
    property string words: ""
    property string heard: ""
    property string before: ""
    // what was sent and the reply, its kind when it is too rich for the sheet (talk.mjs kindOf); he said it aloud
    property string said: ""
    property string reply: ""
    property var kind: null
    property bool spoke: false
    // the daemon's error while listening (micbusy)
    property string problem: ""
    // Esc or a click elsewhere while he works: the sheet hides, BMO keeps going and it comes back for his answer
    property bool hidden: false
    property bool sawBusy: false
    // Open chat, See, Open: the plugin puts the chat in the Island in the sheet's place
    signal chatAsked

    visible: false

    function step(event) {
        mode = Talk.next(mode, event);
    }
    // the sheet in the Island; keys: it takes the keyboard (Esc, the field, Allow and Deny)
    function show(keys) {
        hidden = false;
        island.sheet = sheet;
        const r = island.open(keys);
        if (r !== "shown") {
            ToastService.showError("BMO: " + r);
            drop();
        }
    }
    // back to idle; the Island closes when it still shows talk mode
    function close() {
        const mine = island.sheet === sheet;
        drop();
        if (mine)
            island.close();
    }
    function drop() {
        if (client?.listening || client?.listenAsked)
            client.cancelListen();
        mode = "idle";
        hidden = false;
        sawBusy = false;
        later.stop();
    }

    // DMS's launcher is open (its Island or its own layer)
    function launcherOpen() {
        if (typeof PopoutService !== "undefined" && PopoutService.dankLauncherV2Modal?.spotlightOpen === true)
            return true;
        const c = island.islandOf(island.focusedName())?.controller;
        return c?.expanded === true && c.activeActivity === "launcher";
    }

    // Super+Space went down
    function press() {
        // shortcut: with DMS's launcher open, Super+Space does nothing (it no longer closes it: Esc does), until the
        // launcher's own dictation comes
        if (launcherOpen())
            return "launcher open";
        // a second press while held: the first one's release never came (let go before BMO had the keys)
        if (holding) {
            letGo();
            return mode;
        }
        if (Talk.next(mode, "press") === mode)
            return mode;
        from = mode;
        before = mode === "review" ? words : "";
        if (mode !== "review")
            heard = "";
        client?.hush();
        step("press");
        pressAt = Date.now();
        releaseAt = 0;
        focusAt = 0;
        later.stop();
        decide();
        return "listening";
    }
    function startListen() {
        if (!client?.connected || client.listening || client.listenAsked)
            return;
        client.listenAsked = true;
        client.listen(true);
    }
    // the catcher has the keyboard, or Super (any key) was let go or the keyboard went elsewhere
    function gotKeys() {
        if (!focusAt)
            focusAt = Date.now();
        decide();
    }
    function letGo() {
        if (holding && !releaseAt) {
            releaseAt = Date.now();
            decide();
        }
    }
    // the press read as a tap or a hold (talk.mjs pressOutcome), the recording started once BMO is up, the minute's limit
    function decide() {
        if (!holding)
            return;
        startListen();
        const now = Date.now(), o = Talk.pressOutcome(pressAt, releaseAt, focusAt, now);
        if (o === "tap")
            return tap();
        if (mode === "pressed" && o !== "wait") {
            step(client?.connected ? "show" : "wake");
            show(false);
        }
        if (mode === "waking" && client?.listening)
            step("up");
        if (o === "end" || now - pressAt >= Talk.HOLD_MS)
            release();
    }
    // a tap: no recording, DMS's launcher as its own bind did; in review, the words stay
    function tap() {
        if (client?.listening || client?.listenAsked)
            client.cancelListen();
        if (from === "review") {
            mode = "review";
            return show(true);
        }
        close();
        Quickshell.execDetached(["dms", "ipc", "call", "spotlight", "toggle"]);
    }
    // the hold is over: whisper writes it down (Esc now cancels), or nothing was recorded
    function release() {
        if (mode === "listening") {
            client.listen(false);
            client.listenAsked = false;
        } else if (client?.listenAsked)
            client.cancelListen();
        step("release");
        if (mode === "silence")
            later.start(Talk.PROBLEM_MS);
        show(Talk.KEYED.includes(mode));
    }
    function onHeard(text) {
        if (mode !== "transcribing")
            return;
        if (!text.trim()) {
            if (from === "review") {
                mode = "review";
                return show(true);
            }
            step("silence");
            later.start(Talk.PROBLEM_MS);
            return show(false);
        }
        heard = before && heard ? heard + " " + text : text;
        words = before ? before + " " + text : text;
        step("heard");
        show(true);
    }
    function failed(message) {
        if (!holding && mode !== "transcribing")
            return;
        problem = message;
        step("error");
        later.start(6000);
        show(false);
    }
    // the mic would not start: the words typed instead
    function typeInstead() {
        later.stop();
        words = "";
        heard = "";
        step("type");
        show(true);
    }
    // Enter: the words go to BMO as a dictated message (Voice › When I dictate says the reply)
    function send(text) {
        if (!text.trim() || !client?.send(text, [], !!heard, heard))
            return false;
        said = text.trim();
        reply = "";
        kind = null;
        spoke = false;
        sawBusy = !!client.busy;
        step("send");
        show(false);
        return true;
    }
    // Esc, Stop: what is on goes; while he works only the sheet does
    function cancel() {
        if (mode === "working") {
            hidden = true;
            island.close();
            return;
        }
        close();
    }
    function answer(yes, always) {
        client?.answer(yes, always);
    }
    function openChat() {
        drop();
        chatAsked();
    }
    // the read time or a problem's time ran out
    function timedOut() {
        step("timeout");
        if (mode === "idle")
            close();
    }

    // his answer: shown small, or said aloud (his pill in the closed Island says it)
    function finished() {
        const last = client.exchanges[client.exchanges.length - 1];
        reply = Talk.plain(last?.reply ?? "");
        kind = Talk.kindOf(last?.reply ?? "");
        if (mode !== "working")
            return;
        if (spoke)
            return kind ? showAnswer("rich") : close();
        // he may start talking a moment after the reply's end
        if ((store?.voice ?? "dictation") !== "off")
            speakWait.restart();
        else
            showAnswer(kind ? "rich" : "reply");
    }
    function showAnswer(event) {
        step(event);
        show(false);
    }
    // the expressive voice makes his first sentence in seconds (~5-8 s on an Intel GPU): the sheet waits on his
    // thinking face that long before it shows the answer as text
    Timer {
        id: speakWait
        interval: 15000
        onTriggered: if (talk.mode === "working" && !talk.client?.busy)
            talk.showAnswer(talk.kind ? "rich" : "reply")
    }
    // the last sentence's sound ended: back to his work, the rich answer, or the end (his pill folds by itself)
    Timer {
        id: quiet
        interval: Talk.QUIET_MS
        onTriggered: {
            if (talk.mode !== "voice" || talk.client?.speaking)
                return;
            if (talk.client?.busy) {
                talk.mode = "working";
                talk.show(false);
            } else if (talk.kind)
                talk.showAnswer("rich");
            else
                talk.drop();
        }
    }

    function holdVoice() {
        const speaking = presence?.speaking === true;
        voiced = Talk.voiceHolds(speaking, Date.now() - quietAt, presence?.thinking === true);
    }
    Connections {
        target: talk.presence
        ignoreUnknownSignals: true
        function onSpeakingChanged() {
            if (!talk.presence.speaking)
                talk.quietAt = Date.now();
            talk.holdVoice();
        }
        function onThinkingChanged() {
            talk.holdVoice();
        }
    }
    // the pill's quiet and linger, read again only while they run
    Timer {
        interval: 250
        repeat: true
        running: talk.voiced && talk.presence?.speaking !== true
        onTriggered: talk.holdVoice()
    }
    Timer {
        id: later
        function start(ms) {
            interval = ms;
            restart();
        }
        onTriggered: talk.timedOut()
    }

    Connections {
        target: talk.client
        ignoreUnknownSignals: true
        function onHeard(text) {
            talk.onHeard(text);
        }
        function onFailed(message) {
            talk.failed(message);
        }
        function onBusyChanged() {
            if (talk.client.busy && talk.mode === "working")
                talk.sawBusy = true;
            else if (!talk.client.busy && talk.sawBusy) {
                talk.sawBusy = false;
                talk.finished();
            }
        }
        function onSpeakingChanged() {
            // his voice, even after the answer showed as text (a slow first sentence): the sheet closes and his pill
            // speaks it in the closed Island, where a click elsewhere goes to your app
            if (talk.client.speaking && (talk.mode === "working" || talk.mode === "reply")) {
                later.stop();
                talk.spoke = true;
                speakWait.stop();
                talk.step("speaking");
                talk.hidden = true;
                talk.island.close();
            } else if (talk.client.speaking && talk.mode === "voice")
                quiet.stop();
            else if (!talk.client.speaking && talk.mode === "voice")
                quiet.restart();
        }
        function onAsksChanged() {
            const asks = talk.client.asks;
            if (asks.length && ["working", "voice", "reply", "rich"].includes(talk.mode)) {
                talk.step("ask");
                talk.show(true);
            } else if (!asks.length && talk.mode === "approval") {
                talk.step("answered");
                talk.show(false);
            }
        }
    }
    // the Island closed from outside (a click elsewhere, another sheet): talk mode ends, but BMO's work goes on
    Connections {
        target: talk.island
        function onReturned() {
            if (talk.mode === "working" || talk.hidden)
                talk.hidden = true;
            else if (talk.mode !== "idle" && !talk.holding)
                talk.drop();
        }
    }

    // The daemon's line, only while talk mode is on (or his answer is awaited)
    Loader {
        id: link
        active: talk.mode !== "idle"
        sourceComponent: Client {
            chatOpen: true
            historyWanted: "last"
            lang: talk.store?.voiceLang ?? "fr"
            chatLang: talk.store?.chatLang ?? "fr"
            voice: talk.store?.voice ?? "dictation"
            voiceEngine: talk.store?.voiceEngine ?? "auto"
            expressiveVoice: talk.store?.expressiveVoice ?? "hybrid-fish"
            sleepAfter: talk.store?.sleepAfter ?? 5
            defaultProvider: talk.store?.provider ?? ""
            defaultModel: talk.store?.model ?? ""
            comic: talk.store?.comic ?? false
        }
    }
    // the hold, every 40 ms
    Timer {
        interval: 40
        repeat: true
        running: talk.holding
        onTriggered: talk.decide()
    }

    // The catcher: 1 px, nothing drawn, no pointer, the keyboard while the keys are held. Esc cancels; any key let go,
    // or the keyboard going elsewhere, ends the hold.
    LazyLoader {
        active: talk.holding
        PanelWindow { // qmllint disable uncreatable-type
            anchors {
                top: true
                left: true
            }
            implicitWidth: 1
            implicitHeight: 1
            color: "transparent"
            exclusionMode: ExclusionMode.Ignore
            WlrLayershell.layer: WlrLayer.Overlay
            WlrLayershell.namespace: "heybmo-talk"
            WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
            mask: Region {}
            Item {
                focus: true
                onActiveFocusChanged: activeFocus ? talk.gotKeys() : talk.letGo()
                Keys.onPressed: event => {
                    event.accepted = true;
                    if (event.key === Qt.Key_Escape)
                        talk.close();
                }
                Keys.onReleased: event => {
                    event.accepted = true;
                    if (!event.isAutoRepeat)
                        talk.letGo();
                }
            }
        }
    }
}

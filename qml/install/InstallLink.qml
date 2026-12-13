import QtQuick
import Quickshell
import Quickshell.Io
import "install.mjs" as Install

// The installer's own line to the daemon (shared/protocol.ts, type install): its state (rows, this PC, the job
// going on, the first run's answers), a batch's plan, and the chat's offers. Settings › System › Dependencies, BMO's first
// run and the chat's offer each hold one; it starts the daemon when nothing answers, like the chat. Only the
// installer's events are read: the rest of what the daemon says (the history…) is skipped unparsed.
Item {
    id: link

    // InstallState: the last one any link got until the daemon answers this one, null before any
    property var install: Install.recalled()
    // the last plan asked for (InstallPlan), and the offer the chat shows ({feature, name, plan}), or null
    property var plan: null
    property var offer: null
    readonly property bool connected: socket.connected
    readonly property bool running: !!install?.run
    signal planned(var plan)
    signal offered(var offer)

    function send(action, extra) {
        if (!socket.connected)
            return false;
        socket.write(JSON.stringify(Object.assign({
            "type": "install",
            "action": action
        }, extra ?? {})) + "\n");
        socket.flush();
        return true;
    }
    function status() {
        return send("status");
    }
    // the probe again (Check again)
    function check() {
        return send("check");
    }
    // force: the plan shows even for one small item
    function askPlan(ids, force) {
        return send("plan", {
            "ids": ids,
            "force": !!force
        });
    }
    function start(ids) {
        return send("start", {
            "ids": ids
        });
    }
    function schedule(ids) {
        return send("schedule", {
            "ids": ids
        });
    }
    function unschedule() {
        return send("unschedule");
    }
    function cancel(all) {
        return send(all ? "cancelAll" : "cancel");
    }
    // {others: true} without the package the manager did not know, {cpu: true} dictation for the processor
    function retry(o) {
        return send("retry", o);
    }
    function remove(ids) {
        return send("remove", {
            "ids": ids
        });
    }
    function removeAll() {
        return send("removeAll");
    }
    function clearPartial() {
        return send("clearPartial");
    }
    // the first run's answers (InstallSetup, any part)
    function setup(o) {
        return send("setup", {
            "setup": o
        });
    }
    // the chat's offer answered: later (Not now) or never (Do not ask again); either way it goes
    function answerOffer(feature, answer) {
        if (offer?.feature === feature)
            offer = null;
        return send("offer", {
            "feature": feature,
            "answer": answer
        });
    }

    function handle(line) {
        if (!line.startsWith('{"type":"install') && !line.startsWith('{"type":"offer"'))
            return;
        let ev;
        try {
            ev = JSON.parse(line);
        } catch (e) {
            return;
        }
        if (ev.type === "install")
            install = Install.remember(ev.install);
        else if (ev.type === "installPlan") {
            plan = ev.plan;
            planned(ev.plan);
        } else if (ev.type === "offer") {
            offer = ev;
            offered(ev);
        }
    }

    readonly property string daemonDir: Qt.resolvedUrl("../../daemon/src").toString().replace(/^file:\/\//, "").replace(/\?.*$/, "")
    property bool startTried: false

    Socket {
        id: socket
        path: (Quickshell.env("XDG_RUNTIME_DIR") || "/tmp") + "/heybmo.sock"
        connected: true
        parser: SplitParser {
            onRead: data => link.handle(data)
        }
        onConnectedChanged: {
            if (connected) {
                retry.stop();
                retry.tries = 0;
                link.startTried = false;
                link.status();
            } else
                retry.start();
        }
        onError: retry.start()
    }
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
            if (!link.startTried) {
                link.startTried = true;
                Quickshell.execDetached(["node", link.daemonDir + "/main.ts", "--start"]);
            }
            socket.connected = false;
            socket.connected = true;
        }
    }
}

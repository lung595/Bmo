import QtQuick
import Quickshell
import Quickshell.Io

// A line to BMO's daemon (JSON lines, shared/protocol.ts): it connects at once and says first what it reads (hello:
// its topics, all when none, and how much history: all, the last exchange or none). Nothing answers: the daemon is
// started (once for the whole plugin) and the line tried again every 400 ms, 25 times. up and down: it was reached,
// it went away.
Socket {
    id: link

    property var topics: null
    property string history: "all"
    property int tries: 0
    property Timer retry: Timer {
        interval: 400
        repeat: true
        onTriggered: {
            if (link.connected || ++link.tries > 25) {
                stop();
                return;
            }
            Daemon.start();
            link.connected = false;
            link.connected = true;
        }
    }
    signal line(string data)
    signal up
    signal down

    // false: no daemon to send it to
    function send(message) {
        if (!connected)
            return false;
        write(JSON.stringify(message) + "\n");
        flush();
        return true;
    }

    path: (Quickshell.env("XDG_RUNTIME_DIR") || "/tmp") + "/heybmo.sock"
    connected: true
    parser: SplitParser {
        onRead: data => link.line(data)
    }
    onConnectedChanged: {
        if (connected) {
            Daemon.answered();
            retry.stop();
            tries = 0;
            send(Object.assign({
                "type": "hello",
                "history": history
            }, topics ? {
                "topics": topics
            } : {}));
            up();
        } else {
            retry.start();
            down();
        }
    }
    // nothing answers: the daemon is started at once, for every link of the plugin, then tried again
    onError: {
        Daemon.start();
        retry.start();
    }
}

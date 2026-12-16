pragma Singleton

import QtQuick
import Quickshell

// Starts BMO's daemon for the whole plugin: the first link that finds no socket starts it at once (detached, it
// outlives DMS), and no link starts another until one answers, or for 10 s if none does
QtObject {
    readonly property string dir: Qt.resolvedUrl("../../daemon/src").toString().replace(/^file:\/\//, "").replace(/\?.*$/, "")
    property real startedAt: -1e9

    function start() {
        if (Date.now() - startedAt < 10000)
            return;
        startedAt = Date.now();
        Quickshell.execDetached(["node", dir + "/main.ts", "--start"]);
    }
    // a link reached it: the next time it is gone, it is started again at once
    function answered() {
        startedAt = -1e9;
    }
}

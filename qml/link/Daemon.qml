pragma Singleton

import QtQuick
import Quickshell

// Starts BMO's daemon for the whole plugin: the first link that finds no socket starts it at once (detached, it
// outlives DMS), and no link starts another for 10 s, the time one takes to answer
QtObject {
    readonly property string dir: Qt.resolvedUrl("../../daemon/src").toString().replace(/^file:\/\//, "").replace(/\?.*$/, "")
    property real startedAt: -1e9

    function start() {
        if (Date.now() - startedAt < 10000)
            return;
        startedAt = Date.now();
        Quickshell.execDetached(["node", dir + "/main.ts", "--start"]);
    }
}

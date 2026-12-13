import QtQuick
import Quickshell.Io

// Clear history, for the settings page and the DMS page: the daemon erases the history and every copy of it, and
// empties the open chats; started for it when it does not run.
Process {
    id: clearing

    signal done(bool ok)

    command: ["node", Qt.resolvedUrl("../../daemon/src/main.ts").toString().replace(/^file:\/\//, ""), "--clear"]
    onExited: code => clearing.done(code === 0)
}

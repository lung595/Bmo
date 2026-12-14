pragma Singleton

import QtQuick

// Quickshell for the QML tests: nothing is started, the environment is empty, and what the sockets write is kept
// (written: one object per JSON line)
QtObject {
    property var written: []
    // what a copy button put there (the real clipboard is never touched)
    property string clipboardText: ""
    // the files FileView wrote, by path (nothing touches the disk)
    property var files: ({})
    function env(name) {
        return "";
    }
    function execDetached(command) {
        console.info("EXEC " + JSON.stringify(command));
    }
    function wrote(text) {
        written = written.concat(text.trim().split("\n").map(l => JSON.parse(l)));
    }
}

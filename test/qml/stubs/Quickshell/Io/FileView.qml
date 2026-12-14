import QtQuick
import Quickshell

// FileView for the QML tests: nothing is read or written on disk; the files live in Quickshell.files, by path, so
// a second view on the same path reads what the first wrote
QtObject {
    property string path: ""
    property bool blockLoading: false
    property bool printErrors: true
    property bool atomicWrites: false
    function text() {
        return Quickshell.files[path] ?? "";
    }
    function setText(t) {
        Quickshell.files = Object.assign({}, Quickshell.files, {
            [path]: t
        });
    }
}

import QtQuick
import Quickshell

// Quickshell's socket for the QML tests: always connected; what the chat writes goes to Quickshell.written
QtObject {
    property string path
    property bool connected
    property var parser
    signal error
    function write(text) {
        Quickshell.wrote(text);
    }
    function flush() {
    }
}

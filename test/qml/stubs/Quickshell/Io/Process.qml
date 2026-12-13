import QtQuick

// Quickshell's process for the QML tests: never runs
QtObject {
    property var command: []
    property bool running: false
    property var stdout
    signal exited(int exitCode, int exitStatus)
}

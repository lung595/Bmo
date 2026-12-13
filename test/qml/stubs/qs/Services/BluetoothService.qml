pragma Singleton

import QtQuick

// DMS's Bluetooth for the QML tests: off
QtObject {
    readonly property bool enabled: false
    readonly property var pairedDevices: []
}

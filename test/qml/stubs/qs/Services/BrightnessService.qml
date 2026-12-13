pragma Singleton

import QtQuick

// DMS's brightness for the QML tests: no screen
QtObject {
    readonly property var devices: []
    function deviceTitle(device) {
        return "";
    }
    function getDeviceBrightness(name) {
        return 0;
    }
}

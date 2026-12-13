pragma Singleton

import QtQuick

// DMS's audio for the QML tests: no device
QtObject {
    readonly property var source: null
    readonly property var sink: null
    readonly property var allNodes: []
    readonly property int sourceVolumePercent: 0
    function displayName(node) {
        return "";
    }
}

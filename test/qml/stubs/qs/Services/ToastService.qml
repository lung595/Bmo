pragma Singleton

import QtQuick

// DMS's toasts for the QML tests: the last one shown
QtObject {
    property string last: ""
    function showInfo(text) {
        last = text;
    }
    function showError(text) {
        last = "error: " + text;
    }
}

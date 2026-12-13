pragma Singleton

import QtQuick

// DMS's network for the QML tests: no Wi-Fi
QtObject {
    readonly property bool wifiEnabled: false
    readonly property string currentWifiSSID: ""
}

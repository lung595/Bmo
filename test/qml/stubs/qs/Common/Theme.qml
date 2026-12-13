pragma Singleton

import QtQuick

// DMS's Theme for the QML tests run without the shell (tst_*.qml): the colors of a dark DMS palette
QtObject {
    readonly property color primary: "#f9ba72"
    // a property named on… takes its value apart, or QML reads a signal handler
    property color onPrimary
    readonly property color error: "#ffb4ab"
    readonly property color outline: "#9d8e81"
    readonly property color surfaceText: "#eee0d5"
    readonly property color surfaceVariantText: "#d4c4b5"
    readonly property color surfaceContainer: "#272019"
    readonly property color surfaceContainerHigh: "#322a23"
    readonly property color surfaceContainerHighest: "#3d352d"
    readonly property real fontSizeMedium: 14
    readonly property var elevationLevel2: ({})
    readonly property bool elevationEnabled: false

    Component.onCompleted: onPrimary = "#462800"
}

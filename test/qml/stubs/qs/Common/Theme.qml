pragma Singleton

import QtQuick

// DMS's Theme for the QML tests run without the shell (tst_*.qml): the colors of a dark DMS palette, and every role
// qml/common/M3E.qml reads
QtObject {
    readonly property color primary: "#f9ba72"
    // a property named on… takes its value apart, or QML reads a signal handler
    property color onPrimary
    readonly property color primaryContainer: "#744807"
    property color onPrimaryContainer
    readonly property color secondary: "#e0c1a3"
    readonly property color secondaryContainer: "#644e36"
    property color onSecondaryContainer
    readonly property color tertiary: "#bdcd9d"
    readonly property color tertiaryContainer: "#495731"
    property color onTertiaryContainer
    readonly property color error: "#ffb4ab"
    property color onError
    readonly property color errorContainer: "#a7060f"
    property color onErrorContainer
    readonly property color surface: "#18120c"
    readonly property color surfaceDim: "#18120c"
    readonly property color surfaceBright: "#423a32"
    readonly property color outline: "#9d8e81"
    readonly property color outlineVariant: "#5c5044"
    readonly property color surfaceText: "#eee0d5"
    readonly property color surfaceVariantText: "#d4c4b5"
    readonly property color surfaceContainerLowest: "#120c06"
    readonly property color surfaceContainerLow: "#211b14"
    readonly property color surfaceContainer: "#272019"
    readonly property color surfaceContainerHigh: "#322a23"
    readonly property color surfaceContainerHighest: "#3d352d"
    readonly property color inverseSurface: "#eee0d5"
    readonly property color inverseOnSurface: "#372f27"
    readonly property color inversePrimary: "#835415"
    readonly property color scrimColor: "#000000"
    readonly property string fontFamily: "Google Sans Flex"
    readonly property string monoFontFamily: "monospace"
    readonly property real fontScale: 1
    readonly property real fontSizeMedium: 14
    readonly property var elevationLevel2: ({})
    readonly property var elevationLevel3: ({})
    readonly property bool elevationEnabled: false

    Component.onCompleted: {
        onPrimary = "#462800";
        onPrimaryContainer = "#ffffff";
        onSecondaryContainer = "#ffffff";
        onTertiaryContainer = "#ffffff";
        onError = "#660004";
        onErrorContainer = "#ffffff";
    }
    function getPowerProfileLabel(profile) {
        return "";
    }
}

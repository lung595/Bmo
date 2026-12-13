pragma Singleton

import QtQuick

// qmllint disable signal-handler-name-clash

// A stand-in for DMS's Theme, for the probes that load a file importing qs.Common under Qt's plain `qml`: every role
// a different colour, so a test sees which one a token took, and a font scale that is not 1.
QtObject {
    property color primary: "#010101"
    property color onPrimary
    property color primaryContainer: "#020202"
    property color onPrimaryContainer
    property color secondary: "#030303"
    property color secondaryContainer: "#040404"
    property color onSecondaryContainer
    property color tertiary: "#050505"
    property color tertiaryContainer: "#060606"
    property color onTertiaryContainer
    property color error: "#070707"
    property color onError
    property color errorContainer: "#080808"
    property color onErrorContainer
    property color surface: "#090909"
    property color surfaceText: "#0a0a0a"
    property color surfaceVariantText: "#0b0b0b"
    property color surfaceDim: "#0c0c0c"
    property color surfaceBright: "#0d0d0d"
    property color surfaceContainerLowest: "#0e0e0e"
    property color surfaceContainerLow: "#0f0f0f"
    property color surfaceContainer: "#101010"
    property color surfaceContainerHigh: "#111111"
    property color surfaceContainerHighest: "#121212"
    property color outline: "#131313"
    property color outlineVariant: "#141414"
    property color inverseSurface: "#151515"
    property color inverseOnSurface: "#161616"
    property color inversePrimary: "#171717"
    property color scrimColor: "#181818"
    property string fontFamily: "Plain Sans"
    property string monoFontFamily: "Plain Mono"
    property real fontScale: 1.25

    // DMS sets its on<Role> colours the same way: as declarations they would parse as change handlers
    Component.onCompleted: {
        onPrimary = "#212121";
        onPrimaryContainer = "#222222";
        onSecondaryContainer = "#232323";
        onTertiaryContainer = "#242424";
        onError = "#252525";
        onErrorContainer = "#262626";
    }
}

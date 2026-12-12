pragma ComponentBehavior: Bound

import QtQuick

// Bars that follow the voice: one per level (0..1), newest on the right; empty slots stay as dots.
// Plain rectangles, drawn by the GPU's scene graph.
Row {
    id: bars
    property var levels: []
    property int count: 40
    property color color: "white"
    property real barWidth: 3
    property real maxHeight: 24
    spacing: 3
    height: maxHeight
    Repeater {
        model: bars.count
        Rectangle {
            required property int index
            readonly property real v: bars.levels[bars.levels.length - bars.count + index] ?? 0
            anchors.verticalCenter: parent.verticalCenter
            width: bars.barWidth
            height: Math.max(bars.barWidth, v * bars.maxHeight)
            radius: bars.barWidth / 2
            color: bars.color
            opacity: v > 0.05 ? 1 : 0.45
            Behavior on height {
                NumberAnimation {
                    duration: 60
                }
            }
        }
    }
}

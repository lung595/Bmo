import QtQuick
import "../common"

// The flash a block of the page gets when the settings' search brings you to it (light(), as the settings' rows
// and cards do): its tertiary container fades in, holds, fades out. Fills its parent.
Rectangle {
    id: lit

    function light() {
        flash.restart();
    }

    anchors.fill: parent
    // the cards it lights are M3E's extra large
    radius: M3E.shape.extraLarge
    color: M3E.color.tertiaryContainer
    opacity: 0

    SequentialAnimation {
        id: flash
        NumberAnimation {
            target: lit
            property: "opacity"
            to: 1
            duration: M3E.motion.defaultEffects.duration
        }
        PauseAnimation {
            duration: 900
        }
        NumberAnimation {
            target: lit
            property: "opacity"
            to: 0
            duration: 1500
            easing.type: Easing.BezierSpline
            easing.bezierCurve: M3E.easing.standard
        }
    }
}

import QtQuick
import "../common"

// Down to the end of the screen's text, as Claude's apps have it: a small round button while the end is out of sight,
// with a dot while a reply comes in that the screen does not follow; a click glides down. It comes and goes on M3E's
// fast springs.
Item {
    id: down

    required property ReplyScreen replyScreen
    readonly property bool shown: replyScreen.scrolledUp
    // a reply streams in below
    readonly property bool coming: shown && replyScreen.streaming

    width: button.width
    height: button.height
    visible: opacity > 0
    opacity: shown ? 1 : 0
    scale: shown ? 1 : 0.6
    Behavior on opacity {
        NumberAnimation {
            duration: M3E.motion.fastEffects.duration
            easing.type: Easing.BezierSpline
            easing.bezierCurve: M3E.motion.fastEffects.curve
        }
    }
    Behavior on scale {
        NumberAnimation {
            duration: M3E.motion.fastSpatial.duration
            easing.type: Easing.BezierSpline
            easing.bezierCurve: M3E.motion.fastSpatial.curve
        }
    }

    M3Button {
        id: button
        variant: "tonal"
        icon: "arrow_downward"
        Accessible.name: "Scroll to the end"
        onClicked: down.replyScreen.toBottom(true)
    }
    Rectangle {
        visible: down.coming
        x: button.width - width - 2
        y: 2
        width: 8
        height: 8
        radius: 4
        color: M3E.color.primary
    }
}

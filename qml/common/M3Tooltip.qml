import QtQuick

// A plain tooltip (m3.material.io/components/tooltips): the inverse surface, extra small corners, body small
Rectangle {
    property alias text: tipText.text
    property bool shown: false

    visible: opacity > 0
    opacity: shown ? 1 : 0
    Behavior on opacity {
        NumberAnimation {
            duration: M3E.motion.fastEffects.duration
            easing.type: Easing.BezierSpline
            easing.bezierCurve: M3E.motion.fastEffects.curve
        }
    }
    z: 10
    width: tipText.implicitWidth + 16
    height: Math.max(M3E.size.tooltip, tipText.implicitHeight + 8)
    radius: M3E.shape.extraSmall
    color: M3E.color.inverseSurface
    M3Text {
        id: tipText
        anchors.centerIn: parent
        role: M3E.type.bodySmall
        color: M3E.color.inverseOnSurface
    }
}

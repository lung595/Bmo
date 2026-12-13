import QtQuick
import qs.Common
import qs.DCommon.Common
import "../common"

// A menu over the chat (m3.material.io/components/menus): the surface container, opaque, large corners (a menu
// open is the active one), elevation 3, 4 px inside; it opens on the fast spatial spring, its opacity on the fast
// effects.
Item {
    id: gm

    property bool open: false
    default property alias content: gmCol.data

    visible: opacity > 0
    opacity: open ? 1 : 0
    scale: open ? 1 : 0.92
    transformOrigin: Item.BottomRight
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
    z: 100
    width: 320
    height: gmCol.implicitHeight + 8
    ElevationShadow {
        anchors.fill: parent
        z: -1
        level: Theme.elevationLevel3
        targetRadius: M3E.shape.large
        targetColor: M3E.color.surfaceContainer
        shadowEnabled: Theme.elevationEnabled
    }
    Rectangle {
        anchors.fill: parent
        radius: M3E.shape.large
        color: M3E.color.surfaceContainer
    }
    Column {
        id: gmCol
        x: 4
        y: 4
        width: parent.width - 8
        spacing: 2
    }
}

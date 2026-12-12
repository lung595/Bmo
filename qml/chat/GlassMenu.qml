import QtQuick
import QtQuick.Effects
import qs.Common
import qs.DCommon.Common

// A menu over the chat: frosted glass (what is behind blurred, the surface at 80 %), the DMS elevation shadow,
// 16 px inside on every side; opens with a short fade and lift.
Item {
    id: gm

    property bool open: false
    // what the glass blurs
    property Item backdrop
    default property alias content: gmCol.data

    visible: opacity > 0
    opacity: open ? 1 : 0
    scale: open ? 1 : 0.96
    transformOrigin: Item.BottomRight
    Behavior on opacity {
        NumberAnimation {
            duration: 140
            easing.type: Easing.OutCubic
        }
    }
    Behavior on scale {
        NumberAnimation {
            duration: 180
            easing.type: Easing.OutCubic
        }
    }
    z: 100
    width: 320
    height: gmCol.implicitHeight + 16
    ElevationShadow {
        anchors.fill: parent
        z: -1
        level: Theme.elevationLevel2
        targetRadius: 16
        targetColor: "transparent"
        shadowEnabled: Theme.elevationEnabled
    }
    ShaderEffectSource {
        id: gmBehind
        anchors.fill: parent
        visible: false
        sourceItem: gm.backdrop
        sourceRect: Qt.rect(gm.x, gm.y, gm.width, gm.height)
        live: gm.visible
    }
    Rectangle {
        id: gmMask
        anchors.fill: parent
        radius: 16
        visible: false
        layer.enabled: true
    }
    MultiEffect {
        anchors.fill: parent
        source: gmBehind
        autoPaddingEnabled: false
        blurEnabled: true
        blur: 1.0
        blurMax: 48
        maskEnabled: true
        maskSource: gmMask
    }
    Rectangle {
        anchors.fill: parent
        radius: 16
        color: Qt.alpha(Theme.surfaceContainer, 0.8)
        border.width: 1
        border.color: Qt.alpha(Theme.outline, 0.18)
    }
    Column {
        id: gmCol
        x: 8
        y: 8
        width: parent.width - 16
        spacing: 2
    }
}

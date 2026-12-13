import QtQuick
import qs.DCommon.Widgets

// A Material 3 Expressive switch (m3.material.io/components/switch): a 52 × 32 track, its handle growing from 16 to
// 24 when selected (28 while pressed) with a check on it, the state layer round the handle, a 48 px target and the
// keyboard's focus ring. `toggled` asks for the change: the owner saves it and `checked` follows.
Item {
    id: toggle

    property bool checked: false
    signal toggled(bool checked)

    readonly property bool hovered: area.containsMouse
    readonly property bool pressed: area.pressed
    readonly property real handle: pressed ? 28 : checked ? 24 : 16
    readonly property color trackColor: !enabled ? Qt.alpha(M3E.color.onSurface, M3E.state.disabledContainer) : checked ? M3E.color.primary : M3E.color.surfaceContainerHighest
    readonly property color handleColor: !enabled ? (checked ? M3E.color.surface : Qt.alpha(M3E.color.onSurface, M3E.state.disabledContent)) : checked ? M3E.color.onPrimary : hovered ? M3E.color.onSurfaceVariant : M3E.color.outline

    implicitWidth: 52
    implicitHeight: 32
    activeFocusOnTab: enabled
    Keys.onSpacePressed: toggled(!checked)
    Keys.onReturnPressed: toggled(!checked)
    Accessible.role: Accessible.CheckBox
    Accessible.checkable: true
    Accessible.checked: checked
    Accessible.onToggleAction: toggled(!checked)

    Rectangle {
        anchors.fill: parent
        radius: height / 2
        color: toggle.trackColor
        border.width: toggle.checked ? 0 : 2
        border.color: toggle.enabled ? M3E.color.outline : Qt.alpha(M3E.color.onSurface, M3E.state.disabledContainer)
        Behavior on color {
            ColorAnimation {
                duration: M3E.motion.fastEffects.duration
            }
        }
    }
    // the state layer, a 40 px circle round the handle
    Rectangle {
        width: 40
        height: 40
        radius: 20
        x: knob.x + knob.width / 2 - 20
        anchors.verticalCenter: parent.verticalCenter
        color: toggle.checked ? M3E.color.primary : M3E.color.onSurface
        opacity: !toggle.enabled ? 0 : toggle.pressed ? M3E.state.pressed : toggle.activeFocus ? M3E.state.focus : toggle.hovered ? M3E.state.hover : 0
    }
    Rectangle {
        id: knob
        width: toggle.handle
        height: toggle.handle
        radius: toggle.handle / 2
        x: (toggle.checked ? toggle.width - 16 : 16) - toggle.handle / 2
        anchors.verticalCenter: parent.verticalCenter
        color: toggle.handleColor
        Behavior on x {
            NumberAnimation {
                duration: M3E.motion.fastSpatial.duration
                easing.type: Easing.BezierSpline
                easing.bezierCurve: M3E.motion.fastSpatial.curve
            }
        }
        Behavior on width {
            NumberAnimation {
                duration: M3E.motion.fastSpatial.duration
                easing.type: Easing.BezierSpline
                easing.bezierCurve: M3E.motion.fastSpatial.curve
            }
        }
        DIcon {
            anchors.centerIn: parent
            visible: toggle.checked
            name: "check"
            size: 16
            color: toggle.enabled ? M3E.color.onPrimaryContainer : Qt.alpha(M3E.color.onSurface, M3E.state.disabledContent)
        }
    }
    // the keyboard's focus
    Rectangle {
        readonly property real out: M3E.state.focusRingOffset + M3E.state.focusRing
        anchors.fill: parent
        anchors.margins: -out
        radius: height / 2
        color: "transparent"
        border.width: M3E.state.focusRing
        border.color: M3E.color.secondary
        visible: toggle.activeFocus
    }
    MouseArea {
        id: area
        anchors.centerIn: parent
        width: Math.max(parent.width, M3E.size.target)
        height: M3E.size.target
        hoverEnabled: true
        enabled: toggle.enabled
        cursorShape: Qt.PointingHandCursor
        onClicked: toggle.toggled(!toggle.checked)
    }
}

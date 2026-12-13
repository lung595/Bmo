import QtQuick
import qs.DCommon.Widgets

// A Material 3 Expressive button (m3.material.io/components/buttons and icon-buttons): filled, tonal, outlined, text
// or, icon only, standard; extra small (32) or small (40); round, squarer while pressed and, as a toggle, while
// selected. Hover, focus and press lay the content's colour over the container (8, 10, 10 %), the keyboard's focus
// draws a 3 px ring, and a press lands anywhere in 48 × 48. `roles` swaps the colour roles (BMO's screen: his greens).
Item {
    id: button

    property string variant: "filled"
    property string size: "s"
    property string icon
    property string label
    property string trailingIcon
    // a keyboard shortcut after the label, dimmed
    property string hint
    property bool toggle: false
    property bool selected: false
    property var roles: M3E.color
    readonly property bool hovered: area.containsMouse
    readonly property bool pressed: area.pressed
    signal clicked

    readonly property bool on: toggle && selected
    readonly property real side: size === "xs" ? M3E.size.buttonXS : M3E.size.buttonS
    readonly property real pad: label === "" ? 0 : size === "xs" ? 12 : 20
    readonly property color container: {
        if (!enabled)
            return variant === "filled" || variant === "tonal" ? Qt.alpha(roles.onSurface, M3E.state.disabledContainer) : "transparent";
        if (variant === "filled")
            return toggle && !selected ? roles.surfaceContainer : roles.primary;
        if (variant === "tonal")
            return on ? roles.secondary : roles.secondaryContainer;
        if (variant === "outlined" && on)
            return roles.inverseSurface;
        return "transparent";
    }
    readonly property color content: {
        if (!enabled)
            return Qt.alpha(roles.onSurface, M3E.state.disabledContent);
        if (variant === "filled")
            return toggle && !selected ? roles.onSurfaceVariant : roles.onPrimary;
        if (variant === "tonal")
            return on ? roles.onSecondary : roles.onSecondaryContainer;
        if (variant === "outlined")
            return on ? roles.inverseOnSurface : roles.onSurfaceVariant;
        if (variant === "text")
            return roles.primary;
        return on ? roles.primary : roles.onSurfaceVariant;
    }

    implicitHeight: side
    implicitWidth: label === "" ? side : row.implicitWidth + 2 * pad
    activeFocusOnTab: true
    Keys.onSpacePressed: clicked()
    Keys.onReturnPressed: clicked()
    Accessible.role: Accessible.Button
    Accessible.name: label || icon
    Accessible.checkable: toggle
    Accessible.checked: selected
    Accessible.onPressAction: clicked()

    Rectangle {
        id: shape
        anchors.fill: parent
        radius: button.pressed ? M3E.shape.small : button.on ? M3E.shape.medium : height / 2
        color: button.container
        border.width: button.variant === "outlined" && !button.on ? 1 : 0
        border.color: button.enabled ? button.roles.outlineVariant : Qt.alpha(button.roles.onSurface, M3E.state.disabledContainer)
        Behavior on radius {
            NumberAnimation {
                duration: M3E.motion.fastSpatial.duration
                easing.type: Easing.BezierSpline
                easing.bezierCurve: M3E.motion.fastSpatial.curve
            }
        }
        Behavior on color {
            ColorAnimation {
                duration: M3E.motion.fastEffects.duration
                easing.type: Easing.BezierSpline
                easing.bezierCurve: M3E.motion.fastEffects.curve
            }
        }
        // the state layer
        Rectangle {
            anchors.fill: parent
            radius: parent.radius
            color: button.content
            opacity: !button.enabled ? 0 : button.pressed ? M3E.state.pressed : button.activeFocus ? M3E.state.focus : button.hovered ? M3E.state.hover : 0
        }
    }
    Row {
        id: row
        anchors.centerIn: parent
        spacing: 8
        DIcon {
            anchors.verticalCenter: parent.verticalCenter
            visible: button.icon !== ""
            name: button.icon
            size: button.label === "" && button.size === "s" ? 24 : 20
            filled: button.on
            color: button.content
        }
        M3Text {
            anchors.verticalCenter: parent.verticalCenter
            visible: button.label !== ""
            text: button.label
            role: M3E.type.labelLarge
            color: button.content
        }
        M3Text {
            anchors.verticalCenter: parent.verticalCenter
            visible: button.hint !== ""
            text: button.hint
            role: M3E.type.labelLarge
            color: button.content
            opacity: 0.72
        }
        DIcon {
            anchors.verticalCenter: parent.verticalCenter
            visible: button.trailingIcon !== ""
            name: button.trailingIcon
            size: 20
            color: button.content
        }
    }
    // the keyboard's focus
    Rectangle {
        readonly property real out: M3E.state.focusRingOffset + M3E.state.focusRing
        anchors.fill: parent
        anchors.margins: -out
        radius: shape.radius + out
        color: "transparent"
        border.width: M3E.state.focusRing
        border.color: button.roles.secondary
        visible: button.activeFocus
    }
    MouseArea {
        id: area
        anchors.centerIn: parent
        width: Math.max(parent.width, M3E.size.target)
        height: Math.max(parent.height, M3E.size.target)
        hoverEnabled: true
        enabled: button.enabled
        cursorShape: Qt.PointingHandCursor
        onClicked: button.clicked()
    }
}

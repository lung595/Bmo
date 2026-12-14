import QtQuick
import qs.DCommon.Widgets
import "../common"

// A menu item (m3.material.io/components/menus): 44 px, 56 with a second line (denser where a menu must fit),
// label large and a 20 px icon, 12 px from the edges. The chosen one takes the tertiary container, medium corners
// and a check for its icon; hover and press lay the content's colour over it, and `focused` (the row the keyboard
// is on) the focus layer and ring; a disabled one fades its content (only the focus layer shows on it). `trailing`
// is text at the end (a hint), `badge` a small chip before it.
Item {
    id: item

    property string icon
    property string label
    property string supporting
    property string trailing
    property string badge
    property bool selected: false
    property bool focused: false
    property bool danger: false
    property bool emphasized: selected
    readonly property color content: !enabled ? Qt.alpha(M3E.color.onSurface, M3E.state.disabledContent) : danger ? M3E.color.error : selected ? M3E.color.onTertiaryContainer : M3E.color.onSurface
    readonly property color dim: !enabled ? Qt.alpha(M3E.color.onSurface, M3E.state.disabledContent) : danger ? M3E.color.error : selected ? M3E.color.onTertiaryContainer : M3E.color.onSurfaceVariant
    signal clicked
    signal entered

    width: parent?.width ?? 0
    height: supporting !== "" ? 56 : 44
    Accessible.role: Accessible.MenuItem
    Accessible.name: label
    Accessible.checked: selected
    Accessible.onPressAction: clicked()

    Rectangle {
        id: bg
        anchors.fill: parent
        radius: item.selected ? M3E.shape.medium : M3E.shape.extraSmall
        color: item.selected ? M3E.color.tertiaryContainer : "transparent"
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
            color: item.content
            opacity: !item.enabled ? (item.focused ? M3E.state.focus : 0) : area.pressed ? M3E.state.pressed : item.focused ? M3E.state.focus : area.containsMouse ? M3E.state.hover : 0
        }
        // the keyboard's row
        Rectangle {
            anchors.fill: parent
            radius: parent.radius
            color: "transparent"
            border.width: M3E.state.focusRing
            border.color: M3E.color.secondary
            visible: item.focused
        }
    }
    DIcon {
        id: lead
        x: 12
        anchors.verticalCenter: parent.verticalCenter
        visible: item.icon !== "" || item.selected
        name: item.selected ? "check" : item.icon
        size: 20
        color: item.dim
    }
    Column {
        anchors.left: lead.visible ? lead.right : parent.left
        anchors.leftMargin: 12
        anchors.right: badgeBox.visible ? badgeBox.left : trailText.visible ? trailText.left : parent.right
        anchors.rightMargin: 12
        anchors.verticalCenter: parent.verticalCenter
        M3Text {
            width: parent.width
            role: M3E.type.labelLarge
            emphasized: item.emphasized
            text: item.label
            elide: Text.ElideRight
            color: item.content
        }
        M3Text {
            width: parent.width
            visible: item.supporting !== ""
            role: M3E.type.bodySmall
            text: item.supporting
            elide: Text.ElideRight
            color: item.dim
        }
    }
    Rectangle {
        id: badgeBox
        visible: item.badge !== ""
        anchors.right: trailText.visible ? trailText.left : parent.right
        anchors.rightMargin: 12
        anchors.verticalCenter: parent.verticalCenter
        width: badgeText.implicitWidth + 16
        height: 24
        radius: M3E.shape.small
        color: M3E.color.surfaceContainerHighest
        M3Text {
            id: badgeText
            anchors.centerIn: parent
            role: M3E.type.labelSmall
            text: item.badge
            color: M3E.color.onSurfaceVariant
        }
    }
    M3Text {
        id: trailText
        visible: item.trailing !== ""
        anchors.right: parent.right
        anchors.rightMargin: 12
        anchors.verticalCenter: parent.verticalCenter
        width: Math.min(implicitWidth, item.width * 0.55)
        role: M3E.type.labelLarge
        text: item.trailing
        elide: Text.ElideRight
        color: item.dim
    }
    MouseArea {
        id: area
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: item.clicked()
        onEntered: item.entered()
    }
}

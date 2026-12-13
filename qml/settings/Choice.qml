pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Widgets
import "../common"

// A connected button group (m3.material.io/components/button-groups), M3E's pick for two to four short choices:
// small buttons 2 px apart, the outer corners round and the inner ones 8 px, the one chosen round all over in the
// secondary colour. options: [{ value, label, icon }]; `picked` asks for a choice, `value` follows the setting.
// Wider than its room (a narrow page; its row sets it), the buttons go on as many lines as they need.
Flow {
    id: group

    property var options: []
    property var value
    property real room: Infinity
    signal picked(var value)
    // its width on one line
    readonly property real full: {
        let w = (segs.count - 1) * spacing;
        for (let i = 0; i < segs.count; i++)
            w += segs.itemAt(i)?.width ?? 0;
        return Math.ceil(w);
    }

    width: Math.min(full, room)
    spacing: 2
    Accessible.role: Accessible.Grouping

    Repeater {
        id: segs
        model: group.options
        Item {
            id: seg
            required property var modelData
            required property int index
            readonly property bool on: modelData.value === group.value
            readonly property bool isFirst: index === 0
            readonly property bool isLast: index === group.options.length - 1
            readonly property real round: height / 2
            readonly property real inner: area.pressed ? M3E.shape.extraSmall : on ? round : M3E.shape.small
            readonly property color container: !group.enabled ? Qt.alpha(M3E.color.onSurface, on ? 0.26 : M3E.state.disabledContainer) : on ? M3E.color.secondary : M3E.color.secondaryContainer
            readonly property color content: !group.enabled ? Qt.alpha(M3E.color.onSurface, on ? 0.62 : M3E.state.disabledContent) : on ? M3E.color.onSecondary : M3E.color.onSecondaryContainer

            width: row.implicitWidth + 32
            height: M3E.size.buttonS
            activeFocusOnTab: group.enabled
            Keys.onSpacePressed: group.picked(modelData.value)
            Keys.onReturnPressed: group.picked(modelData.value)
            Accessible.role: Accessible.RadioButton
            Accessible.name: modelData.label
            Accessible.checked: on

            Rectangle {
                id: shape
                anchors.fill: parent
                topLeftRadius: seg.isFirst ? seg.round : seg.inner
                bottomLeftRadius: seg.isFirst ? seg.round : seg.inner
                topRightRadius: seg.isLast ? seg.round : seg.inner
                bottomRightRadius: seg.isLast ? seg.round : seg.inner
                color: seg.container
                Behavior on topLeftRadius {
                    NumberAnimation {
                        duration: M3E.motion.fastSpatial.duration
                        easing.type: Easing.BezierSpline
                        easing.bezierCurve: M3E.motion.fastSpatial.curve
                    }
                }
                Behavior on bottomLeftRadius {
                    NumberAnimation {
                        duration: M3E.motion.fastSpatial.duration
                        easing.type: Easing.BezierSpline
                        easing.bezierCurve: M3E.motion.fastSpatial.curve
                    }
                }
                Behavior on topRightRadius {
                    NumberAnimation {
                        duration: M3E.motion.fastSpatial.duration
                        easing.type: Easing.BezierSpline
                        easing.bezierCurve: M3E.motion.fastSpatial.curve
                    }
                }
                Behavior on bottomRightRadius {
                    NumberAnimation {
                        duration: M3E.motion.fastSpatial.duration
                        easing.type: Easing.BezierSpline
                        easing.bezierCurve: M3E.motion.fastSpatial.curve
                    }
                }
                Behavior on color {
                    ColorAnimation {
                        duration: M3E.motion.fastEffects.duration
                    }
                }
                // the state layer
                Rectangle {
                    anchors.fill: parent
                    topLeftRadius: shape.topLeftRadius
                    bottomLeftRadius: shape.bottomLeftRadius
                    topRightRadius: shape.topRightRadius
                    bottomRightRadius: shape.bottomRightRadius
                    color: seg.content
                    opacity: !group.enabled ? 0 : area.pressed ? M3E.state.pressed : seg.activeFocus ? M3E.state.focus : hover.hovered ? M3E.state.hover : 0
                }
            }
            Row {
                id: row
                anchors.centerIn: parent
                spacing: 8
                DIcon {
                    anchors.verticalCenter: parent.verticalCenter
                    visible: !!seg.modelData.icon
                    name: seg.modelData.icon ?? ""
                    size: 20
                    filled: seg.on
                    color: seg.content
                }
                M3Text {
                    anchors.verticalCenter: parent.verticalCenter
                    text: seg.modelData.label
                    role: M3E.type.labelLarge
                    color: seg.content
                }
            }
            Rectangle {
                readonly property real out: M3E.state.focusRingOffset + M3E.state.focusRing
                anchors.fill: parent
                anchors.margins: -out
                radius: shape.topLeftRadius + out
                color: "transparent"
                border.width: M3E.state.focusRing
                border.color: M3E.color.secondary
                visible: seg.activeFocus
            }
            HoverHandler {
                id: hover
                cursorShape: Qt.PointingHandCursor
            }
            MouseArea {
                id: area
                anchors.centerIn: parent
                width: parent.width
                height: M3E.size.target
                enabled: group.enabled
                cursorShape: Qt.PointingHandCursor
                onClicked: group.picked(seg.modelData.value)
            }
        }
    }
}

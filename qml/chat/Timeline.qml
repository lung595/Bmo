pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Widgets
import "exchanges.mjs" as Exchanges
import "../common"

// The timeline: a rail with one step per question. The chosen one is big (icon, time, what it was about), its
// neighbours shrink step by step to an icon, then to dots. It stays in the middle, except near the end, where
// the rail ends right against what is on its right; the wheel, a drag or a click moves along the rail and the
// reply follows. A new conversation (BMO started a fresh session) opens a gap in the rail. A right click on a
// step asks for its menu (delete the exchange).
Item {
    id: bar

    required property Client client
    // a right click on the step of the exchange asked at `at`; anchor: the step, to put the menu under it
    signal menuAsked(real at, Item anchor)

    height: 48
    clip: true
    Behavior on width {
        NumberAnimation {
            duration: M3E.motion.defaultSpatial.duration
            easing.type: Easing.BezierSpline
            easing.bezierCurve: M3E.motion.defaultSpatial.curve
        }
    }

    // width of a step by its distance to the chosen one (the layout below uses the same)
    function stepWidth(d) {
        return [168, 92, 78, 24, 10][d] ?? 6;
    }
    // the middle of the step of exchange i on the screen (the IPC's tests click there)
    function pointOf(i) {
        const c = steps.itemAt(i), g = gapBefore(i);
        return c ? c.mapToGlobal(g + (c.width - g) / 2, c.height / 2) : null;
    }
    // the step of exchange i (its cell), for the IPC's tests
    function cellOf(i) {
        return steps.itemAt(i);
    }
    // the room a new conversation leaves before its first step
    readonly property int conversationGap: 14
    // the exchanges whose step already popped in (a step made again as it comes back on screen does not)
    property var popped: ({})
    function gapBefore(i) {
        return Exchanges.startsConversation(client.exchanges, i) ? conversationGap : 0;
    }
    readonly property var centers: {
        const out = [];
        let x = 0;
        for (let i = 0; i < client.exchanges.length; i++) {
            const w = stepWidth(Math.min(Math.abs(i - client.selected), 5));
            x += gapBefore(i);
            out.push(x + w / 2);
            x += w + rail.spacing;
        }
        return out;
    }
    readonly property real railWidth: client.exchanges.length ? (centers[centers.length - 1] + stepWidth(Math.min(Math.abs(client.exchanges.length - 1 - client.selected), 5)) / 2) : 0

    Row {
        id: rail
        height: parent.height
        spacing: 12
        // the chosen one in the middle, but the rail's end never leaves a gap before the mic
        x: Math.max(bar.width / 2 - (bar.centers[bar.client.selected] ?? 0), bar.width - bar.railWidth)
        Behavior on x {
            NumberAnimation {
                duration: M3E.motion.defaultSpatial.duration
                easing.type: Easing.BezierSpline
                easing.bezierCurve: M3E.motion.defaultSpatial.curve
            }
        }
        Repeater {
            id: steps
            model: bar.client.exchanges.length
            Item {
                id: cell
                required property int index
                readonly property int gap: bar.gapBefore(index)
                readonly property int d: Math.min(Math.abs(index - bar.client.selected), 5)
                // only the steps on screen (and 200 px around it) are made: a long history keeps the rest as room
                readonly property bool near: {
                    const c = (bar.centers[index] ?? 0) + rail.x;
                    return c > -200 && c < bar.width + 200;
                }
                width: gap + ((body.item as Item)?.implicitWidth ?? bar.stepWidth(d))
                height: rail.height
                Loader {
                    id: body
                    active: cell.near
                    width: cell.width
                    height: cell.height
                    sourceComponent: Item {
                        // the step's width, as it animates: the cell's
                        implicitWidth: step.width
                        // a new conversation: a short upright line in the gap
                        Rectangle {
                            visible: cell.gap > 0
                            x: (cell.gap - rail.spacing) / 2 - 1
                            anchors.verticalCenter: parent.verticalCenter
                            width: 2
                            height: 14
                            radius: 1
                            color: M3E.color.outlineVariant
                        }
                        // the rail: a link from the step before, within a conversation
                        Rectangle {
                            visible: cell.index > 0 && cell.gap === 0
                            x: -rail.spacing
                            anchors.verticalCenter: parent.verticalCenter
                            width: rail.spacing
                            height: 2
                            color: M3E.color.outlineVariant
                        }
                        Rectangle {
                            id: step
                            readonly property int index: cell.index
                            readonly property int d: Math.min(Math.abs(index - bar.client.selected), 5)
                            readonly property string icon: Exchanges.topicOf(bar.client.exchanges[index]).icon
                            readonly property string label: Exchanges.topicOf(bar.client.exchanges[index]).label
                            readonly property real at: bar.client.exchanges[index]?.at ?? 0
                            x: cell.gap
                            anchors.verticalCenter: parent.verticalCenter
                            width: bar.stepWidth(d)
                            height: [40, 32, 28, 24, 8][d] ?? 6
                            // Material 3 buttons: the chosen one tonal, its neighbours text buttons, the far ones dots
                            readonly property color content: d === 0 ? M3E.color.onSecondaryContainer : d < 4 ? M3E.color.primary : M3E.color.outline
                            radius: height / 2
                            color: d === 0 ? M3E.color.secondaryContainer : d < 4 ? "transparent" : M3E.color.outline
                            opacity: d === 5 ? 0.5 : 1
                            clip: true
                            Behavior on width {
                                NumberAnimation {
                                    duration: M3E.motion.defaultSpatial.duration
                                    easing.type: Easing.BezierSpline
                                    easing.bezierCurve: M3E.motion.defaultSpatial.curve
                                }
                            }
                            Behavior on height {
                                NumberAnimation {
                                    duration: M3E.motion.defaultSpatial.duration
                                    easing.type: Easing.BezierSpline
                                    easing.bezierCurve: M3E.motion.defaultSpatial.curve
                                }
                            }
                            Behavior on color {
                                ColorAnimation {
                                    duration: M3E.motion.defaultEffects.duration
                                    easing.type: Easing.BezierSpline
                                    easing.bezierCurve: M3E.motion.defaultEffects.curve
                                }
                            }
                            // the state layer
                            Rectangle {
                                anchors.fill: parent
                                radius: parent.radius
                                color: step.content
                                opacity: stepMouse.pressed ? M3E.state.pressed : stepMouse.containsMouse ? M3E.state.hover : 0
                            }
                            // a new exchange pops in
                            Component.onCompleted: {
                                if (index >= bar.client.popFrom)
                                    pop.start();
                            }
                            NumberAnimation on scale {
                                id: pop
                                running: false
                                from: 0
                                to: 1
                                duration: M3E.motion.fastSpatial.duration
                                easing.type: Easing.BezierSpline
                                easing.bezierCurve: M3E.motion.fastSpatial.curve
                            }
                            Row {
                                anchors.centerIn: parent
                                spacing: 8
                                visible: step.d < 4
                                DIcon {
                                    anchors.verticalCenter: parent.verticalCenter
                                    name: step.icon
                                    size: step.d === 0 ? 20 : step.d === 3 ? 14 : 18
                                    filled: step.d === 0
                                    color: step.content
                                }
                                M3Text {
                                    role: step.d === 0 ? M3E.type.labelLarge : step.d === 1 ? M3E.type.labelMedium : M3E.type.labelSmall
                                    anchors.verticalCenter: parent.verticalCenter
                                    visible: step.d < 3
                                    // the chosen one from another day says which
                                    text: (step.d === 0 && new Date(step.at).toDateString() !== new Date().toDateString() ? Qt.formatDateTime(new Date(step.at), "d MMM HH:mm") : Qt.formatTime(new Date(step.at), "HH:mm")) + (step.d === 0 ? "  ·  " + step.label : "")
                                    width: Math.min(implicitWidth, step.width - 50)
                                    elide: Text.ElideRight
                                    color: step.content
                                }
                            }
                            MouseArea {
                                id: stepMouse
                                Accessible.role: Accessible.Button
                                Accessible.name: step.label + " " + Qt.formatTime(new Date(step.at), "HH:mm")
                                anchors.fill: parent
                                anchors.margins: -4
                                hoverEnabled: true
                                acceptedButtons: Qt.LeftButton | Qt.RightButton
                                cursorShape: Qt.PointingHandCursor
                                onClicked: mouse => {
                                    if (mouse.button === Qt.RightButton)
                                        bar.menuAsked(step.at, step);
                                    else
                                        bar.client.selected = step.index;
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    // grab and drag the rail sideways: one step per 70 px
    DragHandler {
        property real last: 0
        target: null
        xAxis.enabled: true
        yAxis.enabled: false
        cursorShape: active ? Qt.ClosedHandCursor : Qt.ArrowCursor
        onActiveChanged: last = 0
        onTranslationChanged: {
            while (Math.abs(translation.x - last) >= 70) {
                const dir = translation.x - last > 0 ? -1 : 1;
                last -= dir * 70;
                bar.client.select(bar.client.selected + dir);
            }
        }
    }
    // the wheel walks the rail, one step per notch (a touchpad adds up its small moves)
    WheelHandler {
        property real acc: 0
        onWheel: e => {
            acc += Math.abs(e.angleDelta.x) > Math.abs(e.angleDelta.y) ? e.angleDelta.x : -e.angleDelta.y;
            while (Math.abs(acc) >= 120) {
                const dir = acc > 0 ? 1 : -1;
                acc -= dir * 120;
                bar.client.select(bar.client.selected + dir);
            }
        }
    }
}

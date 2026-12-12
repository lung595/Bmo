pragma ComponentBehavior: Bound

import QtQuick
import qs.Common
import qs.DCommon.Widgets
import "exchanges.mjs" as Exchanges

// The timeline: a rail with one step per question. The chosen one is big (icon, time, what it was about), its
// neighbours shrink step by step to an icon, then to dots. It stays in the middle, except near the end, where
// the rail ends right against what is on its right; the wheel, a drag or a click moves along the rail and the
// reply follows.
Item {
    id: bar

    required property Client client

    height: 48
    clip: true
    Behavior on width {
        NumberAnimation {
            duration: 220
            easing.type: Easing.OutCubic
        }
    }

    // width of a step by its distance to the chosen one (the layout below uses the same)
    function stepWidth(d) {
        return [168, 92, 78, 24, 10][d] ?? 6;
    }
    readonly property var centers: {
        const out = [];
        let x = 0;
        for (let i = 0; i < client.exchanges.length; i++) {
            const w = stepWidth(Math.min(Math.abs(i - client.selected), 5));
            out.push(x + w / 2);
            x += w + rail.spacing;
        }
        return out;
    }
    readonly property real railWidth: client.exchanges.length ? (centers[centers.length - 1] + stepWidth(Math.min(Math.abs(client.exchanges.length - 1 - client.selected), 5)) / 2) : 0

    Rectangle {
        x: rail.x + (bar.centers[0] ?? 0)
        width: (bar.centers[bar.centers.length - 1] ?? 0) - (bar.centers[0] ?? 0)
        anchors.verticalCenter: parent.verticalCenter
        height: 2
        radius: 1
        color: Theme.outline
        opacity: 0.45
    }
    Row {
        id: rail
        height: parent.height
        spacing: 8
        // the chosen one in the middle, but the rail's end never leaves a gap before the mic
        x: Math.max(bar.width / 2 - (bar.centers[bar.client.selected] ?? 0), bar.width - bar.railWidth)
        Behavior on x {
            SpringAnimation {
                spring: 3.5
                damping: 0.32
            }
        }
        Repeater {
            model: bar.client.exchanges.length
            Rectangle {
                id: step
                required property int index
                readonly property int d: Math.min(Math.abs(index - bar.client.selected), 5)
                readonly property var topic: Exchanges.topicOf(bar.client.exchanges[index])
                anchors.verticalCenter: parent.verticalCenter
                width: bar.stepWidth(d)
                height: [38, 32, 28, 24, 8][d] ?? 6
                // flat: barely rounded tabs; the chosen one a quiet tint of your colour
                radius: d < 4 ? 8 : height / 2
                // opaque, so the rail's line never shows through the chosen one
                color: d === 0 ? Qt.tint(Theme.surfaceContainer, Qt.alpha(Theme.primary, 0.14)) : d < 4 ? Theme.surfaceContainer : Theme.outline
                border.width: d === 0 ? 1 : 0
                border.color: Qt.alpha(Theme.primary, 0.35)
                opacity: d === 5 ? 0.5 : 1
                clip: true
                Behavior on width {
                    SpringAnimation {
                        spring: 3.5
                        damping: 0.32
                    }
                }
                Behavior on height {
                    SpringAnimation {
                        spring: 3.5
                        damping: 0.32
                    }
                }
                Behavior on color {
                    ColorAnimation {
                        duration: 180
                    }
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
                    duration: 450
                    easing.type: Easing.OutBack
                    easing.overshoot: 2.2
                }
                Row {
                    anchors.centerIn: parent
                    spacing: 6
                    visible: step.d < 4
                    DIcon {
                        anchors.verticalCenter: parent.verticalCenter
                        name: step.topic.icon
                        size: step.d === 0 ? 18 : step.d === 3 ? 12 : 15
                        filled: step.d === 0
                        color: step.d === 0 ? Theme.primary : step.d === 1 ? Theme.surfaceText : Theme.surfaceVariantText
                    }
                    Text {
                        anchors.verticalCenter: parent.verticalCenter
                        visible: step.d < 3
                        text: Qt.formatTime(new Date(bar.client.exchanges[step.index]?.at ?? 0), "HH:mm") + (step.d === 0 ? "  ·  " + step.topic.label : "")
                        width: Math.min(implicitWidth, step.width - 50)
                        elide: Text.ElideRight
                        color: step.d === 0 ? Theme.primary : step.d === 1 ? Theme.surfaceText : Theme.surfaceVariantText
                        font.pixelSize: step.d === 0 ? 13 : step.d === 1 ? 12 : 11
                        font.weight: step.d === 0 ? Font.DemiBold : Font.Medium
                    }
                }
                MouseArea {
                    anchors.fill: parent
                    anchors.margins: -4
                    cursorShape: Qt.PointingHandCursor
                    onClicked: bar.client.selected = step.index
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

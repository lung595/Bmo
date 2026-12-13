import QtQuick
import "../common"

// The summary's ring: how many of the cards are ready, the arc filled that much, the number inside
Item {
    id: ring

    property int value: 0
    property int total: 5

    implicitWidth: 40
    implicitHeight: 40
    onValueChanged: arc.requestPaint()
    onTotalChanged: arc.requestPaint()

    Canvas {
        id: arc
        anchors.fill: parent
        onPaint: {
            const c = getContext("2d");
            c.reset();
            const r = width / 2 - 3, start = -Math.PI / 2, k = ring.total ? ring.value / ring.total : 0;
            c.lineWidth = 4;
            c.lineCap = "round";
            c.strokeStyle = M3E.color.secondaryContainer;
            c.beginPath();
            c.arc(width / 2, height / 2, r, 0, 2 * Math.PI);
            c.stroke();
            if (k <= 0)
                return;
            c.strokeStyle = k >= 1 ? M3E.color.tertiary : M3E.color.primary;
            c.beginPath();
            c.arc(width / 2, height / 2, r, start, start + 2 * Math.PI * k);
            c.stroke();
        }
    }
    M3Text {
        anchors.centerIn: parent
        text: ring.value
        role: M3E.type.titleMedium
        emphasized: true
    }
}

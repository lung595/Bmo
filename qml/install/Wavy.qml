import QtQuick
import "../common"

// Material 3 Expressive's wavy linear progress: the part done waves, the rest is a flat track ending on a stop dot;
// pct below 0 (how far is unknown): a wavy piece runs across the track. It moves only while it shows.
Canvas {
    id: bar

    property real pct: -1
    property color color: M3E.color.primary
    property color track: M3E.color.secondaryContainer
    property real phase: 0

    implicitHeight: 10
    onPctChanged: requestPaint()
    onPhaseChanged: requestPaint()
    onWidthChanged: requestPaint()

    NumberAnimation on phase {
        from: 0
        to: 1
        duration: 1400
        loops: Animation.Infinite
        // only a wavy piece running across (how far is unknown) moves: a known share is drawn once
        running: bar.visible && bar.pct < 0
    }

    onPaint: {
        const c = getContext("2d");
        c.reset();
        const w = width, mid = height / 2, amp = 2.5, wave = 32, gap = 6, thick = 4, end = w - thick / 2;
        c.lineWidth = thick;
        c.lineCap = "round";
        let a = 0, b = 0;
        if (pct >= 0)
            b = thick / 2 + (end - thick / 2) * Math.min(100, pct) / 100;
        else {
            const len = w * 0.35;
            a = phase * (w + len) - len;
            b = a + len;
        }
        a = Math.max(thick / 2, a);
        b = Math.min(end, b);
        const flat = (x0, x1) => {
            if (x1 - x0 < 1)
                return;
            c.beginPath();
            c.moveTo(x0, mid);
            c.lineTo(x1, mid);
            c.stroke();
        };
        c.strokeStyle = track;
        if (pct < 0)
            flat(thick / 2, a - gap);
        flat(b + gap, pct >= 0 ? end - thick - gap : end);
        if (pct >= 0 && pct < 100) {
            c.fillStyle = color;
            c.beginPath();
            c.arc(end, mid, thick / 2, 0, 2 * Math.PI);
            c.fill();
        }
        if (b - a < 1)
            return;
        c.strokeStyle = color;
        c.beginPath();
        for (let x = a; x <= b; x += 2) {
            const y = mid + amp * Math.sin(2 * Math.PI * (x / wave - phase));
            if (x === a)
                c.moveTo(x, y);
            else
                c.lineTo(x, y);
        }
        c.stroke();
    }
}

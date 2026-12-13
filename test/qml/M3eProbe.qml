import QtQuick
import "../../qml/common"

// Reads the M3E tokens on the fake Theme (test/qml/fake) and prints them as JSON (m3e.test.ts)
QtObject {
    Component.onCompleted: {
        const colors = {}, bmo = {};
        for (const k in M3E.color)
            colors[k] = String(M3E.color[k]);
        for (const k in M3E.bmo)
            bmo[k] = String(M3E.bmo[k]);
        console.info("M3E " + JSON.stringify({
            "color": colors,
            "bmo": bmo,
            "shape": M3E.shape,
            "full": M3E.full(40),
            "font": M3E.font,
            "mono": M3E.mono,
            "type": M3E.type,
            "motion": M3E.motion,
            "easing": M3E.easing,
            "duration": M3E.duration,
            "state": M3E.state,
            "layer": String(M3E.layer("#000000", "#ffffff", M3E.state.hover)),
            "size": M3E.size
        }));
        Qt.callLater(Qt.quit);
    }
}

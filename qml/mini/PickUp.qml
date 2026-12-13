pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Wayland
import "../face"

// BMO picked up from the bar or the Island: he follows the pointer over the screen, lifted, wide-eyed; pulled out
// of his place he becomes the whole BMO of the chat. A layer over everything that never takes the pointer (the
// bar keeps it until the drop), loaded only while he is held.
PanelWindow { // qmllint disable uncreatable-type
    id: win

    // the pointer on the screen, and whether he left his place
    property point at
    property bool out: false
    property string style: "smooth"
    property bool comic: false
    property real poseRate: 0
    // his winter sweater, worn
    property bool sweater: false

    anchors {
        top: true
        left: true
        right: true
        bottom: true
    }
    color: "transparent"
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.namespace: "heybmo-pickup"
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
    mask: Region {}

    // still in his place: only the bar's BMO moves, lifted
    MiniFace {
        visible: !win.out
        width: 34
        height: 28
        x: win.at.x - width / 2
        y: win.at.y - height / 2
        scale: 1.1
        face: "wow"
        style: win.style
        comic: win.comic
    }
    // out: the whole BMO hangs from the pointer, his top in your hand
    Loader {
        active: win.out
        x: win.at.x - 80
        y: win.at.y - 50
        width: 160
        height: 190
        sourceComponent: Face {
            comic: win.comic
            poseRate: win.poseRate
            sweater: win.sweater
        }
    }
}

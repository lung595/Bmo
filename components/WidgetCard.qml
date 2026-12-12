import QtQuick
import qs.Common
import qs.DCommon.Common
import qs.DCommon.Widgets

// A live card under Bmo's screen: flat, a hairline border, the composer's colours. Closed, it is one line:
// the icon, the title and a short summary, then the card's main control (line) and an arrow that opens the
// card's own rows under it. In a row of several cards, the ones not chosen shrink to a pill with their icon.
Rectangle {
    id: card

    property string icon
    property string title
    property string summary
    property alias line: lineSlot.data
    // the width the line's control needs; the title and summary give way to it, then the control hides
    property real lineMin: 120
    // the line stays when the card is open (else the open card's rows already hold its control)
    property bool lineWhenFull: false
    // in a carousel: the card not in focus is a button that brings it into focus, the arrow asks the row to open it
    property bool inRow: false
    property bool focused: true
    property bool pill: false
    property bool full: false
    readonly property real fullHeight: 44 + body.implicitHeight + 12
    // the control goes in the line when it fits beside the icon and the arrow
    readonly property bool showLine: focused && !pill && (!full || lineWhenFull) && width - 86 >= lineMin
    default property alias content: body.data
    signal picked
    signal openRequested

    function toggle() {
        if (!focused)
            picked();
        else if (inRow && !full)
            openRequested();
        else
            full = !full;
    }

    onFocusedChanged: if (!focused)
        full = false
    height: full ? fullHeight : 44
    radius: 12
    clip: true
    color: Theme.surfaceContainer
    border.width: 1
    border.color: focused ? Qt.alpha(Theme.primary, 0.3) : Qt.alpha(Theme.outline, 0.18)
    // the same spatial spring as the strip that makes room for it, so the two move as one
    Behavior on height {
        DAnim {
            duration: Style.expressiveDurations.expressiveDefaultSpatial
            easing.bezierCurve: Style.expressiveCurves.expressiveDefaultSpatial
        }
    }

    // the header is one button under its controls: out of focus it brings the card into focus, else it opens or closes it
    StateLayer {
        anchors.fill: undefined
        width: parent.width
        height: 44
        bottomLeftRadius: card.full ? 0 : card.radius
        bottomRightRadius: card.full ? 0 : card.radius
        tooltipText: card.pill ? card.title : null
        Accessible.role: Accessible.Button
        Accessible.name: !card.focused ? card.title : (card.full ? "Close " : "Open ") + card.title
        onClicked: card.toggle()
    }
    DIcon {
        id: icon
        x: card.pill ? (card.width - size) / 2 : 14
        y: 13
        name: card.icon
        size: 18
        color: Theme.primary
    }
    Column {
        id: label
        readonly property real natural: Math.max(titleText.implicitWidth, sumText.implicitWidth)
        readonly property real room: Math.min(natural, 150, card.showLine ? card.width - 94 - card.lineMin : card.width - 56)
        x: 42
        width: Math.max(0, room)
        anchors.verticalCenter: icon.verticalCenter
        // too narrow to read: the icon (and the control) say what the card is
        visible: !card.pill && room >= Math.min(natural, 40)
        Text {
            id: titleText
            width: parent.width
            text: card.title
            elide: Text.ElideRight
            color: Theme.surfaceText
            font.pixelSize: 13
            font.weight: Font.DemiBold
        }
        Text {
            id: sumText
            width: parent.width
            visible: text !== ""
            text: card.summary
            elide: Text.ElideRight
            color: Theme.surfaceVariantText
            font.pixelSize: 11
        }
    }
    Item {
        id: lineSlot
        x: label.visible ? label.x + label.width + 8 : 42
        width: arrow.x - x - 6
        height: 44
        clip: true
        visible: card.showLine
    }
    DActionButton {
        id: arrow
        x: card.width - width - 6
        y: (44 - height) / 2
        visible: card.focused
        buttonSize: 32
        iconName: card.full ? "expand_less" : "expand_more"
        iconColor: Theme.surfaceVariantText
        tooltipText: card.full ? "Less" : "More"
        onClicked: card.toggle()
    }
    Column {
        id: body
        x: 14
        y: 44
        width: parent.width - 28
        spacing: 10
        // still drawn while the card folds
        visible: card.full || card.height > 45
    }
}

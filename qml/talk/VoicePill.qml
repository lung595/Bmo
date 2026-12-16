import QtQuick
import "../common"
import "../chat"
import "../mini"

// BMO speaking, as the closed Island shows him (IslandSlot lends it the power menu's compact face; Talk.qml says
// when): his face with its lips on his voice, the wave from his mouth, Stop. Collapsed, the Island has no layer that
// catches a click elsewhere: your apps keep the pointer while he talks. A click on him or his wave opens the chat on
// his answer, as talk mode's sheet did; Stop quiets him. On a side bar, his face alone. The Island sizes the pill from
// the length it is told, as DMS's own compact faces tell theirs.
Item {
    id: pill

    // Presence: his voice (speaking, and each sentence's mouth), and the settings his faces follow
    required property var presence
    // that Island's controller; none in a test of the pill alone
    property var controller: null
    readonly property bool vertical: controller?.isVertical === true
    // the Island's thickness: his face fits in it, as by the clock
    readonly property real thick: vertical ? width : height
    // how open his mouth is, newest last
    property var wave: []

    signal stopAsked
    signal chatAsked

    function report() {
        controller?.setDestinationContentLength?.("powermenu", vertical ? face.height : row.implicitWidth);
    }
    onVerticalChanged: report()
    onControllerChanged: report()
    Component.onCompleted: {
        report();
        // the sentences that came before the Island folded to the pill
        for (const m of presence?.mouths ?? [])
            face.speak(m.at, m.shapes, m.len, m.mood);
    }
    Accessible.role: Accessible.Pane
    Accessible.name: "BMO is speaking"

    MouseArea {
        anchors.fill: parent
        cursorShape: Qt.PointingHandCursor
        onClicked: pill.chatAsked()
    }

    Row {
        id: row
        anchors.centerIn: parent
        spacing: 8
        onImplicitWidthChanged: pill.report()

        MiniFace {
            id: face
            objectName: "face"
            anchors.verticalCenter: parent.verticalCenter
            height: Math.max(12, Math.min(28, pill.thick - 4))
            width: Math.round(height * 34 / 28)
            style: pill.presence?.settings?.miniStyle ?? "smooth"
            comic: pill.presence?.settings?.comic ?? false
            running: pill.visible
            onClicked: pill.chatAsked()
        }
        LevelBars {
            visible: !pill.vertical
            anchors.verticalCenter: parent.verticalCenter
            count: 12
            barWidth: 3
            spacing: 2
            maxHeight: Math.round(face.height * 0.7)
            levels: pill.wave
            color: M3E.bmo.primary
        }
        M3Button {
            visible: !pill.vertical
            anchors.verticalCenter: parent.verticalCenter
            width: Math.min(M3E.size.buttonXS, pill.thick)
            height: width
            variant: "standard"
            icon: "stop_circle"
            Accessible.name: "Stop talking"
            onClicked: pill.stopAsked()
        }
    }

    // the wave: his mouth's opening every 60 ms, while he speaks and until the wave has gone flat
    Timer {
        interval: 60
        repeat: true
        running: pill.visible && !pill.vertical && (face.lips !== null || pill.wave.some(v => v > 0))
        onTriggered: {
            const l = face.lips, w = pill.wave.length >= 12 ? pill.wave.slice(1) : pill.wave.slice();
            w.push(l ? Math.min(1, (l.up + l.dn) / 0.066) : 0);
            pill.wave = w;
        }
    }
    Connections {
        target: pill.presence
        ignoreUnknownSignals: true
        function onSpoke(at, shapes, len, mood) {
            face.speak(at, shapes, len, mood);
        }
        function onHushed() {
            face.hush();
        }
    }
}

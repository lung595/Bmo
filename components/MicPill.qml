import QtQuick
import qs.Common
import qs.DCommon.Widgets

// The mic at the end of the timeline: "hold Space" at rest, the mic's mute state from DMS, and
// live bars while you talk. A click mutes or unmutes.
Rectangle {
    id: pill
    property bool listening: false
    property bool muted: false
    property var levels: []
    // bumped when Space was pressed while muted: the pill shakes
    property int shake: 0
    signal toggleMute()

    width: row.implicitWidth + 24
    height: 36
    radius: 18
    color: listening ? Theme.primary : muted ? Qt.alpha(Theme.error, 0.16) : "transparent"
    border.width: listening ? 0 : 1.5
    border.color: muted ? Theme.error : Theme.outline
    Behavior on width {
        NumberAnimation {
            duration: 220
            easing.type: Easing.OutCubic
        }
    }
    Behavior on color {
        ColorAnimation {
            duration: 160
        }
    }

    onShakeChanged: nudge.restart()
    SequentialAnimation {
        id: nudge
        NumberAnimation { target: row; property: "x"; from: 12; to: 6; duration: 50 }
        NumberAnimation { target: row; property: "x"; to: 18; duration: 70 }
        NumberAnimation { target: row; property: "x"; to: 12; duration: 60 }
    }

    Row {
        id: row
        x: 12
        anchors.verticalCenter: parent.verticalCenter
        spacing: 8
        DIcon {
            anchors.verticalCenter: parent.verticalCenter
            name: pill.muted ? "mic_off" : "mic"
            size: 17
            filled: pill.listening
            color: pill.listening ? Theme.onPrimary : pill.muted ? Theme.error : Theme.surfaceVariantText
        }
        LevelBars {
            anchors.verticalCenter: parent.verticalCenter
            visible: pill.listening
            levels: pill.levels
            count: 9
            maxHeight: 20
            color: Theme.onPrimary
        }
        Text {
            anchors.verticalCenter: parent.verticalCenter
            visible: !pill.listening
            text: pill.muted ? "micro coupé" : "maintiens"
            color: pill.muted ? Theme.error : Theme.surfaceVariantText
            font.pixelSize: Theme.fontSizeSmall
            font.weight: pill.muted ? Font.Bold : Font.Normal
        }
        Rectangle {
            anchors.verticalCenter: parent.verticalCenter
            visible: !pill.listening && !pill.muted
            width: key.implicitWidth + 14
            height: 22
            radius: 7
            color: Theme.surfaceContainerHighest
            Text {
                id: key
                anchors.centerIn: parent
                text: "Espace"
                color: Theme.surfaceText
                font.pixelSize: 11
                font.weight: Font.Bold
            }
        }
    }
    MouseArea {
        anchors.fill: parent
        cursorShape: Qt.PointingHandCursor
        onClicked: pill.toggleMute()
    }
}

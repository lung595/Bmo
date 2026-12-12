import QtQuick
import qs.Common
import qs.DCommon.Widgets

// The mic pill under the screen: mute button, your voice as bars, the mic volume (or the time while
// you talk); under it the source, the language whisper listens for, and a warning when the level is
// off. Quiet at rest, it lights up while you hold Space.
Column {
    id: panel
    property bool listening: false
    property bool muted: false
    property var levels: []
    property int levelCount: 44
    property string warn: ""
    property string lang: "fr"
    property real since: 0
    property int volume: 0
    property string source: ""
    // false leaves the pill's place to the field above it
    property bool pillShown: true
    signal toggleMute()
    signal nextLang()

    spacing: 8

    Rectangle {
        width: parent.width
        height: 56
        radius: 28
        opacity: panel.pillShown ? 1 : 0
        scale: panel.pillShown ? 1 : 0.96
        Behavior on opacity {
            NumberAnimation {
                duration: 150
            }
        }
        Behavior on scale {
            NumberAnimation {
                duration: 200
                easing.type: Easing.OutBack
            }
        }
        color: panel.listening ? Theme.primary : Theme.surfaceContainer
        Behavior on color {
            ColorAnimation {
                duration: 180
            }
        }

        // mute / unmute
        Rectangle {
            id: muteBtn
            x: 7
            anchors.verticalCenter: parent.verticalCenter
            width: 42
            height: 42
            radius: 21
            color: panel.listening ? Theme.onPrimary : panel.muted ? Theme.error : Theme.surfaceText
            DIcon {
                anchors.centerIn: parent
                name: panel.muted ? "mic_off" : "mic"
                size: 20
                filled: true
                color: panel.listening ? Theme.primary : panel.muted ? Theme.onError : Theme.surfaceContainer
            }
            MouseArea {
                anchors.fill: parent
                cursorShape: Qt.PointingHandCursor
                onClicked: panel.toggleMute()
            }
        }
        LevelBars {
            id: wave
            anchors.left: muteBtn.right
            anchors.leftMargin: 14
            anchors.right: readout.left
            anchors.rightMargin: 14
            anchors.verticalCenter: parent.verticalCenter
            count: Math.max(8, Math.floor(width / 6))
            barWidth: 3
            spacing: 3
            maxHeight: 28
            levels: panel.listening ? panel.levels : []
            color: panel.listening ? Theme.onPrimary : Theme.surfaceVariantText
            opacity: panel.muted ? 0.35 : 1
        }
        Text {
            id: readout
            anchors.right: parent.right
            anchors.rightMargin: 20
            anchors.verticalCenter: parent.verticalCenter
            // the time you have been talking, or the mic volume
            property real now: Date.now()
            Connections {
                target: panel
                function onListeningChanged() {
                    readout.now = Date.now();
                }
            }
            Timer {
                running: panel.listening
                repeat: true
                interval: 250
                onTriggered: readout.now = Date.now()
            }
            text: panel.listening ? Math.floor((now - panel.since) / 60000) + ":" + String(Math.floor((now - panel.since) / 1000) % 60).padStart(2, "0") : panel.muted ? "coupé" : panel.volume + " %"
            color: panel.listening ? Theme.onPrimary : Theme.surfaceText
            font.pixelSize: Theme.fontSizeMedium
            font.weight: Font.Bold
        }
    }

    Row {
        x: 20
        spacing: 10
        height: 20
        DIcon {
            anchors.verticalCenter: parent.verticalCenter
            name: "mic"
            size: 13
            color: Theme.outline
        }
        Text {
            anchors.verticalCenter: parent.verticalCenter
            width: Math.min(implicitWidth, panel.width - 220)
            elide: Text.ElideRight
            text: panel.source || "aucun micro"
            color: Theme.outline
            font.pixelSize: 11
        }
        // the language whisper listens for; a click switches FR → EN → Auto
        Rectangle {
            anchors.verticalCenter: parent.verticalCenter
            width: langText.implicitWidth + 14
            height: 20
            radius: 6
            color: Theme.surfaceContainerHigh
            Text {
                id: langText
                anchors.centerIn: parent
                text: panel.lang === "auto" ? "Auto" : panel.lang.toUpperCase()
                color: Theme.surfaceText
                font.pixelSize: 11
                font.weight: Font.Bold
            }
            MouseArea {
                anchors.fill: parent
                cursorShape: Qt.PointingHandCursor
                onClicked: panel.nextLang()
            }
        }
        // the mic is set too low, or clips
        Rectangle {
            anchors.verticalCenter: parent.verticalCenter
            visible: panel.warn !== ""
            width: warnRow.implicitWidth + 14
            height: 20
            radius: 6
            color: Qt.alpha(Theme.error, 0.18)
            Row {
                id: warnRow
                anchors.centerIn: parent
                spacing: 4
                DIcon {
                    anchors.verticalCenter: parent.verticalCenter
                    name: "warning"
                    size: 12
                    color: Theme.error
                }
                Text {
                    anchors.verticalCenter: parent.verticalCenter
                    text: panel.warn === "clip" ? "ça sature : baisse le micro" : "micro trop faible : monte-le"
                    color: Theme.error
                    font.pixelSize: 11
                    font.weight: Font.Bold
                }
            }
        }
    }
}

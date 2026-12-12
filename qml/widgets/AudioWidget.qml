pragma ComponentBehavior: Bound

import QtQuick
import Quickshell.Widgets
import qs.Common
import qs.Services
import qs.DCommon.Widgets

// Volume and music: the volume and mute, where the sound goes, and what plays (cover, title, controls, progress).
// Live: every value follows the services, whoever changes it; the user always wins (Hold).
WidgetCard {
    id: root

    signal kept(string key, var value)

    readonly property var audio: AudioService.sink?.audio ?? null
    readonly property int volume: audio ? Math.round(audio.volume * 100) : 0
    readonly property var outputs: AudioService.allNodes.filter(n => n.audio && n.isSink && !n.isStream)
    readonly property var player: MprisController.activePlayer

    icon: "volume_up"
    title: "Audio"
    summary: root.audio?.muted ? "muted" : root.volume + "%"
    lineWhenFull: true
    lineMin: 128

    Hold {
        id: volumeHold
        key: "volume"
        value: root.volume
        pressed: slider.isDragging
        onApply: v => {
            if (!root.audio)
                return;
            root.audio.volume = v / 100;
            if (v > 0 && root.audio.muted)
                root.audio.muted = false;
        }
        onKept: (k, v) => root.kept(k, v)
    }
    Hold {
        id: muteHold
        key: "mute"
        value: root.audio?.muted ?? false
        onApply: v => {
            if (root.audio)
                root.audio.muted = v;
        }
        onKept: (k, v) => root.kept(k, v)
    }
    Hold {
        id: outputHold
        key: "output"
        value: AudioService.sink?.name ?? ""
        onApply: v => AudioService.setDefaultSinkByName(v)
        onKept: (k, v) => root.kept(k, v)
    }

    // the volume, the mute on its left: the card's line
    line: Row {
        width: parent?.width ?? 0
        height: parent?.height ?? 0
        spacing: 8
        DActionButton {
            id: muteBtn
            anchors.verticalCenter: parent.verticalCenter
            buttonSize: 32
            iconName: AudioService.volumeIconName(AudioService.sink)
            iconColor: root.audio?.muted ? Theme.error : Theme.surfaceText
            tooltipText: root.audio?.muted ? "Unmute" : "Mute"
            enabled: root.audio !== null
            onClicked: muteHold.set(!root.audio.muted)
        }
        DSlider {
            id: slider
            // in the carousel the wheel moves between cards, not the value (an open card keeps it)
            wheelEnabled: !root.inRow || root.full
            anchors.verticalCenter: parent.verticalCenter
            width: parent.width - muteBtn.width - 8
            minimum: 0
            maximum: AudioService.sinkMaxVolume ?? 100
            unit: "%"
            enabled: root.audio !== null
            onSliderValueChanged: v => volumeHold.set(v)
            Binding on value {
                value: root.volume
                when: !slider.isDragging
                restoreMode: Binding.RestoreNone
            }
        }
    }

    // where the sound goes: one chip per output, the current one filled
    Flow {
        width: parent.width
        spacing: 6
        visible: root.outputs.length > 1
        Repeater {
            model: root.outputs
            Rectangle {
                id: chip
                required property var modelData
                readonly property bool current: modelData === AudioService.sink
                width: chipRow.implicitWidth + 20
                height: 30
                radius: 8
                color: chip.current ? Qt.alpha(Theme.primary, 0.16) : "transparent"
                border.width: 1
                border.color: chip.current ? Qt.alpha(Theme.primary, 0.45) : Qt.alpha(Theme.outline, 0.3)
                Row {
                    id: chipRow
                    anchors.centerIn: parent
                    spacing: 6
                    DIcon {
                        anchors.verticalCenter: parent.verticalCenter
                        name: AudioService.sinkIcon(chip.modelData)
                        size: 15
                        color: chip.current ? Theme.primary : Theme.surfaceVariantText
                    }
                    Text {
                        anchors.verticalCenter: parent.verticalCenter
                        width: Math.min(implicitWidth, root.width - 90)
                        text: AudioService.displayName(chip.modelData)
                        elide: Text.ElideRight
                        color: chip.current ? Theme.primary : Theme.surfaceText
                        font.pixelSize: 12
                        font.weight: chip.current ? Font.DemiBold : Font.Normal
                    }
                }
                MouseArea {
                    anchors.fill: parent
                    cursorShape: Qt.PointingHandCursor
                    onClicked: outputHold.set(chip.modelData.name)
                }
            }
        }
    }

    // what plays: the cover, the title and the artist, the buttons, the progress
    Row {
        width: parent.width
        spacing: 12
        visible: !!root.player
        Component.onCompleted: MprisController.addPositionRef()
        Component.onDestruction: MprisController.removePositionRef()
        ClippingRectangle {
            width: 56
            height: 56
            radius: 8
            color: Theme.surfaceContainerHigh
            DIcon {
                anchors.centerIn: parent
                name: "music_note"
                size: 24
                color: Theme.surfaceVariantText
                visible: cover.status !== Image.Ready
            }
            Image {
                id: cover
                anchors.fill: parent
                source: root.player?.trackArtUrl ?? ""
                fillMode: Image.PreserveAspectCrop
                sourceSize.width: 112
                asynchronous: true
            }
        }
        Column {
            width: parent.width - 68
            spacing: 2
            Item {
                width: parent.width
                height: 34
                Column {
                    anchors.left: parent.left
                    anchors.right: buttons.left
                    anchors.rightMargin: 8
                    anchors.verticalCenter: parent.verticalCenter
                    Text {
                        width: parent.width
                        text: root.player?.trackTitle || "Nothing playing"
                        elide: Text.ElideRight
                        color: Theme.surfaceText
                        font.pixelSize: 13
                        font.weight: Font.DemiBold
                    }
                    Text {
                        width: parent.width
                        text: root.player?.trackArtist ?? ""
                        elide: Text.ElideRight
                        color: Theme.surfaceVariantText
                        font.pixelSize: 12
                    }
                }
                Row {
                    id: buttons
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 2
                    DActionButton {
                        buttonSize: 30
                        iconName: "skip_previous"
                        iconColor: Theme.surfaceText
                        enabled: root.player?.canGoPrevious ?? false
                        onClicked: MprisController.previous()
                    }
                    DActionButton {
                        buttonSize: 34
                        iconName: root.player?.isPlaying ? "pause" : "play_arrow"
                        iconColor: Theme.onPrimary
                        backgroundColor: Theme.primary
                        onClicked: MprisController.playPause()
                    }
                    DActionButton {
                        buttonSize: 30
                        iconName: "skip_next"
                        iconColor: Theme.surfaceText
                        enabled: root.player?.canGoNext ?? false
                        onClicked: MprisController.next()
                    }
                }
            }
            M3WaveProgress {
                width: parent.width
                height: 14
                value: root.player && root.player.length > 0 ? Math.min(1, root.player.position / root.player.length) : 0
                isPlaying: root.player?.isPlaying ?? false
                trackColor: Qt.alpha(Theme.outline, 0.3)
            }
        }
    }
}

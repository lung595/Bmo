pragma ComponentBehavior: Bound

import QtQuick
import Quickshell.Widgets
import qs.Services
import qs.DCommon.Widgets
import "../common"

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
        M3Button {
            id: muteBtn
            anchors.verticalCenter: parent.verticalCenter
            variant: "standard"
            size: "xs"
            icon: AudioService.volumeIconName(AudioService.sink)
            // muted: the icon in the error colour
            roles: root.audio?.muted ? Object.assign({}, M3E.color, {
                "onSurfaceVariant": M3E.color.error
            }) : M3E.color
            Accessible.name: root.audio?.muted ? "Unmute" : "Mute"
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

    // where the sound goes: one filter chip per output, the current one selected (secondary container, a check)
    Flow {
        width: parent.width
        spacing: 8
        visible: root.outputs.length > 1
        Repeater {
            model: root.outputs
            Rectangle {
                id: chip
                required property var modelData
                readonly property bool current: modelData === AudioService.sink
                readonly property color content: current ? M3E.color.onSecondaryContainer : M3E.color.onSurfaceVariant
                width: chipRow.implicitWidth + 24
                height: M3E.size.chip
                radius: M3E.shape.small
                color: chip.current ? M3E.color.secondaryContainer : "transparent"
                border.width: chip.current ? 0 : 1
                border.color: M3E.color.outlineVariant
                Accessible.role: Accessible.RadioButton
                Accessible.name: AudioService.displayName(chip.modelData)
                Accessible.checked: chip.current
                // the state layer
                Rectangle {
                    anchors.fill: parent
                    radius: parent.radius
                    color: chip.content
                    opacity: chipMouse.pressed ? M3E.state.pressed : chipMouse.containsMouse ? M3E.state.hover : 0
                }
                Row {
                    id: chipRow
                    anchors.centerIn: parent
                    spacing: 8
                    DIcon {
                        anchors.verticalCenter: parent.verticalCenter
                        name: chip.current ? "check" : AudioService.sinkIcon(chip.modelData)
                        size: M3E.size.chipIcon
                        color: chip.content
                    }
                    M3Text {
                        role: M3E.type.labelLarge
                        anchors.verticalCenter: parent.verticalCenter
                        width: Math.min(implicitWidth, root.width - 90)
                        text: AudioService.displayName(chip.modelData)
                        elide: Text.ElideRight
                        color: chip.content
                    }
                }
                MouseArea {
                    id: chipMouse
                    anchors.fill: parent
                    hoverEnabled: true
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
            radius: M3E.shape.small
            color: M3E.color.surfaceContainerHigh
            DIcon {
                anchors.centerIn: parent
                name: "music_note"
                size: 24
                color: M3E.color.onSurfaceVariant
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
                    M3Text {
                        role: M3E.type.labelLarge
                        width: parent.width
                        text: root.player?.trackTitle || "Nothing playing"
                        elide: Text.ElideRight
                    }
                    M3Text {
                        role: M3E.type.bodySmall
                        width: parent.width
                        text: root.player?.trackArtist ?? ""
                        elide: Text.ElideRight
                        color: M3E.color.onSurfaceVariant
                    }
                }
                Row {
                    id: buttons
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 4
                    M3Button {
                        anchors.verticalCenter: parent.verticalCenter
                        variant: "standard"
                        size: "xs"
                        icon: "skip_previous"
                        Accessible.name: "Previous"
                        enabled: root.player?.canGoPrevious ?? false
                        onClicked: MprisController.previous()
                    }
                    M3Button {
                        anchors.verticalCenter: parent.verticalCenter
                        variant: "filled"
                        size: "xs"
                        icon: root.player?.isPlaying ? "pause" : "play_arrow"
                        Accessible.name: root.player?.isPlaying ? "Pause" : "Play"
                        onClicked: MprisController.playPause()
                    }
                    M3Button {
                        anchors.verticalCenter: parent.verticalCenter
                        variant: "standard"
                        size: "xs"
                        icon: "skip_next"
                        Accessible.name: "Next"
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
                trackColor: M3E.color.secondaryContainer
            }
        }
    }
}

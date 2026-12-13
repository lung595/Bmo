pragma ComponentBehavior: Bound

import QtQuick
import qs.Common
import qs.Services
import qs.DCommon.Widgets

// The microphone menu: mute and volume on top, then the sources DMS shows in its input panel (hidden ones left
// out); a click makes one the default. The last row opens the voice dictionary.
GlassMenu {
    id: menu

    property bool muted: false
    signal picked
    signal dictionaryRequested

    // title and mute
    Item {
        width: parent.width
        height: 40
        Text {
            anchors.left: parent.left
            anchors.leftMargin: 8
            anchors.verticalCenter: parent.verticalCenter
            text: "Microphone"
            color: Theme.surfaceText
            font.pixelSize: 13
            font.weight: Font.DemiBold
        }
        Rectangle {
            anchors.right: parent.right
            anchors.rightMargin: 8
            anchors.verticalCenter: parent.verticalCenter
            width: muteRow.implicitWidth + 20
            height: 28
            radius: 14
            color: menu.muted ? Qt.alpha(Theme.error, 0.16) : muteMouse.containsMouse ? Theme.surfaceContainerHigh : "transparent"
            border.width: 1
            border.color: menu.muted ? Qt.alpha(Theme.error, 0.4) : Qt.alpha(Theme.outline, 0.25)
            Row {
                id: muteRow
                anchors.centerIn: parent
                spacing: 6
                DIcon {
                    anchors.verticalCenter: parent.verticalCenter
                    name: menu.muted ? "mic_off" : "mic"
                    size: 14
                    color: menu.muted ? Theme.error : Theme.surfaceVariantText
                }
                Text {
                    anchors.verticalCenter: parent.verticalCenter
                    text: menu.muted ? "Muted" : "Mute"
                    color: menu.muted ? Theme.error : Theme.surfaceVariantText
                    font.pixelSize: 12
                }
            }
            MouseArea {
                id: muteMouse
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: AudioService.toggleMicMute()
            }
        }
    }
    // the volume, its value written beside it (the slider's own bubble would cover the title row)
    Item {
        width: parent.width
        height: 40
        DSlider {
            x: 8
            width: parent.width - 16 - 48
            height: 40
            minimum: 0
            maximum: 100
            value: AudioService.sourceVolumePercent
            startIcon: "mic"
            showValue: false
            enabled: !menu.muted
            onSliderValueChanged: v => AudioService.setMicVolume(v)
        }
        Text {
            anchors.right: parent.right
            anchors.rightMargin: 8
            anchors.verticalCenter: parent.verticalCenter
            width: 40
            horizontalAlignment: Text.AlignRight
            text: AudioService.sourceVolumePercent + "%"
            color: menu.muted ? Theme.surfaceVariantText : Theme.surfaceText
            font.pixelSize: 12
            font.weight: Font.DemiBold
            font.features: {
                "tnum": 1
            }
        }
    }
    MenuRule {}
    Repeater {
        model: {
            const hidden = SessionData.hiddenInputDeviceNames ?? [];
            return AudioService.allNodes.filter(n => n.audio && !n.isSink && !n.isStream && !hidden.includes(n.name));
        }
        Rectangle {
            id: row
            required property var modelData
            readonly property bool here: modelData === AudioService.source
            width: parent.width
            height: 48
            radius: 10
            color: srcMouse.containsMouse ? Qt.alpha(Theme.surfaceText, 0.06) : "transparent"
            Rectangle {
                id: srcBadge
                anchors.left: parent.left
                anchors.leftMargin: 8
                anchors.verticalCenter: parent.verticalCenter
                width: 32
                height: 32
                radius: 16
                color: row.here ? Theme.primary : Theme.surfaceContainerHighest
                DIcon {
                    anchors.centerIn: parent
                    name: /usb|scarlett|focusrite|interface/i.test(row.modelData.name + row.modelData.description) ? "settings_input_component" : /blue|headset|bluez/i.test(row.modelData.name) ? "headset_mic" : /webcam|camera|video/i.test(row.modelData.name + row.modelData.description) ? "videocam" : "mic"
                    size: 16
                    color: row.here ? Theme.onPrimary : Theme.surfaceVariantText
                }
            }
            Column {
                anchors.left: srcBadge.right
                anchors.leftMargin: 12
                anchors.right: srcCheck.left
                anchors.rightMargin: 8
                anchors.verticalCenter: parent.verticalCenter
                spacing: 1
                Text {
                    width: parent.width
                    text: AudioService.displayName(row.modelData)
                    elide: Text.ElideRight
                    color: Theme.surfaceText
                    font.pixelSize: 13
                    font.weight: row.here ? Font.DemiBold : Font.Medium
                }
                Text {
                    width: parent.width
                    text: row.here ? "In use" : "Available"
                    color: row.here ? Theme.primary : Theme.surfaceVariantText
                    font.pixelSize: 11
                }
            }
            DIcon {
                id: srcCheck
                anchors.right: parent.right
                anchors.rightMargin: 8
                anchors.verticalCenter: parent.verticalCenter
                name: "check"
                size: 18
                color: Theme.primary
                opacity: row.here ? 1 : 0
            }
            MouseArea {
                id: srcMouse
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: {
                    if (row.modelData?.name)
                        AudioService.setDefaultSourceByName(row.modelData.name);
                    menu.picked();
                }
            }
        }
    }
    MenuRule {}
    // the words whisper should know and its fixes
    Rectangle {
        width: parent.width
        height: 40
        radius: 10
        color: dictMouse.containsMouse ? Qt.alpha(Theme.surfaceText, 0.06) : "transparent"
        DIcon {
            id: dictIcon
            anchors.left: parent.left
            anchors.leftMargin: 16
            anchors.verticalCenter: parent.verticalCenter
            name: "menu_book"
            size: 18
            color: Theme.surfaceVariantText
        }
        Text {
            anchors.left: dictIcon.right
            anchors.leftMargin: 16
            anchors.verticalCenter: parent.verticalCenter
            text: "Voice dictionary…"
            color: Theme.surfaceText
            font.pixelSize: 13
        }
        MouseArea {
            id: dictMouse
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: menu.dictionaryRequested()
        }
    }
}

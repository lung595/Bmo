pragma ComponentBehavior: Bound

import QtQuick
import qs.Common
import qs.Services
import qs.DCommon.Widgets
import "../common"

// The microphone menu: mute and volume on top, then the sources DMS shows in its input panel (hidden ones left
// out); a click makes one the default. The last row opens the voice dictionary.
MenuSurface {
    id: menu

    property bool muted: false
    signal picked
    signal dictionaryRequested

    // title and mute
    Item {
        width: parent.width
        height: 48
        M3Text {
            role: M3E.type.titleSmall
            anchors.left: parent.left
            anchors.leftMargin: 12
            anchors.verticalCenter: parent.verticalCenter
            text: "Microphone"
        }
        M3Button {
            anchors.right: parent.right
            anchors.rightMargin: 8
            anchors.verticalCenter: parent.verticalCenter
            variant: "outlined"
            size: "xs"
            toggle: true
            selected: menu.muted
            icon: "mic_off"
            label: menu.muted ? "Muted" : "Mute"
            onClicked: AudioService.toggleMicMute()
        }
    }
    // the volume, its value written beside it (the slider's own bubble would cover the title row)
    Item {
        width: parent.width
        height: 40
        DSlider {
            x: 4
            width: parent.width - 12 - 48
            height: 40
            minimum: 0
            maximum: 100
            value: AudioService.sourceVolumePercent
            startIcon: "mic"
            showValue: false
            enabled: !menu.muted
            onSliderValueChanged: v => AudioService.setMicVolume(v)
        }
        M3Text {
            role: M3E.type.labelMedium
            anchors.right: parent.right
            anchors.rightMargin: 12
            anchors.verticalCenter: parent.verticalCenter
            width: 40
            horizontalAlignment: Text.AlignRight
            text: AudioService.sourceVolumePercent + "%"
            color: menu.muted ? M3E.color.onSurfaceVariant : M3E.color.onSurface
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
        MenuItem {
            id: row
            required property var modelData
            readonly property bool here: modelData === AudioService.source
            icon: /usb|scarlett|focusrite|interface/i.test(modelData.name + modelData.description) ? "settings_input_component" : /blue|headset|bluez/i.test(modelData.name) ? "headset_mic" : /webcam|camera|video/i.test(modelData.name + modelData.description) ? "videocam" : "mic"
            label: AudioService.displayName(modelData)
            supporting: here ? "In use" : "Available"
            selected: here
            onClicked: {
                if (row.modelData?.name)
                    AudioService.setDefaultSourceByName(row.modelData.name);
                menu.picked();
            }
        }
    }
    MenuRule {}
    // the words whisper should know and its fixes
    MenuItem {
        icon: "menu_book"
        label: "Voice dictionary…"
        onClicked: menu.dictionaryRequested()
    }
}

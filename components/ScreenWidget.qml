import QtQuick
import qs.Common
import qs.Services
import qs.DCommon.Widgets

// The screen: one brightness slider per screen, night mode on or off and its colour temperature. Live from
// DMS BrightnessService, NightModeService and SessionData; the user always wins on every control (Hold).
WidgetCard {
    id: root

    signal kept(string key, var value)

    // the screens only (a keyboard light is no screen)
    readonly property var screens: (BrightnessService.devices ?? []).filter(d => ["backlight", "ddc", "software"].includes(d.class))

    icon: "brightness_medium"
    title: "Screen"

    // one slider per screen, its name above
    Repeater {
        model: root.screens
        Column {
            id: scr
            required property var modelData
            readonly property int level: {
                BrightnessService.brightnessVersion;
                return Math.round(BrightnessService.getDeviceBrightness(modelData.name));
            }
            width: parent.width
            spacing: 4
            Hold {
                id: hold
                key: "brightness:" + scr.modelData.name
                value: scr.level
                pressed: slider.isDragging
                onApply: v => BrightnessService.setBrightness(v, scr.modelData.name, true)
                onKept: (k, v) => root.kept(k, v)
            }
            Text {
                text: BrightnessService.deviceTitle(scr.modelData) + "  ·  " + scr.level + "%"
                color: Theme.surfaceVariantText
                font.pixelSize: 12
                font.weight: Font.Medium
            }
            DSlider {
                id: slider
                width: parent.width
                minimum: BrightnessService.brightnessMinimum(scr.modelData)
                maximum: BrightnessService.brightnessMaximum(scr.modelData)
                unit: "%"
                startIcon: "brightness_low"
                onSliderValueChanged: v => hold.set(v)
                Binding on value {
                    value: scr.level
                    when: !slider.isDragging
                    restoreMode: Binding.RestoreNone
                }
            }
        }
    }
    Text {
        visible: root.screens.length === 0
        text: "No screen brightness control here."
        color: Theme.surfaceVariantText
        font.pixelSize: 12
    }

    Hold {
        id: nightHold
        key: "night"
        value: NightModeService.nightModeEnabled
        onApply: v => v ? NightModeService.enableNightMode() : NightModeService.disableNightMode()
        onKept: (k, v) => root.kept(k, v)
    }
    Hold {
        id: tempHold
        key: "temperature"
        value: SessionData.nightModeTemperature
        pressed: temp.isDragging
        onApply: v => {
            SessionData.setNightModeTemperature(v);
            if (SessionData.nightModeHighTemperature < v)
                SessionData.setNightModeHighTemperature(v);
        }
        onKept: (k, v) => root.kept(k, v)
    }
    // night mode: the switch, then how warm
    Item {
        width: parent.width
        height: 30
        Row {
            anchors.verticalCenter: parent.verticalCenter
            spacing: 8
            DIcon {
                anchors.verticalCenter: parent.verticalCenter
                name: NightModeService.nightModeEnabled ? "nightlight" : "dark_mode"
                size: 18
                color: NightModeService.nightModeEnabled ? Theme.primary : Theme.surfaceVariantText
            }
            Text {
                anchors.verticalCenter: parent.verticalCenter
                text: NightModeService.automationAvailable ? "Night mode  ·  " + SessionData.nightModeTemperature + " K" : "Night mode · not available"
                color: Theme.surfaceText
                font.pixelSize: 13
            }
        }
        DToggle {
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            visible: NightModeService.automationAvailable
            checked: NightModeService.nightModeEnabled
            onToggled: v => nightHold.set(v)
        }
    }
    DSlider {
        id: temp
        width: parent.width
        visible: NightModeService.automationAvailable
        minimum: 1000
        maximum: 6000
        step: 100
        unit: "K"
        startIcon: "thermostat"
        onSliderValueChanged: v => tempHold.set(v)
        Binding on value {
            value: SessionData.nightModeTemperature
            when: !temp.isDragging
            restoreMode: Binding.RestoreNone
        }
    }
}

pragma ComponentBehavior: Bound

import QtQuick
import qs.Common
import qs.Services
import qs.DCommon.Widgets
import "../common"

// The screen: one brightness slider per screen, night mode on or off and its colour temperature. Live from
// DMS BrightnessService, NightModeService and SessionData; the user always wins on every control (Hold).
WidgetCard {
    id: root

    signal kept(string key, var value)

    // the screens only (a keyboard light is no screen)
    readonly property var screens: (BrightnessService.devices ?? []).filter(d => ["backlight", "ddc", "software"].includes(d.class))

    icon: "brightness_medium"
    title: "Screen"
    readonly property var first: screens[0] ?? null
    readonly property int firstLevel: {
        // read for the dependency only: getDeviceBrightness() is a function, no binding sees it change
        BrightnessService.brightnessVersion; // qmllint disable confusing-expression-statement
        return first ? Math.round(BrightnessService.getDeviceBrightness(first.name)) : 0;
    }
    summary: (first ? firstLevel + "%" : "") + (NightModeService.nightModeEnabled ? (first ? " · " : "") + "night" : "")

    // the first screen's brightness: the card's line
    lineMin: 80
    line: Item {
        width: parent?.width ?? 0
        height: parent?.height ?? 0
        Hold {
            id: lineHold
            key: "brightness:" + (root.first?.name ?? "")
            value: root.firstLevel
            pressed: lineSlider.isDragging
            onApply: v => BrightnessService.setBrightness(v, root.first.name, true)
            onKept: (k, v) => root.kept(k, v)
        }
        DSlider {
            id: lineSlider
            // in the carousel the wheel moves between cards, not the value (an open card keeps it)
            wheelEnabled: !root.inRow || root.full
            anchors.verticalCenter: parent.verticalCenter
            width: parent.width
            visible: root.first !== null
            minimum: root.first ? BrightnessService.brightnessMinimum(root.first) : 0
            maximum: root.first ? BrightnessService.brightnessMaximum(root.first) : 100
            unit: "%"
            onSliderValueChanged: v => lineHold.set(v)
            Binding on value {
                value: root.firstLevel
                when: !lineSlider.isDragging
                restoreMode: Binding.RestoreNone
            }
        }
    }

    // one slider per screen, its name above
    Repeater {
        model: root.screens
        Column {
            id: scr
            required property var modelData
            readonly property int level: {
                // read for the dependency only: getDeviceBrightness() is a function, no binding sees it change
                BrightnessService.brightnessVersion; // qmllint disable confusing-expression-statement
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
            M3Text {
                role: M3E.type.labelMedium
                text: BrightnessService.deviceTitle(scr.modelData) + "  ·  " + scr.level + "%"
                color: Theme.surfaceVariantText
            }
            DSlider {
                id: slider
                wheelEnabled: !root.inRow || root.full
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
    M3Text {
        role: M3E.type.bodySmall
        visible: root.screens.length === 0
        text: "No screen brightness control here."
        color: Theme.surfaceVariantText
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
            M3Text {
                role: M3E.type.bodyMedium
                anchors.verticalCenter: parent.verticalCenter
                text: NightModeService.automationAvailable ? "Night mode  ·  " + SessionData.nightModeTemperature + " K" : "Night mode · not available"
                color: Theme.surfaceText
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
        wheelEnabled: !root.inRow || root.full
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

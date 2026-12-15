import QtQuick
import qs.Common
import qs.Services
import qs.DCommon.Widgets
import "../common"

// Battery and power: the level, charging or not, the time left, and the power profile (power saver, balanced,
// performance). A computer with no battery says so and keeps the profiles. Live from DMS BatteryService and
// PowerProfileWatcher; the user always wins on the profile (Hold).
WidgetCard {
    id: root

    signal kept(string key, var value)

    readonly property var profiles: PowerProfileWatcher.availableProfiles ?? []

    icon: BatteryService.batteryAvailable ? "battery_full" : "power"
    title: BatteryService.batteryAvailable ? "Battery" : "Power"
    summary: BatteryService.batteryAvailable ? Math.round(BatteryService.batteryLevel) + "%" + (BatteryService.isCharging ? " · charging" : "") : "mains power"

    // the power profile: the card's line, one segment of at least 48 px each and room for the chosen one's label (the
    // others show their icon alone, their name in a tooltip: three labels never fit beside the title)
    lineMin: PowerProfileWatcher.available ? root.profiles.length * 48 + 96 : 0
    line: DButtonGroup {
        anchors.verticalCenter: parent?.verticalCenter
        width: parent?.width ?? 0
        visible: PowerProfileWatcher.available && root.profiles.length > 0
        fillWidth: true
        checkEnabled: false
        labelOnlySelected: true
        size: "small"
        model: root.profiles.map(p => ({
                    "text": Theme.getPowerProfileLabel(p),
                    "icon": ["eco", "speed", "bolt"][p]
                }))
        currentIndex: root.profiles.indexOf(PowerProfileWatcher.currentProfile)
        onSelectionChanged: (index, selected) => {
            if (selected)
                profileHold.set(PowerProfileWatcher.profileSlug(root.profiles[index]));
        }
    }

    Component.onCompleted: BatteryService.addRef()
    Component.onDestruction: BatteryService.removeRef()

    Hold {
        id: profileHold
        key: "profile"
        value: PowerProfileWatcher.profileSlug(PowerProfileWatcher.currentProfile)
        onApply: v => PowerProfileWatcher.applyProfile(PowerProfileWatcher.parseProfileSlug(v))
        onKept: (k, v) => root.kept(k, v)
    }

    // the level, big, and what it is doing
    Row {
        spacing: 12
        DIcon {
            anchors.verticalCenter: parent.verticalCenter
            name: BatteryService.getBatteryIcon()
            size: 32
            color: !BatteryService.batteryAvailable ? Theme.surfaceVariantText : BatteryService.isLowBattery && !BatteryService.isCharging ? Theme.error : Theme.primary
        }
        Column {
            anchors.verticalCenter: parent.verticalCenter
            M3Text {
                role: BatteryService.batteryAvailable ? M3E.type.titleLarge : M3E.type.titleMedium
                text: BatteryService.batteryAvailable ? Math.round(BatteryService.batteryLevel) + "%" : "No battery"
                color: Theme.surfaceText
            }
            M3Text {
                role: M3E.type.bodySmall
                text: {
                    if (!BatteryService.batteryAvailable)
                        return "This computer runs on mains power.";
                    const left = BatteryService.formatTimeRemaining();
                    const known = left !== "Unknown";
                    if (BatteryService.isCharging)
                        return "Charging" + (known ? " · " + left + " to full" : "");
                    if (BatteryService.isPluggedIn)
                        return "Plugged in";
                    return "On battery" + (known ? " · " + left + " left" : "");
                }
                color: Theme.surfaceVariantText
            }
        }
    }

    // the power profile
    DButtonGroup {
        width: parent.width
        visible: PowerProfileWatcher.available && root.profiles.length > 0
        fillWidth: true
        checkEnabled: false
        size: "small"
        model: root.profiles.map(p => ({
                    "text": Theme.getPowerProfileLabel(p),
                    "icon": ["eco", "speed", "bolt"][p]
                }))
        currentIndex: root.profiles.indexOf(PowerProfileWatcher.currentProfile)
        onSelectionChanged: (index, selected) => {
            if (selected)
                profileHold.set(PowerProfileWatcher.profileSlug(root.profiles[index]));
        }
    }
    M3Text {
        role: M3E.type.bodySmall
        visible: !PowerProfileWatcher.available
        text: "Power profiles are not available here (power-profiles-daemon)."
        color: Theme.surfaceVariantText
    }
}

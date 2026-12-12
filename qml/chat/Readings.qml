import QtQuick
import qs.Common
import qs.Services

// What the live cards show, in words, read from the DMS services: an exchange keeps the readings from before
// it, so it can tell later what changed during it (Volume 47% → 30%).
QtObject {
    function snapshot() {
        const sink = AudioService.sink;
        const on = b => b ? "on" : "off";
        const screen = {
            "Night mode": on(NightModeService.nightModeEnabled),
            "Night temperature": SessionData.nightModeTemperature + " K"
        };
        for (const d of BrightnessService.devices ?? [])
            if (d.class !== "leds")
                screen["Brightness " + BrightnessService.deviceTitle(d)] = Math.round(BrightnessService.getDeviceBrightness(d.name)) + "%";
        return {
            "network": {
                "Wi-Fi": on(NetworkService.wifiEnabled),
                "Network": NetworkService.currentWifiSSID || "none",
                "Bluetooth": on(BluetoothService.enabled),
                "Connected": (BluetoothService.pairedDevices ?? []).filter(d => d.connected).map(d => d.name).join(", ") || "none"
            },
            "screen": screen,
            "power": {
                "Power profile": Theme.getPowerProfileLabel(PowerProfileWatcher.currentProfile)
            },
            "audio": {
                "Volume": !sink?.audio ? "none" : sink.audio.muted ? "muted" : Math.round(sink.audio.volume * 100) + "%",
                "Output": sink ? AudioService.displayName(sink) : "none"
            }
        };
    }
}

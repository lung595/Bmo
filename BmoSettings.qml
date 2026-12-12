import QtQuick
import qs.Modules.Plugins

PluginSettings {
    pluginId: "bmo"

    SelectionSetting {
        settingKey: "motion"
        label: "Motion"
        description: "Smooth moves Bmo at the screen's rate. Spider-Verse holds each drawing for 1/12 s, like the film, while the camera stays smooth."
        options: [
            { "label": "Smooth (60 fps)", "value": "smooth" },
            { "label": "Spider-Verse (12 drawings/s)", "value": "spiderverse" }
        ]
        defaultValue: "smooth"
    }
}

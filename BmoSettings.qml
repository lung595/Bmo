import QtQuick
import qs.Modules.Plugins

PluginSettings {
    pluginId: "heybmo"

    SelectionSetting {
        settingKey: "motion"
        label: "Motion"
        description: "Smooth moves BMO at the screen's rate. Spider-Verse holds each drawing for 1/12 s, like the film, while the camera stays smooth."
        options: [
            { "label": "Smooth (60 fps)", "value": "smooth" },
            { "label": "Spider-Verse (12 drawings/s)", "value": "spiderverse" }
        ]
        defaultValue: "smooth"
    }

    SelectionSetting {
        settingKey: "shortcut"
        label: "Shortcut"
        description: "What the shortcut opens once BMO has his own window."
        options: [
            { "label": "Where I left him (the window while it is open)", "value": "last" },
            { "label": "Always the Island", "value": "island" }
        ]
        defaultValue: "last"
    }
}

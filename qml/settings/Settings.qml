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

    ToggleSetting {
        settingKey: "fartSound"
        label: "Fart sound"
        description: "A short made-up fart sound (pw-play) when BMO farts. Each one is new."
        defaultValue: false
    }

    SelectionSetting {
        settingKey: "voiceLang"
        label: "Dictation language"
        description: "The language whisper hears when you hold Space. Auto guesses it, but short words can come out in the wrong language. The FR/EN/AUTO button under the chat changes this too."
        options: [
            { "label": "Français", "value": "fr" },
            { "label": "English", "value": "en" },
            { "label": "Auto", "value": "auto" }
        ]
        defaultValue: "fr"
    }

    SelectionSetting {
        settingKey: "chatLang"
        label: "Reply language"
        description: "The language BMO answers in and reads unclear words in (\"pète\" is a fart, not a pet). If you clearly write in another language, he answers in it. Auto: always your language."
        options: [
            { "label": "Français", "value": "fr" },
            { "label": "English", "value": "en" },
            { "label": "Auto", "value": "auto" }
        ]
        defaultValue: "fr"
    }

    SelectionSetting {
        settingKey: "model"
        label: "Model"
        description: "The model BMO thinks with. Picking one in the chat's menu changes this too."
        options: [
            { "label": "Opus 5.5 (strongest)", "value": "claude-opus-5-5" },
            { "label": "Sonnet 5.5 (balanced)", "value": "claude-sonnet-5-5" },
            { "label": "Haiku 5.5 (fast, light)", "value": "claude-haiku-5-5" },
            { "label": "Fable 5.2", "value": "claude-fable-5-2" }
        ]
        defaultValue: "claude-opus-5-5"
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

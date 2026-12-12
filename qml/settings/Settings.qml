import QtQuick
import Quickshell.Io
import qs.Common
import qs.DCommon.Widgets
import qs.Modals.Common
import qs.Modules.Plugins
import qs.Services
import "defaults.mjs" as Defaults

// Settings › heyBMO, the page DMS shows for the plugin. Defaults live in defaults.mjs, shared with Store.qml.
// Clear history asks first, then tells the daemon (started if needed), which empties the file and every chat.
PluginSettings {
    id: page

    pluginId: Defaults.PLUGIN_ID

    SelectionSetting {
        settingKey: "motion"
        label: "Motion"
        description: "Smooth moves BMO at the screen's rate. Spider-Verse holds each drawing for 1/12 s, like the film, while the camera stays smooth."
        options: [
            {
                "label": "Smooth (60 fps)",
                "value": "smooth"
            },
            {
                "label": "Spider-Verse (12 drawings/s)",
                "value": "spiderverse"
            }
        ]
        defaultValue: Defaults.DEFAULTS.motion
    }

    ToggleSetting {
        settingKey: "fartSound"
        label: "Fart sound"
        description: "A short made-up fart sound (pw-play) when BMO farts. Each one is new."
        defaultValue: Defaults.DEFAULTS.fartSound
    }

    SelectionSetting {
        settingKey: "voice"
        label: "Voice"
        description: "BMO speaks with his own voice, in English, a short version of his reply (the screen keeps your reply language). Dictation: only when you dictated the message. His gags and falls speak unless Off. Typing, talking or sending a message silences him. Needs scripts/install-voice.sh. The speaker under the chat turns it off and back on."
        options: [
            {
                "label": "Off",
                "value": "off"
            },
            {
                "label": "Dictation",
                "value": "dictation"
            },
            {
                "label": "Always",
                "value": "always"
            }
        ]
        defaultValue: Defaults.DEFAULTS.voice
    }

    SelectionSetting {
        settingKey: "voiceLang"
        label: "Dictation language"
        description: "The language whisper hears when you hold Space. Auto guesses it, but short words can come out in the wrong language. The FR/EN/AUTO button under the chat changes this too."
        options: [
            {
                "label": "Français",
                "value": "fr"
            },
            {
                "label": "English",
                "value": "en"
            },
            {
                "label": "Auto",
                "value": "auto"
            }
        ]
        defaultValue: Defaults.DEFAULTS.voiceLang
    }

    SelectionSetting {
        settingKey: "chatLang"
        label: "Reply language"
        description: "The language BMO answers in and reads unclear words in (\"pète\" is a fart, not a pet). If you clearly write in another language, he answers in it. Auto: always your language."
        options: [
            {
                "label": "Français",
                "value": "fr"
            },
            {
                "label": "English",
                "value": "en"
            },
            {
                "label": "Auto",
                "value": "auto"
            }
        ]
        defaultValue: Defaults.DEFAULTS.chatLang
    }

    SelectionSetting {
        settingKey: "model"
        label: "Model"
        description: "The model BMO thinks with. Picking one in the chat's menu changes this too."
        options: [
            {
                "label": "Opus 5.5 (strongest)",
                "value": "claude-opus-5-5"
            },
            {
                "label": "Sonnet 5.5 (balanced)",
                "value": "claude-sonnet-5-5"
            },
            {
                "label": "Haiku 5.5 (fast, light)",
                "value": "claude-haiku-5-5"
            },
            {
                "label": "Fable 5.2",
                "value": "claude-fable-5-2"
            }
        ]
        defaultValue: Defaults.DEFAULTS.model
    }

    SelectionSetting {
        settingKey: "shortcut"
        label: "Shortcut"
        description: "What the shortcut opens once BMO has his own window."
        options: [
            {
                "label": "Where I left him (the window while it is open)",
                "value": "last"
            },
            {
                "label": "Always the Island",
                "value": "island"
            }
        ]
        defaultValue: Defaults.DEFAULTS.shortcut
    }

    Row {
        width: parent?.width ?? 0
        spacing: Theme.spacingM

        Column {
            width: parent.width - clearButton.width - Theme.spacingM
            spacing: Theme.spacingXS
            anchors.verticalCenter: parent.verticalCenter
            StyledText {
                text: "History"
                font.pixelSize: Theme.fontSizeLarge
                font.weight: Theme.fontWeightMedium
                color: Theme.surfaceText
                width: parent.width
            }
            StyledText {
                text: "BMO keeps your last 200 exchanges on this PC (~/.local/share/heybmo/history.json, readable only by you). A message after 10 minutes of quiet starts a new conversation; the old exchanges stay in the timeline. Right-click a step of the timeline to delete one exchange."
                font.pixelSize: Theme.fontSizeSmall
                color: Theme.surfaceVariantText
                width: parent.width
                wrapMode: Text.WordWrap
            }
        }
        DButton {
            id: clearButton
            anchors.verticalCenter: parent.verticalCenter
            text: "Clear history"
            iconName: "delete_sweep"
            danger: true
            busy: clearing.running
            onClicked: {
                confirmLoader.active = true;
                (confirmLoader.item as ConfirmModal)?.showWithOptions({
                    "title": "Clear history?",
                    "message": "Every exchange with BMO is erased from this PC, and his next message starts a new conversation. This cannot be undone.",
                    "confirmText": "Clear",
                    "danger": true,
                    "onConfirm": () => clearing.running = true
                });
            }
        }
    }

    Loader {
        id: confirmLoader
        active: false
        sourceComponent: ConfirmModal {}
    }
    // the daemon empties the file and the open chats; started if it does not run
    Process {
        id: clearing
        command: ["node", Qt.resolvedUrl("../../daemon/src/main.ts").toString().replace(/^file:\/\//, ""), "--clear"]
        onExited: code => code === 0 ? ToastService.showInfo("BMO's history is cleared") : ToastService.showError("BMO's history was not cleared")
    }
}

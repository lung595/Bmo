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
        settingKey: "danceMusic"
        label: "Dance to music"
        description: "While BMO shows, he dances to the song your player plays (the one DMS's media widget shows), on its beat, and shows its cover a moment when it changes. A video: he sits and watches it on his screen; click it to pause. To learn a new song's tempo he listens to it once, about 6 s, only on AC: the sound stays in memory, is never saved or sent, and only the tempo is kept (~/.local/share/heybmo/tempo.json). Nothing runs while he is hidden."
        defaultValue: Defaults.DEFAULTS.danceMusic
    }

    SelectionSetting {
        settingKey: "thinkDance"
        label: "Dance while thinking"
        description: "What BMO does while he works on a reply."
        options: [
            {
                "label": "Off",
                "value": "off"
            },
            {
                "label": "Current dance",
                "value": "busy"
            },
            {
                "label": "New dance",
                "value": "new"
            }
        ]
        defaultValue: Defaults.DEFAULTS.thinkDance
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
        settingKey: "voiceEngine"
        label: "Voice engine"
        description: "Light: Piper, quick everywhere. Expressive: a livelier voice that needs a CUDA GPU, AC power and the expressive files (~/.local/share/heybmo/expressive); it loads when BMO shows with his voice on, uses 2 to 4 GB of video memory, and lets it go after 10 minutes without a word. Auto: Expressive when the GPU has room, else Light. Without what it needs, he speaks with the light voice."
        options: [
            {
                "label": "Light",
                "value": "light"
            },
            {
                "label": "Expressive",
                "value": "expressive"
            },
            {
                "label": "Auto",
                "value": "auto"
            }
        ]
        defaultValue: Defaults.DEFAULTS.voiceEngine
    }

    SelectionSetting {
        settingKey: "expressiveVoice"
        label: "Expressive voice"
        description: "What the expressive engine speaks with. The two hybrids: M3 (Chatterbox v3, which follows the reply's mood) says the sentences, and the interjections (Ta-da!, Whoa!, Oops!…) are takes fish-speech 1.5 made once, checked and replayed at random; in bmo.onnx's timbre, or in the Fish Audio BMO voice's. M3: Chatterbox alone, the quickest. Fish: fish-speech alone, best at interjections, flatter in sentences. fish-speech's weights are CC-BY-NC-SA-4.0."
        options: [
            {
                "label": "Hybrid: bmo.onnx timbre",
                "value": "hybrid-bmo"
            },
            {
                "label": "Hybrid: Fish voice timbre",
                "value": "hybrid-fish"
            },
            {
                "label": "M3",
                "value": "m3"
            },
            {
                "label": "Fish",
                "value": "fish"
            }
        ]
        defaultValue: Defaults.DEFAULTS.expressiveVoice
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

    // Settings › Dictionary: the words whisper should know, its replacements, the learned ones (through the daemon)
    DictionarySettings {
        link: daemonLink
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

    // the page's line to the daemon: the brains and the approvals live there
    BrainLink {
        id: daemonLink
    }

    // Settings › Brain: provider, key, models, failover (through the daemon); the choice is saved as provider and model
    BrainSettings {
        daemon: daemonLink
        save: (key, value) => page.saveValue(key, value)
    }

    // Settings › Approvals: the trust level, system info, the always-allowed commands (through the daemon)
    ApprovalSettings {
        link: daemonLink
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
                    "message": "Every exchange with BMO is erased from this PC, with every copy of it (Claude's own transcripts of his conversations, the pictures you pasted), and his next message starts a new conversation. What he remembers of you stays. This cannot be undone.",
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

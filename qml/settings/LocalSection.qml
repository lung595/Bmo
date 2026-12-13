import QtQuick
import "../common"

// Settings › Local AI: llama.cpp run by BMO on this PC. For now its provider's setup and its models, as Brain shows
// them (ProviderPanel, ModelBrowser); the engine, its memory and the catalogue come with part 2.
Column {
    id: section

    required property Store store
    required property BrainLink link
    readonly property var info: link.providers.find(p => p.id === "llama") ?? null

    width: parent?.width ?? 0
    spacing: 24

    Group {
        title: "Local AI"
        text: "Free, private, and it works offline. Pick a model to think with; Brain shows the same."
        Rectangle {
            readonly property bool first: true
            width: parent.width
            height: local.height + 32
            radius: M3E.shape.large
            color: M3E.color.surfaceContainerHigh
            Column {
                id: local
                x: 16
                y: 16
                width: parent.width - 32
                spacing: 16
                ProviderPanel {
                    width: parent.width
                    link: section.link
                    info: section.info
                    visible: section.info !== null
                }
                ModelBrowser {
                    width: parent.width
                    link: section.link
                    pid: section.info ? "llama" : ""
                    visible: section.info !== null
                    onUsed: (provider, model) => {
                        section.store.setModel(provider, model);
                        section.link.select(provider, model);
                    }
                }
                M3Text {
                    visible: section.info === null
                    width: parent.width
                    text: section.link.connected ? "The daemon has no local AI." : "Waiting for BMO's daemon…"
                    role: M3E.type.bodyMedium
                    color: M3E.color.onSurfaceVariant
                }
            }
        }
    }
    Group {
        SettingRow {
            settingKey: "localEngine"
        }
        SettingRow {
            settingKey: "localMemory"
        }
        SettingRow {
            settingKey: "localCatalogue"
        }
    }
}

pragma ComponentBehavior: Bound

import QtQuick
import "../common"
import "../mini/mini.mjs" as Mini

// Settings › Bar & Island: BMO's face in a DankBar widget (added with DMS's Add widget) and, if wanted, in the closed
// Island; where he shows, his style, his standby and his sleep, what he reacts to. His faces are qml/mini's.
Column {
    id: section

    required property Store store
    // every section gets the store and the daemon's line (SettingsPage.load)
    required property BrainLink link

    width: parent?.width ?? 0
    spacing: 24

    Group {
        title: "Where he shows"
        SettingRow {
            settingKey: "miniWidget"
        }
        SettingRow {
            settingKey: "miniIsland"
            trailing: M3Switch {
                checked: section.store.miniIsland
                onToggled: on => section.store.save("miniIsland", on)
            }
        }
        SettingRow {
            settingKey: "miniSide"
            visible: section.store.miniIsland
            trailing: Choice {
                options: [
                    {
                        "value": "left",
                        "label": "Left of the clock"
                    },
                    {
                        "value": "right",
                        "label": "Right of the clock"
                    }
                ]
                value: section.store.miniSide
                onPicked: v => section.store.save("miniSide", v)
            }
        }
        SettingRow {
            settingKey: "miniScreens"
            trailing: Choice {
                options: [
                    {
                        "value": "all",
                        "label": "Every screen"
                    },
                    {
                        "value": "active",
                        "label": "Active screen"
                    }
                ]
                value: section.store.miniScreens
                onPicked: v => section.store.save("miniScreens", v)
            }
        }
    }
    Group {
        title: "Look"
        SettingRow {
            settingKey: "miniStyle"
            trailing: Choice {
                options: [
                    {
                        "value": "smooth",
                        "label": "Smooth"
                    },
                    {
                        "value": "pixel",
                        "label": "Pixel LCD"
                    }
                ]
                value: section.store.miniStyle
                onPicked: v => section.store.save("miniStyle", v)
            }
        }
    }
    Group {
        title: "Standby and sleep"
        SettingRow {
            settingKey: "miniStandby"
            trailing: Choice {
                options: [
                    {
                        "value": 5000,
                        "label": "5 s"
                    },
                    {
                        "value": 10000,
                        "label": "10 s"
                    },
                    {
                        "value": 30000,
                        "label": "30 s"
                    },
                    {
                        "value": 60000,
                        "label": "1 min"
                    }
                ]
                value: section.store.miniStandby
                onPicked: v => section.store.save("miniStandby", v)
            }
        }
        SettingRow {
            settingKey: "miniWakeDelay"
            below: Choice {
                options: [
                    {
                        "value": 300,
                        "label": "0.3 s"
                    },
                    {
                        "value": 600,
                        "label": "0.6 s"
                    },
                    {
                        "value": 1000,
                        "label": "1 s"
                    },
                    {
                        "value": 1500,
                        "label": "1.5 s"
                    },
                    {
                        "value": -1,
                        "label": "Click only"
                    }
                ]
                value: section.store.miniWakeDelay
                onPicked: v => section.store.save("miniWakeDelay", v)
            }
        }
        SettingRow {
            settingKey: "miniSleep"
            below: Choice {
                options: [
                    {
                        "value": "night",
                        "label": "Night light hours"
                    },
                    {
                        "value": "fixed",
                        "label": "22:00 – 7:00"
                    },
                    {
                        "value": "dnd",
                        "label": "Do not disturb"
                    }
                ]
                value: section.store.miniSleep
                onPicked: v => section.store.save("miniSleep", v)
            }
        }
    }
    Group {
        title: "Reactions"
        SettingRow {
            settingKey: "miniKinds"
            below: Flow {
                id: kinds
                readonly property var on: section.store.miniKinds ?? []
                width: parent?.width ?? 0
                spacing: 8
                Repeater {
                    model: Mini.KINDS
                    FilterChip {
                        id: chip
                        required property string modelData
                        label: Mini.KIND_NAMES[modelData]
                        checked: kinds.on.includes(modelData)
                        onToggled: {
                            const rest = kinds.on.filter(k => k !== chip.modelData);
                            section.store.save("miniKinds", chip.checked ? rest : rest.concat([chip.modelData]));
                        }
                    }
                }
            }
        }
        SettingRow {
            settingKey: "miniMusic"
            trailing: Choice {
                options: [
                    {
                        "value": "start",
                        "label": "First 5 s"
                    },
                    {
                        "value": "track",
                        "label": "Whole song"
                    },
                    {
                        "value": "never",
                        "label": "Never"
                    }
                ]
                value: section.store.miniMusic
                onPicked: v => section.store.save("miniMusic", v)
            }
        }
        SettingRow {
            settingKey: "miniReply"
            trailing: Choice {
                options: [
                    {
                        "value": "click",
                        "label": "Until clicked"
                    },
                    {
                        "value": "30s",
                        "label": "For 30 s"
                    }
                ]
                value: section.store.miniReply
                onPicked: v => section.store.save("miniReply", v)
            }
        }
    }
}

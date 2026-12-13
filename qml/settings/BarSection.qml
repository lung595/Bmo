pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Widgets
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
                    // a filter chip (m3.material.io/components/chips): checked, the secondary container and a check
                    Rectangle {
                        id: chip
                        required property string modelData
                        readonly property bool checked: kinds.on.includes(modelData)
                        function toggle() {
                            const rest = kinds.on.filter(k => k !== chip.modelData);
                            section.store.save("miniKinds", checked ? rest : rest.concat([chip.modelData]));
                        }
                        width: label.implicitWidth + (checked ? 8 + M3E.size.chipIcon + 8 + 16 : 32)
                        height: M3E.size.chip
                        radius: M3E.shape.small
                        color: checked ? M3E.color.secondaryContainer : "transparent"
                        border.width: checked ? 0 : 1
                        border.color: M3E.color.outlineVariant
                        activeFocusOnTab: true
                        Keys.onSpacePressed: toggle()
                        Accessible.role: Accessible.CheckBox
                        Accessible.name: Mini.KIND_NAMES[modelData]
                        Accessible.checked: checked
                        // the state layer
                        Rectangle {
                            anchors.fill: parent
                            radius: parent.radius
                            color: chip.checked ? M3E.color.onSecondaryContainer : M3E.color.onSurfaceVariant
                            opacity: area.pressed ? M3E.state.pressed : chip.activeFocus ? M3E.state.focus : area.containsMouse ? M3E.state.hover : 0
                        }
                        Row {
                            x: chip.checked ? 8 : 16
                            anchors.verticalCenter: parent.verticalCenter
                            spacing: 8
                            DIcon {
                                anchors.verticalCenter: parent.verticalCenter
                                visible: chip.checked
                                name: "check"
                                size: M3E.size.chipIcon
                                color: M3E.color.onSecondaryContainer
                            }
                            M3Text {
                                id: label
                                anchors.verticalCenter: parent.verticalCenter
                                text: Mini.KIND_NAMES[chip.modelData]
                                role: M3E.type.labelLarge
                                color: chip.checked ? M3E.color.onSecondaryContainer : M3E.color.onSurfaceVariant
                            }
                        }
                        Rectangle {
                            readonly property real out: M3E.state.focusRingOffset + M3E.state.focusRing
                            anchors.fill: parent
                            anchors.margins: -out
                            radius: chip.radius + out
                            color: "transparent"
                            border.width: M3E.state.focusRing
                            border.color: M3E.color.secondary
                            visible: chip.activeFocus
                        }
                        MouseArea {
                            id: area
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: chip.toggle()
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

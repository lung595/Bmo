pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Widgets
import "../common"
import "entries.mjs" as Entries

// The settings' navigation rail (m3.material.io/components/navigation-rail): expanded in the window (220 px, each
// section's name beside its icon in a 56 px pill), collapsed in the Island (96 px, the name under a 56 × 32 pill).
// While a search shows, each section counts its results in a badge, and a section with none dims.
Item {
    id: rail

    property bool compact: false
    // the section shown, "" while the search's results show
    property string current: ""
    property bool searching: false
    // the search's results by section
    property var counts: ({})
    signal picked(string id)

    width: compact ? 96 : 220

    M3Text {
        visible: !rail.compact
        x: 28
        y: 30
        text: "Settings"
        role: M3E.type.titleLarge
    }
    Column {
        id: items
        y: rail.compact ? 10 : 76
        width: parent.width
        Repeater {
            model: Entries.SECTIONS
            Item {
                id: item
                required property var modelData
                readonly property bool on: rail.current === modelData.id
                readonly property int count: rail.counts[modelData.id] ?? 0
                readonly property color content: on ? M3E.color.onSecondaryContainer : M3E.color.onSurfaceVariant

                width: rail.width
                height: rail.compact ? 68 : 56
                opacity: rail.searching && !count ? 0.38 : 1
                activeFocusOnTab: true
                Keys.onSpacePressed: rail.picked(modelData.id)
                Keys.onReturnPressed: rail.picked(modelData.id)
                Accessible.role: Accessible.PageTab
                Accessible.name: modelData.name + (count ? ", " + count + " results" : "")
                Accessible.checked: on
                Behavior on opacity {
                    NumberAnimation {
                        duration: M3E.motion.defaultEffects.duration
                    }
                }

                // the active indicator: a pill round the icon (and the name, expanded), the state layer on it
                Rectangle {
                    id: pill
                    x: rail.compact ? (parent.width - width) / 2 : 20
                    y: rail.compact ? 4 : 0
                    width: rail.compact ? 56 : label.x + label.implicitWidth + (badge.visible ? badge.width + 8 : 0) + 20
                    height: rail.compact ? 32 : 56
                    radius: height / 2
                    color: item.on ? M3E.color.secondaryContainer : "transparent"
                    Behavior on color {
                        ColorAnimation {
                            duration: M3E.motion.fastEffects.duration
                        }
                    }
                    Rectangle {
                        anchors.fill: parent
                        radius: parent.radius
                        color: item.content
                        opacity: area.pressed ? M3E.state.pressed : item.activeFocus ? M3E.state.focus : hover.hovered ? M3E.state.hover : 0
                    }
                    DIcon {
                        id: icon
                        x: rail.compact ? (parent.width - 24) / 2 : 16
                        anchors.verticalCenter: parent.verticalCenter
                        name: item.modelData.icon
                        size: 24
                        filled: item.on
                        color: item.content
                    }
                    M3Text {
                        id: label
                        visible: !rail.compact
                        x: 52
                        anchors.verticalCenter: parent.verticalCenter
                        text: item.modelData.name
                        role: M3E.type.labelLarge
                        emphasized: item.on
                        color: item.content
                    }
                    Rectangle {
                        id: badge
                        visible: item.count > 0
                        x: rail.compact ? parent.width - 14 : label.x + label.implicitWidth + 8
                        y: rail.compact ? -4 : (parent.height - height) / 2
                        width: Math.max(18, badgeText.implicitWidth + 10)
                        height: 18
                        radius: 9
                        color: M3E.color.tertiary
                        M3Text {
                            id: badgeText
                            anchors.centerIn: parent
                            text: item.count
                            role: M3E.type.labelSmall
                            emphasized: true
                            color: M3E.color.surface
                        }
                    }
                }
                M3Text {
                    visible: rail.compact
                    anchors.horizontalCenter: parent.horizontalCenter
                    y: 40
                    text: item.modelData.name
                    role: M3E.type.labelMedium
                    emphasized: item.on
                    color: item.on ? M3E.color.onSurface : M3E.color.onSurfaceVariant
                }
                Rectangle {
                    readonly property real out: M3E.state.focusRingOffset + M3E.state.focusRing
                    x: pill.x - out
                    y: pill.y - out
                    width: pill.width + 2 * out
                    height: pill.height + 2 * out
                    radius: height / 2
                    color: "transparent"
                    border.width: M3E.state.focusRing
                    border.color: M3E.color.secondary
                    visible: item.activeFocus
                }
                HoverHandler {
                    id: hover
                    cursorShape: Qt.PointingHandCursor
                }
                MouseArea {
                    id: area
                    anchors.fill: parent
                    onClicked: rail.picked(item.modelData.id)
                }
            }
        }
    }
}

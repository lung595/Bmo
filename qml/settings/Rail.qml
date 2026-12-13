pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Widgets
import "../common"
import "entries.mjs" as Entries

// The settings' navigation rail (m3.material.io/components/navigation-rail): expanded in the window (220 px, each
// section's name beside its icon in a 56 px pill), collapsed in the Island (96 px, the name under a 56 × 32 pill).
// DMS's page has it untitled (180 px expanded), and icons only when narrow (64 px, the name beside on hover or focus).
// While a search shows, each section counts its results in a badge, and a section with none dims. The keyboard: the
// rail is one Tab stop (the section shown, else the first); Up and Down move between sections (round), Home and End
// go to the ends, Enter or Space opens one.
Item {
    id: rail

    property bool compact: false
    // "Settings" above the sections (expanded); DMS's page has its own title
    property bool titled: true
    // collapsed: each name under its icon, else beside it on hover or focus only
    property bool labels: true
    // the section shown, "" while the search's results show
    property string current: ""
    property bool searching: false
    // the search's results by section
    property var counts: ({})
    // where the sections must end (BMO's page: above his seat), 0 for none: they tighten to fit above it
    property real sectionsEnd: 0
    readonly property real step: {
        const own = !compact ? 56 : labels ? 68 : 48;
        return sectionsEnd > 0 ? Math.min(own, Math.floor((sectionsEnd - items.y) / Entries.SECTIONS.length)) : own;
    }
    signal picked(string id)

    // the keyboard's way into the rail: the section shown, else the first
    readonly property string tabStop: current || Entries.SECTIONS[0].id
    // the keyboard moves to section i (round)
    function focusAt(i) {
        const n = Entries.SECTIONS.length;
        sections.itemAt(((i % n) + n) % n).forceActiveFocus(Qt.TabFocusReason);
    }

    width: compact ? (labels ? 96 : 64) : (titled ? 220 : 180)
    implicitHeight: items.y + items.height

    M3Text {
        visible: !rail.compact && rail.titled
        x: 28
        y: 30
        text: "Settings"
        role: M3E.type.titleLarge
    }
    Column {
        id: items
        y: !rail.titled ? 0 : rail.compact ? 10 : 76
        width: parent.width
        Repeater {
            id: sections
            model: Entries.SECTIONS
            Item {
                id: item
                required property var modelData
                required property int index
                readonly property bool on: rail.current === modelData.id
                readonly property int count: rail.counts[modelData.id] ?? 0
                readonly property color content: on ? M3E.color.onSecondaryContainer : M3E.color.onSurfaceVariant

                width: rail.width
                height: rail.step
                opacity: rail.searching && !count ? 0.38 : 1
                // from the keyboard the focus stays on the rail, so Down and Enter go on from here
                function pick() {
                    rail.picked(modelData.id);
                    forceActiveFocus(Qt.TabFocusReason);
                }

                // the item with the focus keeps its stop until the focus goes (Qt cannot take it away before)
                activeFocusOnTab: modelData.id === rail.tabStop || activeFocus
                Keys.onSpacePressed: pick()
                Keys.onReturnPressed: pick()
                Keys.onEnterPressed: pick()
                Keys.onUpPressed: rail.focusAt(index - 1)
                Keys.onDownPressed: rail.focusAt(index + 1)
                Keys.onPressed: event => {
                    if (event.key === Qt.Key_Home || event.key === Qt.Key_End) {
                        rail.focusAt(event.key === Qt.Key_Home ? 0 : Entries.SECTIONS.length - 1);
                        event.accepted = true;
                    }
                }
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
                    x: rail.compact ? (parent.width - width) / 2 : rail.titled ? 20 : 0
                    y: !rail.compact ? 0 : rail.labels ? 4 : 8
                    width: rail.compact ? 56 : label.x + label.implicitWidth + (badge.visible ? badge.width + 8 : 0) + 20
                    height: rail.compact ? 32 : Math.min(56, rail.step)
                    radius: height / 2
                    color: item.on ? M3E.color.secondaryContainer : "transparent"
                    Behavior on color {
                        ColorAnimation {
                            duration: M3E.motion.fastEffects.duration
                        }
                    }
                    Rectangle {
                        objectName: "stateLayer"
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
                    visible: rail.compact && rail.labels
                    anchors.horizontalCenter: parent.horizontalCenter
                    y: 40
                    text: item.modelData.name
                    role: M3E.type.labelMedium
                    emphasized: item.on
                    color: item.on ? M3E.color.onSurface : M3E.color.onSurfaceVariant
                }
                Rectangle {
                    objectName: "focusRing"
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
                // icons only: the name beside the pill on hover or focus, over the page
                Rectangle {
                    objectName: "tip"
                    visible: rail.compact && !rail.labels && (hover.hovered || item.activeFocus)
                    x: pill.x + pill.width + 8
                    anchors.verticalCenter: pill.verticalCenter
                    width: tipText.implicitWidth + 16
                    height: 28
                    radius: M3E.shape.extraSmall
                    color: M3E.color.inverseSurface
                    M3Text {
                        id: tipText
                        anchors.centerIn: parent
                        text: item.modelData.name
                        role: M3E.type.bodySmall
                        color: M3E.color.inverseOnSurface
                    }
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

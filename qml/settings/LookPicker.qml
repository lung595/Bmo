pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Widgets
import "../common"
import "../face"
import "entries.mjs" as Entries
import "../face/sweater.mjs" as Sweater

// Settings › Appearance › Look: Smooth or Spider-Verse, two cards each with BMO drawn that way (his real face, still)
// in a scene; the one in use in the secondary container with a check. It is the motion row of entries.mjs, so the
// search lights it.
Item {
    id: picker

    required property Store store
    readonly property string settingKey: "motion"
    readonly property var entry: Entries.BY_ID.motion

    function light() {
        flash.restart();
    }

    width: parent?.width ?? 0
    height: cards.height
    Accessible.role: Accessible.Grouping
    Accessible.name: entry.label

    Row {
        id: cards
        width: parent.width
        spacing: 8
        Repeater {
            model: [
                {
                    "value": "smooth",
                    "label": "Smooth",
                    "text": "60 fps. BMO moves at the screen's rate."
                },
                {
                    "value": "spiderverse",
                    "label": "Spider-Verse",
                    "text": "12 drawings a second, halftone and comic freeze frames. The camera stays smooth."
                }
            ]
            Rectangle {
                id: card
                required property var modelData
                readonly property bool on: picker.store.motion === modelData.value
                readonly property bool comic: modelData.value === "spiderverse"

                width: (cards.width - cards.spacing) / 2
                height: backdrop.height + texts.height + 30
                radius: M3E.shape.extraLarge
                color: on ? M3E.color.secondaryContainer : M3E.color.surfaceContainerHigh
                activeFocusOnTab: true
                Keys.onSpacePressed: picker.store.setMotion(modelData.value)
                Keys.onReturnPressed: picker.store.setMotion(modelData.value)
                Accessible.role: Accessible.RadioButton
                Accessible.name: modelData.label
                Accessible.checked: on
                Behavior on color {
                    ColorAnimation {
                        duration: M3E.motion.defaultEffects.duration
                    }
                }
                Rectangle {
                    anchors.fill: parent
                    radius: parent.radius
                    color: M3E.color.onSurface
                    opacity: area.pressed ? M3E.state.pressed : card.activeFocus ? M3E.state.focus : hover.hovered ? M3E.state.hover : 0
                }
                Rectangle {
                    id: backdrop
                    x: 12
                    y: 12
                    width: parent.width - 24
                    height: Math.round(width * 0.31)
                    radius: M3E.shape.large
                    clip: true
                    gradient: Gradient {
                        GradientStop {
                            position: 0
                            color: card.comic ? "#f2584f" : "#34463d"
                        }
                        GradientStop {
                            position: 1
                            color: card.comic ? "#ee4c6a" : "#22302a"
                        }
                    }
                    // the comic's halftone dots
                    Grid {
                        visible: card.comic
                        anchors.fill: parent
                        anchors.margins: 4
                        columns: Math.floor(width / 10)
                        spacing: 6
                        Repeater {
                            model: card.comic ? Math.floor(backdrop.width / 10) * Math.floor(backdrop.height / 10) : 0
                            Rectangle {
                                width: 4
                                height: 4
                                radius: 2
                                color: "#ffd84a"
                                opacity: 0.8
                            }
                        }
                    }
                    Face {
                        height: backdrop.height * 1.25
                        width: height * sheetWidth / sheetHeight
                        anchors.horizontalCenter: parent.horizontalCenter
                        y: -backdrop.height * 0.06
                        comic: card.comic
                        playing: false
                        sweater: picker.store.winterOutfit && Sweater.winterSeason(new Date())
                        rotation: card.comic ? -8 : 0
                    }
                    M3Text {
                        visible: card.comic
                        anchors.right: parent.right
                        anchors.rightMargin: 10
                        y: 4
                        text: "POW!"
                        role: M3E.type.titleLarge
                        emphasized: true
                        font.italic: true
                        color: "white"
                        style: Text.Outline
                        styleColor: "#1a1a1a"
                        rotation: 8
                    }
                }
                Column {
                    id: texts
                    x: 16
                    anchors.top: backdrop.bottom
                    anchors.topMargin: 12
                    width: parent.width - 32
                    spacing: 4
                    Row {
                        spacing: 6
                        M3Text {
                            text: card.modelData.label
                            role: M3E.type.titleMedium
                            color: card.on ? M3E.color.onSecondaryContainer : M3E.color.onSurface
                        }
                        Rectangle {
                            visible: card.on
                            anchors.verticalCenter: parent.verticalCenter
                            width: 18
                            height: 18
                            radius: 9
                            color: M3E.color.primary
                            DIcon {
                                anchors.centerIn: parent
                                name: "check"
                                size: 14
                                color: M3E.color.onPrimary
                            }
                        }
                    }
                    M3Text {
                        width: parent.width
                        text: card.modelData.text
                        role: M3E.type.bodySmall
                        wrapMode: Text.Wrap
                        color: card.on ? M3E.color.onSecondaryContainer : M3E.color.onSurfaceVariant
                    }
                }
                Rectangle {
                    readonly property real out: M3E.state.focusRingOffset + M3E.state.focusRing
                    anchors.fill: parent
                    anchors.margins: -out
                    radius: parent.radius + out
                    color: "transparent"
                    border.width: M3E.state.focusRing
                    border.color: M3E.color.secondary
                    visible: card.activeFocus
                }
                HoverHandler {
                    id: hover
                    cursorShape: Qt.PointingHandCursor
                }
                MouseArea {
                    id: area
                    anchors.fill: parent
                    cursorShape: Qt.PointingHandCursor
                    onClicked: picker.store.setMotion(card.modelData.value)
                }
            }
        }
    }
    // the search brought you here: both cards light, then fade
    Rectangle {
        id: lit
        anchors.fill: parent
        radius: M3E.shape.extraLarge
        color: M3E.color.tertiaryContainer
        opacity: 0
    }
    SequentialAnimation {
        id: flash
        NumberAnimation {
            target: lit
            property: "opacity"
            to: 0.55
            duration: M3E.motion.defaultEffects.duration
        }
        PauseAnimation {
            duration: 900
        }
        NumberAnimation {
            target: lit
            property: "opacity"
            to: 0
            duration: 1500
            easing.type: Easing.BezierSpline
            easing.bezierCurve: M3E.easing.standard
        }
    }
}

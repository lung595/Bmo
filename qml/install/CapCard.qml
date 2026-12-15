pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Widgets
import "../common"
import "install.mjs" as Install

// One capability's card (Voice, Dictation, PC tools, Local AI, Basics): its state in one sentence, what you get
// with it and without it, a button for the whole of it when it has several parts, and its rows. A card with
// nothing to do folds; a long list (PC tools, Basics) shows only the rows that ask for something.
Rectangle {
    id: card

    // one of Install.CAPS
    required property var cap
    property var rows: []
    property var env: ({})
    property string engine: "auto"
    required property InstallLink link
    property string dataDir: ""
    signal installAsked(var ids)

    readonly property var info: Install.capOf(rows, cap.id, engine)
    readonly property bool long: cap.id === "tools" || cap.id === "core"
    // folded when there is nothing to do, unless the user unfolded it (null: follow the state)
    property var choice: null
    readonly property bool open: choice ?? !info.ready
    property bool allShown: false
    readonly property var shownRows: long && !allShown ? info.rows.filter(r => r.status !== "ok") : info.rows
    readonly property int hidden: info.rows.length - shownRows.length
    // DMS's narrowest window: Install all goes under the title, with and without one above the other
    readonly property bool narrow: width < 400

    // the settings' search finds a card by its entry (depVoice… in qml/settings/entries.mjs) and lights it
    readonly property string settingKey: "dep" + cap.id.charAt(0).toUpperCase() + cap.id.slice(1)
    function light() {
        lit.light();
    }

    implicitHeight: col.implicitHeight + 32
    radius: M3E.shape.extraLarge
    color: M3E.color.surfaceContainerHigh

    Behavior on implicitHeight {
        NumberAnimation {
            duration: M3E.motion.defaultSpatial.duration
            easing.type: Easing.BezierSpline
            easing.bezierCurve: M3E.motion.defaultSpatial.curve
        }
    }

    Lit {
        id: lit
    }
    Column {
        id: col
        x: 16
        y: 16
        width: parent.width - 32
        spacing: 12

        Item {
            width: parent.width
            height: Math.max(48, head.implicitHeight)

            Rectangle {
                id: badgeShape
                width: 48
                height: 48
                radius: M3E.shape.large
                rotation: 45
                color: card.info.ready ? M3E.color.tertiaryContainer : M3E.color.primaryContainer
                DIcon {
                    anchors.centerIn: parent
                    rotation: -45
                    name: card.cap.icon
                    size: 24
                    color: card.info.ready ? M3E.color.onTertiaryContainer : M3E.color.onPrimaryContainer
                }
            }
            Column {
                id: head
                x: badgeShape.width + 16
                width: parent.width - x - tail.width - 8
                anchors.verticalCenter: parent.verticalCenter
                spacing: 2
                Row {
                    spacing: 10
                    M3Text {
                        id: title
                        text: card.cap.name
                        role: M3E.type.titleLarge
                    }
                    Rectangle {
                        anchors.verticalCenter: title.verticalCenter
                        width: badgeText.implicitWidth + 12
                        height: 22
                        radius: M3E.shape.extraSmall
                        color: card.info.ready ? M3E.color.tertiaryContainer : card.info.failed ? M3E.color.errorContainer : M3E.color.secondaryContainer
                        M3Text {
                            id: badgeText
                            anchors.centerIn: parent
                            text: card.info.badge
                            role: M3E.type.labelMedium
                            color: card.info.ready ? M3E.color.onTertiaryContainer : card.info.failed ? M3E.color.onErrorContainer : M3E.color.onSecondaryContainer
                        }
                    }
                }
                M3Text {
                    width: parent.width
                    text: card.info.sentence
                    color: M3E.color.onSurfaceVariant
                    wrapMode: Text.Wrap
                }
            }
            Row {
                id: tail
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                spacing: 4
                M3Button {
                    anchors.verticalCenter: parent.verticalCenter
                    visible: card.info.missing.length > 1 && !card.info.running && !card.narrow
                    variant: "tonal"
                    label: "Install all " + card.info.missing.length
                    enabled: card.env.online !== false
                    onClicked: card.installAsked(card.info.missing)
                }
                M3Button {
                    anchors.verticalCenter: parent.verticalCenter
                    variant: "standard"
                    icon: card.open ? "expand_less" : "expand_more"
                    Accessible.name: card.open ? "Fold" : "Unfold"
                    onClicked: card.choice = !card.open
                }
            }
        }

        M3Button {
            visible: card.info.missing.length > 1 && !card.info.running && card.narrow
            variant: "tonal"
            label: "Install all " + card.info.missing.length
            enabled: card.env.online !== false
            onClicked: card.installAsked(card.info.missing)
        }

        // with it, without it
        Grid {
            visible: card.open
            width: parent.width
            columns: card.narrow ? 1 : 2
            columnSpacing: 16
            rowSpacing: 6
            Repeater {
                model: [["add_circle", "With it", card.cap.with], ["do_not_disturb_on", "Without it", card.cap.without]]
                Row {
                    id: side
                    required property var modelData
                    width: card.narrow ? col.width : (col.width - 16) / 2
                    spacing: 6
                    DIcon {
                        id: sideIcon
                        name: side.modelData[0]
                        size: 18
                        color: M3E.color.onSurfaceVariant
                    }
                    M3Text {
                        width: side.width - sideIcon.width - 6
                        textFormat: Text.StyledText
                        text: "<b>" + side.modelData[1] + "</b> " + side.modelData[2]
                        role: M3E.type.bodySmall
                        color: M3E.color.onSurfaceVariant
                        wrapMode: Text.Wrap
                    }
                }
            }
        }

        Column {
            visible: card.open
            width: parent.width
            spacing: 2
            Repeater {
                model: card.shownRows
                ItemRow {
                    required property var modelData
                    width: col.width
                    row: modelData
                    rows: card.rows
                    env: card.env
                    link: card.link
                    dataDir: card.dataDir
                    onInstallAsked: ids => card.installAsked(ids)
                }
            }
        }
        M3Button {
            visible: card.open && card.long && (card.hidden > 0 || card.allShown)
            variant: "text"
            label: card.allShown ? "Hide the ready ones" : "Show the " + card.hidden + " ready"
            onClicked: card.allShown = !card.allShown
        }
    }
}

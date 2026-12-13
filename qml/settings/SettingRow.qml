pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Widgets
import "../common"
import "entries.mjs" as Entries

// One row of a group, a segmented list item as M3E draws them (m3.material.io/components/lists): its icon, label and
// help from entries.mjs by settingKey (what the search reads is what shows), its control on the right (trailing) or
// under the text (below); a control too wide for the row's right (DMS's page, narrow) goes under the text too. Corners: 16 px at the ends of its group, 4 px between rows (Group sets first and last).
// A setting not built yet is greyed with a Soon badge and its control disabled. light() flashes it when the search
// brings you to it.
Item {
    id: row

    required property string settingKey
    readonly property var entry: Entries.BY_ID[settingKey] ?? null
    // not built yet (a stand-in can say so too)
    property bool soon: entry?.soon ?? false
    property string help: entry?.help ?? ""
    // the control on the right, and what goes under the text
    property alias trailing: trailingBox.data
    property alias below: belowBox.data
    property bool first: true
    property bool last: true
    // too narrow to keep the text readable beside the control
    readonly property bool tight: trailingBox.width > 0 && width - 72 - trailingBox.width - 16 < 160

    function light() {
        flash.restart();
    }
    // the controls of a box that can wrap (Choice) get their room
    function fit(box, room) {
        for (const c of box.children)
            if (c.room !== undefined)
                c.room = Qt.binding(room);
    }

    width: parent?.width ?? 0
    implicitHeight: tight ? texts.height + trailingBox.height + 36 : Math.max(72, texts.height + 24, trailingBox.height + 24)
    Accessible.role: Accessible.ListItem
    Accessible.name: (entry?.label ?? "") + (soon ? ", soon" : "")
    Accessible.description: help

    Rectangle {
        id: shape
        anchors.fill: parent
        topLeftRadius: row.first ? M3E.shape.large : M3E.shape.extraSmall
        topRightRadius: row.first ? M3E.shape.large : M3E.shape.extraSmall
        bottomLeftRadius: row.last ? M3E.shape.large : M3E.shape.extraSmall
        bottomRightRadius: row.last ? M3E.shape.large : M3E.shape.extraSmall
        color: M3E.color.surfaceContainerHigh
        // the search brought you here: the row lights in the tertiary container, then fades
        Rectangle {
            id: lit
            anchors.fill: parent
            topLeftRadius: shape.topLeftRadius
            topRightRadius: shape.topRightRadius
            bottomLeftRadius: shape.bottomLeftRadius
            bottomRightRadius: shape.bottomRightRadius
            color: M3E.color.tertiaryContainer
            opacity: 0
        }
    }
    SequentialAnimation {
        id: flash
        NumberAnimation {
            target: lit
            property: "opacity"
            to: 1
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
    DIcon {
        x: 16
        y: texts.y + 12 - (24 - 20) / 2
        name: row.entry?.icon ?? ""
        size: 24
        color: M3E.color.onSurfaceVariant
        opacity: row.soon ? 0.45 : 1
    }
    Column {
        id: texts
        x: 56
        y: row.tight ? 12 : Math.max(12, (row.height - height) / 2)
        width: row.width - x - 16 - (trailingBox.width && !row.tight ? trailingBox.width + 16 : 0)
        spacing: 2
        Row {
            spacing: 8
            M3Text {
                text: row.entry?.label ?? row.settingKey
                role: M3E.type.titleMedium
                color: row.soon ? Qt.alpha(M3E.color.onSurface, 0.52) : M3E.color.onSurface
                width: Math.min(implicitWidth, texts.width - (badge.visible ? badge.width + 8 : 0))
                elide: Text.ElideRight
            }
            Rectangle {
                id: badge
                visible: row.soon
                anchors.verticalCenter: parent.verticalCenter
                width: soonText.implicitWidth + 14
                height: 18
                radius: 6
                color: M3E.color.tertiaryContainer
                M3Text {
                    id: soonText
                    anchors.centerIn: parent
                    text: "Soon"
                    role: M3E.type.labelSmall
                    emphasized: true
                    color: M3E.color.onTertiaryContainer
                }
            }
        }
        M3Text {
            width: parent.width
            visible: text !== ""
            text: row.help
            role: M3E.type.bodyMedium
            wrapMode: Text.Wrap
            color: Qt.alpha(M3E.color.onSurfaceVariant, row.soon ? 0.58 : 1)
        }
        Item {
            width: 1
            height: belowBox.height ? 8 : 0
        }
        Item {
            id: belowBox
            width: parent.width
            height: childrenRect.height
            enabled: !row.soon
            // a button group there keeps to the text's width
            Component.onCompleted: row.fit(this, () => belowBox.width)
        }
    }
    Item {
        id: trailingBox
        // under the text when tight: in line with it, or from the row's edge when it is wider still
        x: !row.tight ? row.width - width - 16 : row.width - width - 16 >= texts.x ? texts.x : 16
        // centred, or level with the title when something shows under the text (M3's three-line items)
        y: row.tight ? texts.y + texts.height + 12 : belowBox.height > 0 ? 12 : (row.height - height) / 2
        width: childrenRect.width
        height: childrenRect.height
        enabled: !row.soon
        // a button group there keeps to the row's width, under the text when tight
        Component.onCompleted: row.fit(this, () => row.width - 32)
    }
}

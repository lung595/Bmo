pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Widgets
import "../common"

// A message above the cards or in a row: a failure (the error container), or something BMO cannot do here (a
// bar on its left). Three things, as the design wants: what happened in plain words, what changed or not, the way
// out as buttons; the line as it came, in mono, for who wants to copy it.
Rectangle {
    id: notice

    property string icon: "error"
    property string title
    property string body
    property string raw
    // the buttons: [{id, label}], the first one filled
    property var actions: []
    property bool error: true
    signal acted(string id)

    readonly property color ink: error ? M3E.color.onErrorContainer : M3E.color.onSurface

    implicitHeight: col.implicitHeight + 32
    radius: M3E.shape.large
    color: error ? M3E.color.errorContainer : M3E.color.surfaceContainer

    Rectangle {
        visible: !notice.error
        x: 0
        width: 4
        height: parent.height
        radius: 2
        color: M3E.color.primary
    }
    Column {
        id: col
        x: 18
        y: 16
        width: parent.width - 36
        spacing: 10
        Row {
            width: parent.width
            spacing: 10
            DIcon {
                id: glyph
                name: notice.icon
                size: 24
                color: notice.error ? notice.ink : M3E.color.primary
            }
            M3Text {
                width: parent.width - glyph.width - 10
                anchors.verticalCenter: glyph.verticalCenter
                text: notice.title
                role: M3E.type.titleMedium
                color: notice.ink
                wrapMode: Text.Wrap
            }
        }
        M3Text {
            width: parent.width
            visible: text !== ""
            text: notice.body
            color: notice.ink
            wrapMode: Text.Wrap
        }
        Rectangle {
            visible: notice.raw !== ""
            width: Math.min(parent.width, rawText.implicitWidth + 12)
            height: rawText.implicitHeight + 6
            radius: M3E.shape.extraSmall
            color: Qt.alpha(M3E.color.surfaceContainerLowest, notice.error ? 0.55 : 1)
            Text {
                id: rawText
                x: 6
                y: 3
                width: col.width - 12
                text: notice.raw
                font.family: M3E.mono
                font.pixelSize: M3E.type.bodySmall.size
                color: notice.ink
                wrapMode: Text.WrapAnywhere
                maximumLineCount: 6
                elide: Text.ElideLeft
            }
        }
        Flow {
            visible: notice.actions.length > 0
            width: parent.width
            spacing: 8
            Repeater {
                model: notice.actions
                M3Button {
                    required property var modelData
                    required property int index
                    variant: index === 0 ? "filled" : "text"
                    label: modelData.label
                    roles: notice.error ? Object.assign({}, M3E.color, {
                        "primary": index === 0 ? M3E.color.primary : notice.ink
                    }) : M3E.color
                    onClicked: notice.acted(modelData.id)
                }
            }
        }
    }
}

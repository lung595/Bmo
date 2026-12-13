import QtQuick
import "../common"

// An outlined text field (m3.material.io/components/text-fields), 48 px high: its label sits in the field until it
// has text or the keyboard, then rides its border; the border thickens in the primary colour while you type.
FocusScope {
    id: field

    property alias text: input.text
    property string label
    property string placeholder
    property bool mono: false
    // the colour behind the field, which the raised label cuts its border with
    property color cut: M3E.color.surfaceContainerHigh
    signal accepted

    readonly property bool raised: input.activeFocus || input.text !== ""

    implicitWidth: 200
    implicitHeight: 48
    activeFocusOnTab: true

    Rectangle {
        anchors.fill: parent
        radius: M3E.shape.extraSmall
        color: "transparent"
        border.width: input.activeFocus ? 2 : 1
        border.color: input.activeFocus ? M3E.color.primary : M3E.color.outline
    }
    TextInput {
        id: input
        x: 16
        width: parent.width - 32
        anchors.verticalCenter: parent.verticalCenter
        focus: true
        clip: true
        selectByMouse: true
        color: M3E.color.onSurface
        selectionColor: M3E.color.primary
        selectedTextColor: M3E.color.onPrimary
        font.family: field.mono ? M3E.mono : M3E.font
        font.pixelSize: M3E.type.bodyLarge.size
        onAccepted: field.accepted()
        Accessible.role: Accessible.EditableText
        Accessible.name: field.label
    }
    M3Text {
        x: 16
        anchors.verticalCenter: parent.verticalCenter
        visible: input.activeFocus && input.text === ""
        text: field.placeholder
        role: M3E.type.bodyLarge
        color: Qt.alpha(M3E.color.onSurfaceVariant, 0.6)
    }
    Rectangle {
        x: field.raised ? 12 : 16
        y: field.raised ? -height / 2 : (field.height - height) / 2
        width: labelText.implicitWidth + (field.raised ? 8 : 0)
        height: labelText.implicitHeight
        color: field.raised ? field.cut : "transparent"
        M3Text {
            id: labelText
            anchors.centerIn: parent
            text: field.label
            role: field.raised ? M3E.type.bodySmall : M3E.type.bodyLarge
            color: input.activeFocus ? M3E.color.primary : M3E.color.onSurfaceVariant
        }
    }
    MouseArea {
        anchors.fill: parent
        cursorShape: Qt.IBeamCursor
        acceptedButtons: Qt.NoButton
    }
    TapHandler {
        onTapped: input.forceActiveFocus()
    }
}

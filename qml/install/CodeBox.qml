import QtQuick
import Quickshell
import "../common"

// A command as BMO will run it (or as you would type it), in the mono font on a dark field, with its copy button.
// The copy is the user's click only: nothing else here touches the clipboard.
Rectangle {
    id: box

    property string text
    property string prompt: ""
    signal copied

    implicitHeight: Math.max(48, line.implicitHeight + 24)
    radius: M3E.shape.medium
    color: M3E.color.surfaceContainerLowest

    Text {
        id: line
        x: 14
        width: parent.width - x - copy.width - 12
        anchors.verticalCenter: parent.verticalCenter
        textFormat: Text.StyledText
        text: (box.prompt ? "<font color='" + M3E.color.primary + "'>" + box.prompt + "</font> " : "") + box.text.replace(/&/g, "&amp;").replace(/</g, "&lt;")
        font.family: M3E.mono
        font.pixelSize: M3E.type.bodyMedium.size
        color: M3E.color.onSurface
        wrapMode: Text.WrapAnywhere
    }
    M3Button {
        id: copy
        anchors.right: parent.right
        anchors.rightMargin: 4
        anchors.verticalCenter: parent.verticalCenter
        variant: "standard"
        icon: "content_copy"
        Accessible.name: "Copy"
        onClicked: {
            Quickshell.clipboardText = (box.prompt ? box.prompt + " " : "") + box.text;
            box.copied();
        }
    }
}

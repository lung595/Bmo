import QtQuick
import "../common"

// What installs, under BMO in the chat: its name and place in the batch, how far, the wavy progress. The chat stays
// usable meanwhile.
Rectangle {
    id: mini

    required property InstallLink link
    readonly property var run: link.install?.run ?? null

    visible: !!run
    implicitHeight: col.implicitHeight + 20
    radius: M3E.shape.large
    color: M3E.color.surfaceContainerHigh

    Column {
        id: col
        x: 12
        y: 10
        width: parent.width - 24
        spacing: 4
        M3Text {
            width: parent.width
            text: mini.run ? mini.run.title + (mini.run.n > 1 ? " · " + mini.run.i + " of " + mini.run.n : "") : ""
            role: M3E.type.labelLarge
            elide: Text.ElideRight
        }
        M3Text {
            width: parent.width
            text: mini.run ? (mini.run.pct >= 0 ? mini.run.pct + " % · " : "") + mini.run.phase : ""
            role: M3E.type.bodySmall
            color: M3E.color.onSurfaceVariant
            elide: Text.ElideRight
        }
        Wavy {
            width: parent.width
            pct: mini.run?.pct ?? -1
        }
    }
}

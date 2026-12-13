import QtQuick
import qs.DCommon.Widgets
import "../common"

// What installs now, kept on top of the page: its name and place in the batch, its phase, the wavy progress, its
// lines on demand, Stop and Stop all. The package manager's step cannot be stopped (it could break the system):
// it says so instead.
Rectangle {
    id: banner

    required property InstallLink link
    readonly property var run: link.install?.run ?? null
    property bool details: false

    implicitHeight: col.implicitHeight + 32
    radius: M3E.shape.extraLarge
    color: M3E.color.primaryContainer

    Column {
        id: col
        x: 16
        y: 16
        width: parent.width - 32
        spacing: 10

        Item {
            width: parent.width
            height: Math.max(head.implicitHeight, buttons.implicitHeight)
            DIcon {
                id: spinner
                anchors.verticalCenter: parent.verticalCenter
                name: "progress_activity"
                size: 28
                color: M3E.color.onPrimaryContainer
                RotationAnimation on rotation {
                    from: 0
                    to: 360
                    duration: 1200
                    loops: Animation.Infinite
                    running: banner.visible
                }
            }
            Column {
                id: head
                x: spinner.width + 12
                width: parent.width - x - buttons.width - 8
                anchors.verticalCenter: parent.verticalCenter
                M3Text {
                    width: parent.width
                    text: banner.run ? banner.run.title + (banner.run.n > 1 ? " · " + banner.run.i + " of " + banner.run.n : "") : ""
                    role: M3E.type.titleMedium
                    color: M3E.color.onPrimaryContainer
                    elide: Text.ElideRight
                }
                M3Text {
                    width: parent.width
                    text: banner.run ? banner.run.phase + (banner.run.pct >= 0 ? " · " + banner.run.pct + " %" : "") : ""
                    role: M3E.type.bodySmall
                    color: M3E.color.onPrimaryContainer
                    elide: Text.ElideRight
                }
            }
            Row {
                id: buttons
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                spacing: 4
                M3Button {
                    variant: "text"
                    label: banner.details ? "Hide details" : "Details"
                    roles: Object.assign({}, M3E.color, {
                        "primary": M3E.color.onPrimaryContainer
                    })
                    onClicked: banner.details = !banner.details
                }
                M3Button {
                    visible: !banner.run?.sys
                    variant: "text"
                    label: "Stop"
                    roles: Object.assign({}, M3E.color, {
                        "primary": M3E.color.onPrimaryContainer
                    })
                    onClicked: banner.link.cancel(false)
                }
                M3Button {
                    visible: (banner.run?.n ?? 0) > 1
                    variant: "outlined"
                    label: "Stop all"
                    onClicked: banner.link.cancel(true)
                }
            }
        }
        Wavy {
            width: parent.width
            pct: banner.run?.pct ?? -1
            color: M3E.color.onPrimaryContainer
            track: Qt.alpha(M3E.color.onPrimaryContainer, 0.25)
        }
        M3Text {
            visible: !!banner.run?.sys
            width: parent.width
            text: "The package manager cannot be stopped midway: that could break the system. Stop all drops what waits after it."
            role: M3E.type.bodySmall
            color: M3E.color.onPrimaryContainer
            wrapMode: Text.Wrap
        }
        Rectangle {
            visible: banner.details
            width: parent.width
            height: logText.implicitHeight + 20
            radius: M3E.shape.medium
            color: M3E.color.surfaceContainerLowest
            Text {
                id: logText
                x: 12
                y: 10
                width: parent.width - 24
                text: (banner.link.install?.log ?? []).slice(-12).join("\n")
                font.family: M3E.mono
                font.pixelSize: M3E.type.bodySmall.size
                color: M3E.color.onSurface
                wrapMode: Text.WrapAnywhere
            }
        }
    }
}

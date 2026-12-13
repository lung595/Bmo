pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Widgets
import "../common"
import "install.mjs" as Install

// The plan, said before anything runs: the things with a box each (the expressive voice listed, unchecked unless
// asked for), the totals, the battery or the room when they get in the way, and the exact command BMO will run as
// root (the system asks for the password, BMO never sees it), or the line to copy where he runs nothing as root.
Rectangle {
    id: card

    required property InstallLink link
    property var plan: null
    property var rows: []
    // the ids asked for (a box unticked or ticked asks the daemon for the plan again)
    property var asked: []
    signal closed
    signal reasked(var ids)

    readonly property var lines: Install.planLines(plan, rows, asked)
    readonly property int count: lines.filter(l => l.on).length
    readonly property bool blocked: !plan || !plan.ids.length || plan.offline || plan.battery === "low" || plan.tight

    function toggle(line) {
        const ids = line.on ? asked.filter(id => !line.ids.includes(id)) : asked.concat(line.ids);
        reasked(ids);
    }
    function go() {
        link.start(plan.ids);
        closed();
    }

    implicitHeight: col.implicitHeight + 48
    radius: M3E.shape.extraLarge
    color: M3E.color.surfaceContainerHigh

    Column {
        id: col
        x: 24
        y: 24
        width: parent.width - 48
        spacing: 14

        Item {
            width: parent.width
            height: heading.implicitHeight
            M3Text {
                id: heading
                width: parent.width - 48
                text: card.count === 1 ? "Install " + (card.lines.find(l => l.on)?.name ?? "") + "?" : "Install " + card.count + " things?"
                role: M3E.type.headlineSmall
                wrapMode: Text.Wrap
            }
            M3Button {
                anchors.right: parent.right
                anchors.verticalCenter: heading.verticalCenter
                variant: "standard"
                icon: "close"
                Accessible.name: "Close"
                onClicked: card.closed()
            }
        }

        Column {
            width: parent.width
            spacing: 2
            Repeater {
                model: card.lines
                Rectangle {
                    id: line
                    required property var modelData
                    required property int index
                    width: col.width
                    height: Math.max(64, lineText.implicitHeight + 24)
                    radius: M3E.shape.medium
                    color: M3E.color.surfaceContainerHighest
                    opacity: line.modelData.tight ? 0.6 : 1
                    Rectangle {
                        id: box
                        x: 16
                        anchors.verticalCenter: parent.verticalCenter
                        width: 18
                        height: 18
                        radius: 2
                        color: line.modelData.on ? M3E.color.primary : "transparent"
                        border.width: line.modelData.on ? 0 : 2
                        border.color: M3E.color.onSurfaceVariant
                        DIcon {
                            anchors.centerIn: parent
                            visible: line.modelData.on
                            name: "check"
                            size: 16
                            color: M3E.color.onPrimary
                        }
                    }
                    Column {
                        id: lineText
                        x: 50
                        width: parent.width - x - lineSize.width - 24
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 2
                        Row {
                            spacing: 8
                            M3Text {
                                text: line.modelData.name
                                role: M3E.type.titleMedium
                            }
                            M3Text {
                                visible: line.modelData.optional
                                anchors.bottom: parent.bottom
                                text: "Optional"
                                role: M3E.type.labelSmall
                                color: M3E.color.onSurfaceVariant
                            }
                        }
                        M3Text {
                            width: parent.width
                            text: line.modelData.tight ? "Not enough room for it" : line.modelData.parts
                            color: M3E.color.onSurfaceVariant
                            wrapMode: Text.Wrap
                        }
                    }
                    M3Text {
                        id: lineSize
                        anchors.right: parent.right
                        anchors.rightMargin: 16
                        anchors.verticalCenter: parent.verticalCenter
                        text: Install.size(line.modelData.dl) + " · " + Install.about(line.modelData.secs)
                        role: M3E.type.labelMedium
                        color: M3E.color.onSurfaceVariant
                    }
                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: card.toggle(line.modelData)
                    }
                }
            }
        }

        M3Text {
            width: parent.width
            text: card.plan ? Install.planTotals(card.plan) : ""
            role: M3E.type.labelLarge
            wrapMode: Text.Wrap
        }

        // what gets in the way
        Notice {
            width: parent.width
            visible: !!card.plan && (card.plan.offline || card.plan.battery !== "ok" || card.plan.tight)
            error: false
            icon: card.plan?.offline ? "wifi_off" : card.plan?.tight ? "hard_drive" : "battery_alert"
            title: card.plan?.offline ? "You are offline" : card.plan?.tight ? "Not enough room" : card.plan?.battery === "low" ? "The battery is under 20 %" : "You are on battery, or on a metered connection"
            body: card.plan?.offline ? "Nothing can download now. What is installed keeps working." : card.plan?.tight ? "It needs " + Install.size(card.plan.disk) + ", and " + Install.size(card.plan.freeMB ?? 0) + " is free. Make room, then try again." : card.plan?.battery === "low" ? "Nothing starts until you plug in. BMO can start by himself then." : "This is a big download or a build: BMO can wait for the charger, or start now."
        }

        // root: the exact command, once
        Column {
            visible: !!card.plan?.cmd
            width: parent.width
            spacing: 6
            Row {
                spacing: 6
                DIcon {
                    name: "key"
                    size: 18
                    color: M3E.color.onSurfaceVariant
                }
                M3Text {
                    text: "YOUR PASSWORD, ONCE"
                    role: M3E.type.labelMedium
                    color: M3E.color.onSurfaceVariant
                }
            }
            M3Text {
                width: parent.width
                text: "The system asks for it, not BMO: he never sees it. He will run exactly this, and nothing else:"
                role: M3E.type.bodySmall
                color: M3E.color.onSurfaceVariant
                wrapMode: Text.Wrap
            }
            CodeBox {
                width: parent.width
                prompt: card.plan?.argv?.[0] ?? ""
                text: (card.plan?.argv ?? []).slice(1).join(" ")
            }
        }
        // an atomic system, or a package manager BMO does not know: the line to copy
        Column {
            visible: !!card.plan?.copy
            width: parent.width
            spacing: 6
            M3Text {
                width: parent.width
                text: "BMO runs nothing as root on this system. Install these your way, then press Check again:"
                role: M3E.type.bodySmall
                color: M3E.color.onSurfaceVariant
                wrapMode: Text.Wrap
            }
            CodeBox {
                width: parent.width
                text: card.plan?.copy ?? ""
            }
        }

        Row {
            anchors.right: parent.right
            spacing: 8
            M3Button {
                variant: "text"
                label: "Cancel"
                onClicked: card.closed()
            }
            M3Button {
                visible: !!card.plan && card.plan.battery !== "ok" && !card.plan.offline
                variant: "tonal"
                label: "When I plug in"
                onClicked: {
                    card.link.schedule(card.plan.ids);
                    card.closed();
                }
            }
            M3Button {
                variant: "filled"
                label: card.plan?.cmd ? "Install · asks your password" : card.plan?.battery === "warn" ? "Start now" : "Install"
                enabled: !card.blocked
                onClicked: card.go()
            }
        }
    }
}

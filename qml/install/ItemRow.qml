pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Widgets
import "../common"
import "install.mjs" as Install

// One thing BMO installs, in its card: whether it is there, its name and programs, what it is for, its size, and
// the button that fits (Install, Resume, Try again…). Its progress while it runs, its failure in plain words, and
// once there its menu (Check again, Open its folder, Remove, with what removing does said first).
Rectangle {
    id: item

    required property var row
    property var rows: []
    property var env: ({})
    required property InstallLink link
    // BMO's folder (~/.local/share/heybmo), for Open its folder
    property string dataDir: ""
    // Install asks the page, which shows the plan first when it should
    signal installAsked(var ids)

    readonly property var view: Install.rowView(row, rows)
    readonly property var fail: row.status === "failed" || row.status === "paused" ? Install.rowError(row, env, rows) : null
    property bool menu: false
    property bool confirming: false
    // the size and the button go under the text when the text would have less than 160 px (as the settings' rows do)
    readonly property bool below: width - 28 - 38 - side.implicitWidth - 12 < 160

    function act(a) {
        if (a === "install")
            installAsked([row.id]);
        else if (a === "resume" || a === "retry" || a === "again")
            link.start([row.id]);
        else if (a === "cpu")
            link.retry({
                "cpu": true
            });
        else if (a === "unschedule")
            link.unschedule();
        else if (a === "schedule")
            link.schedule([row.id]);
        else if (a === "cancel")
            link.cancel(false);
        else if (a === "claude")
            Qt.openUrlExternally(link.install?.claudeUrl ?? "https://code.claude.com/docs/en/setup");
    }
    // what removing it does, said before
    function consequence() {
        return {
            "piper": "BMO goes quiet: he answers on his screen only. The expressive voice goes with it.",
            "expressive": "BMO goes back to his light voice.",
            "whisper": "Dictation stops until you install it again.",
            "wmodel": "Dictation stops until you install it again.",
            "engine": "Local AI cannot run its models until you install it again.",
            "uv": "The voices keep working. BMO fetches it again when he needs it."
        }[row.id] ?? "";
    }

    implicitHeight: col.implicitHeight + 24
    radius: M3E.shape.medium
    color: M3E.color.surfaceContainerHighest

    Column {
        id: col
        x: 14
        y: 12
        width: parent.width - 28
        spacing: 8

        Item {
            width: parent.width
            height: item.below ? text.implicitHeight + 8 + side.implicitHeight : Math.max(text.implicitHeight, side.implicitHeight)

            DIcon {
                id: glyph
                y: 2
                name: item.view.icon
                size: 24
                filled: item.view.tone === "ok"
                color: item.view.tone === "ok" ? M3E.color.tertiary : item.view.tone === "err" ? M3E.color.error : item.view.tone === "na" ? M3E.color.outline : M3E.color.primary
            }
            Column {
                id: text
                x: glyph.width + 14
                width: parent.width - x - (item.below ? 0 : side.width + 12)
                spacing: 2
                Row {
                    width: parent.width
                    spacing: 8
                    M3Text {
                        id: name
                        text: item.row.name
                        role: M3E.type.titleMedium
                        color: item.view.tone === "na" ? M3E.color.onSurfaceVariant : M3E.color.onSurface
                    }
                    Text {
                        anchors.baseline: name.baseline
                        width: Math.max(0, parent.width - name.width - 8)
                        text: item.row.kind === "sys" && item.row.pkgs.length && item.row.cap !== "tools" && item.row.cap !== "core" ? item.row.pkgs.join(" ") : item.row.mono
                        font.family: M3E.mono
                        font.pixelSize: M3E.type.bodySmall.size
                        color: M3E.color.onSurfaceVariant
                        elide: Text.ElideRight
                    }
                }
                M3Text {
                    width: parent.width
                    text: item.row.status === "na" ? item.row.na : item.row.status !== "ok" && item.row.lost ? item.row.use.replace(/([^.!?…])$/, "$1.") + " Without it, BMO cannot " + item.row.lost + "." : item.row.use
                    color: M3E.color.onSurfaceVariant
                    wrapMode: Text.Wrap
                }
            }
            Row {
                id: side
                x: item.below ? Math.max(0, Math.min(text.x, parent.width - width)) : parent.width - width
                y: item.below ? text.implicitHeight + 8 : (parent.height - height) / 2
                spacing: 8
                M3Text {
                    anchors.verticalCenter: parent.verticalCenter
                    visible: item.view.action !== "install" && item.view.note !== ""
                    text: item.row.status === "ok" && item.row.disk > 0 && item.row.kind === "user" ? Install.size(item.row.disk) + "   " + item.view.note : item.view.note
                    role: M3E.type.labelLarge
                    color: item.view.tone === "ok" ? M3E.color.tertiary : item.view.tone === "err" ? M3E.color.error : M3E.color.onSurfaceVariant
                }
                M3Text {
                    anchors.verticalCenter: parent.verticalCenter
                    visible: item.view.action === "install"
                    text: item.view.note
                    role: M3E.type.labelMedium
                    color: M3E.color.onSurfaceVariant
                }
                M3Button {
                    anchors.verticalCenter: parent.verticalCenter
                    visible: item.view.action !== "" && item.view.action !== "cancel"
                    variant: item.view.action === "install" || item.view.action === "claude" ? "tonal" : "text"
                    label: Install.ACTIONS[item.view.action] ?? ""
                    enabled: item.view.action !== "install" || !(item.link.install?.env && !item.link.install.env.online)
                    onClicked: item.act(item.view.action)
                }
                M3Button {
                    anchors.verticalCenter: parent.verticalCenter
                    visible: item.row.kind === "ext" && item.row.status !== "ok"
                    variant: "text"
                    label: "Check again"
                    onClicked: item.link.check()
                }
                M3Button {
                    anchors.verticalCenter: parent.verticalCenter
                    visible: item.row.status === "ok" || item.view.action === "cancel"
                    variant: "standard"
                    icon: item.view.action === "cancel" ? "close" : "more_vert"
                    Accessible.name: item.view.action === "cancel" ? "Stop" : "More"
                    onClicked: {
                        if (item.view.action === "cancel")
                            item.act("cancel");
                        else
                            item.menu = !item.menu;
                    }
                }
            }
        }

        Wavy {
            visible: item.row.status === "running"
            width: parent.width
            pct: item.row.pct
        }

        // a failure: what happened, what it did not change, the line as it came
        Column {
            visible: !!item.fail
            x: glyph.width + 14
            width: parent.width - x
            spacing: 4
            M3Text {
                width: parent.width
                text: item.fail ? item.fail.title + ". " + item.fail.body : ""
                color: item.row.status === "failed" ? M3E.color.error : M3E.color.onSurfaceVariant
                wrapMode: Text.Wrap
            }
            Text {
                visible: !!item.fail?.raw && item.row.status === "failed"
                width: parent.width
                text: item.fail?.raw ?? ""
                font.family: M3E.mono
                font.pixelSize: M3E.type.bodySmall.size
                color: M3E.color.onSurfaceVariant
                wrapMode: Text.WrapAnywhere
                maximumLineCount: 4
                elide: Text.ElideLeft
            }
        }

        // the menu of a row that is there
        Flow {
            visible: item.menu && !item.confirming
            x: glyph.width + 14
            width: parent.width - x
            spacing: 4
            M3Button {
                variant: "text"
                icon: "refresh"
                label: "Check again"
                onClicked: {
                    item.menu = false;
                    item.link.check();
                }
            }
            M3Button {
                visible: item.row.kind === "user" && !!Install.FOLDERS[item.row.id] && item.dataDir !== ""
                variant: "text"
                icon: "folder_open"
                label: "Open its folder"
                onClicked: {
                    item.menu = false;
                    Qt.openUrlExternally("file://" + item.dataDir + "/" + Install.FOLDERS[item.row.id]);
                }
            }
            M3Button {
                visible: item.row.remove !== "no"
                variant: "text"
                icon: "delete"
                label: item.row.disk > 0 && item.row.remove === "user" ? "Remove · frees " + Install.size(item.row.disk) : "Remove"
                onClicked: item.confirming = true
            }
            M3Text {
                visible: item.row.remove === "no" && item.row.kind === "sys"
                width: parent.width
                text: "BMO did not install it, so he leaves it: your package manager removes it."
                role: M3E.type.bodySmall
                color: M3E.color.onSurfaceVariant
                wrapMode: Text.Wrap
            }
        }

        // removing, said before it is done
        Column {
            visible: item.confirming
            x: glyph.width + 14
            width: parent.width - x
            spacing: 8
            M3Text {
                width: parent.width
                text: "Remove " + item.row.name.toLowerCase() + "?"
                role: M3E.type.titleSmall
                wrapMode: Text.Wrap
            }
            M3Text {
                width: parent.width
                text: item.row.remove === "sys" ? "BMO installed it, so he can remove it. He runs exactly this, after your password:" : (item.row.disk > 0 ? "Frees " + Install.size(item.row.disk) + ". " : "") + item.consequence() + " You can install it again at any time; the download starts over."
                color: M3E.color.onSurfaceVariant
                wrapMode: Text.Wrap
            }
            CodeBox {
                visible: item.row.remove === "sys"
                width: parent.width
                text: item.row.removeCmd
            }
            Row {
                spacing: 8
                M3Button {
                    variant: "text"
                    label: "Cancel"
                    onClicked: item.confirming = item.menu = false
                }
                M3Button {
                    variant: "filled"
                    label: item.row.remove === "sys" ? "Remove · asks your password" : "Remove"
                    roles: Object.assign({}, M3E.color, {
                        "primary": M3E.color.error,
                        "onPrimary": M3E.color.onError
                    })
                    onClicked: {
                        item.confirming = item.menu = false;
                        item.link.remove([item.row.id]);
                    }
                }
            }
        }
    }
}

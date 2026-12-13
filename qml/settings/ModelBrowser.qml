pragma ComponentBehavior: Bound

import QtQuick
import qs.Common
import qs.DCommon.Widgets
import qs.Widgets
import "../common/models.mjs" as Models
import "../common"

// Every model of one provider, as the provider lists it (kept a day by the daemon): search it, pin a model to the
// chat's menu, use one, and force its PC tools on or off when the guess is wrong. Long lists (OpenRouter has
// hundreds) scroll in a fixed height and only draw what shows.
Column {
    id: browser

    required property BrainLink link
    required property string pid
    // a model picked to think with: the page saves it as Settings › Model
    signal used(string provider, string model)

    readonly property var list: link.lists[pid] ?? null
    readonly property bool loading: !!link.waiting["models:" + pid]
    readonly property var found: Models.search(list?.models ?? [], search.text, link.pins, 0)
    // the row opened to show its tools choice
    property string open: ""

    onPidChanged: {
        open = "";
        search.text = "";
        if (pid)
            link.fetch(pid, false);
    }
    Component.onCompleted: if (pid)
        link.fetch(pid, false)

    spacing: Theme.spacingS

    Row {
        width: parent.width
        spacing: Theme.spacingS
        DSearchField {
            id: search
            width: parent.width - refresh.width - parent.spacing
            placeholderText: browser.list ? "Search " + (browser.list.models.length) + " models" : "Search models"
        }
        DIconButton {
            id: refresh
            anchors.verticalCenter: search.verticalCenter
            iconName: "refresh"
            tooltipText: "Ask the provider again"
            enabled: !browser.loading
            onClicked: browser.link.fetch(browser.pid, true)
        }
    }
    StyledText {
        width: parent.width
        visible: !!browser.list?.error || browser.loading
        text: browser.loading ? "Fetching the models…" : browser.list?.error ?? ""
        wrapMode: Text.WordWrap
        color: browser.loading ? Theme.surfaceVariantText : Theme.error
        font.pixelSize: Theme.fontSizeSmall
    }
    ListView {
        id: rows
        width: parent.width
        height: Math.min(contentHeight, 380)
        clip: true
        spacing: 2
        boundsBehavior: Flickable.StopAtBounds
        model: browser.found
        reuseItems: true
        delegate: Rectangle {
            id: row
            required property var modelData
            readonly property bool here: modelData.provider === browser.link.provider && modelData.id === browser.link.model
            readonly property bool pinned: Models.isPinned(browser.link.pins, modelData.provider, modelData.id)
            readonly property bool opened: browser.open === modelData.id
            readonly property string tools: browser.link.toolsOf(modelData.provider, modelData.id)
            width: rows.width
            height: opened ? 108 : 56
            radius: M3E.shape.large
            color: here ? Theme.primaryContainer : rowMouse.containsMouse ? Theme.surfaceContainerHighest : Theme.surfaceContainerHigh
            Behavior on height {
                NumberAnimation {
                    duration: M3E.motion.defaultSpatial.duration
                    easing.type: Easing.BezierSpline
                    easing.bezierCurve: M3E.motion.defaultSpatial.curve
                }
            }
            MouseArea {
                id: rowMouse
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: browser.open = row.opened ? "" : row.modelData.id
            }
            Column {
                x: Theme.spacingL
                y: 9
                width: parent.width - x - actions.width - Theme.spacingS * 2
                spacing: 2
                Row {
                    width: parent.width
                    spacing: Theme.spacingS
                    StyledText {
                        id: name
                        width: Math.min(implicitWidth, parent.width - (badges.width + parent.spacing))
                        text: row.modelData.name
                        elide: Text.ElideRight
                        color: Theme.surfaceText
                        font.pixelSize: Theme.fontSizeMedium
                        font.weight: row.here ? Font.DemiBold : Font.Medium
                    }
                    Row {
                        id: badges
                        anchors.verticalCenter: name.verticalCenter
                        spacing: 4
                        DIcon {
                            visible: row.modelData.vision === true
                            name: "image"
                            size: 15
                            color: Theme.surfaceVariantText
                        }
                        Rectangle {
                            visible: row.modelData.tools === false
                            width: noTools.implicitWidth + 12
                            height: 18
                            radius: 9
                            color: Theme.surfaceContainerHighest
                            StyledText {
                                id: noTools
                                anchors.centerIn: parent
                                text: "no tools"
                                color: Theme.surfaceVariantText
                                font.pixelSize: Theme.fontSizeXSmall
                                font.weight: Font.DemiBold
                            }
                        }
                    }
                }
                StyledText {
                    width: parent.width
                    text: [row.modelData.name !== row.modelData.id ? row.modelData.id : "", Models.facts(row.modelData)].filter(s => s).join(" · ")
                    elide: Text.ElideRight
                    color: Theme.surfaceVariantText
                    font.pixelSize: Theme.fontSizeSmall
                }
            }
            Row {
                id: actions
                anchors.right: parent.right
                anchors.rightMargin: Theme.spacingS
                y: 8
                spacing: 2
                DButton {
                    anchors.verticalCenter: parent.verticalCenter
                    variant: row.here ? "text" : "tonal"
                    text: row.here ? "In use" : "Use"
                    enabled: !row.here
                    onClicked: browser.used(row.modelData.provider, row.modelData.id)
                }
                DIconButton {
                    anchors.verticalCenter: parent.verticalCenter
                    iconName: "push_pin"
                    iconFilled: row.pinned
                    iconColor: row.pinned ? Theme.primary : Theme.surfaceVariantText
                    tooltipText: row.pinned ? "Unpin from the chat's menu" : "Pin to the chat's menu"
                    onClicked: browser.link.pin(row.modelData.provider, row.modelData.id, !row.pinned)
                }
            }
            // opened: whether he gets his hands with this model
            Row {
                visible: row.opened
                x: Theme.spacingL
                y: 60
                spacing: Theme.spacingM
                StyledText {
                    anchors.verticalCenter: parent.verticalCenter
                    text: "PC tools"
                    color: Theme.surfaceText
                    font.pixelSize: Theme.fontSizeSmall
                }
                DButtonGroup {
                    anchors.verticalCenter: parent.verticalCenter
                    size: "small"
                    arrowKeysSelect: false
                    model: ["Auto", "On", "Off"]
                    currentIndex: ["auto", "on", "off"].indexOf(row.tools)
                    onSelectionChanged: (index, selected) => {
                        if (selected)
                            browser.link.setTools(row.modelData.provider, row.modelData.id, ["auto", "on", "off"][index]);
                    }
                }
            }
        }
    }
    StyledText {
        width: parent.width
        visible: !!browser.list && !browser.loading && browser.found.length === 0
        text: search.text ? "No model matches." : "No model listed."
        color: Theme.surfaceVariantText
        font.pixelSize: Theme.fontSizeSmall
    }
}

pragma ComponentBehavior: Bound

import QtQuick
import qs.Common
import qs.DCommon.Widgets
import "slash.mjs" as Slash

// The composer's command menu (slash.mjs): "/" at the start of the field lists the commands, filtered as you type,
// and a command's choices as a second level. The composer's keys move and pick, so the field keeps the keyboard;
// a click picks too. A pick that runs comes out as ran(), one that changes the field as textAsked().
GlassMenu {
    id: menu

    // the composer's text; the commands this chat lacks
    property string text: ""
    property var hidden: []
    // the settings now (chatLang, voiceLang, bothLangs, voice, motion): the choice in use is checked
    property var current: ({})
    // Esc closed it: it stays closed until the text changes
    property bool dismissed: false
    property int index: 0
    readonly property var list: Slash.menuOf(text, hidden)
    readonly property var items: list?.items ?? []
    signal ran(string command, string setting, string value)
    signal textAsked(string text)

    function move(step) {
        index = (index + step + items.length) % items.length;
    }
    // Enter or a click runs, or opens the choices; Tab completes
    function choose(tabbed) {
        const r = (tabbed ? Slash.tab : Slash.pick)(list, items[index]);
        if (r.text !== undefined)
            textAsked(r.text);
        else
            ran(r.run, r.setting, r.value);
    }

    open: !!list && !dismissed
    onTextChanged: {
        dismissed = false;
        index = 0;
    }
    transformOrigin: Item.BottomLeft
    width: 360

    MenuTitle {
        text: menu.list?.command ? "/" + menu.list.command : "Commands"
        Text {
            anchors.right: parent.right
            anchors.rightMargin: 8
            anchors.verticalCenter: parent.verticalCenter
            text: menu.list?.command ? "↑↓  Enter  Esc" : "↑↓  Enter  Tab  Esc"
            color: Theme.surfaceVariantText
            font.pixelSize: 11
        }
    }
    Repeater {
        model: menu.items
        Column {
            id: entry
            required property var modelData
            required property int index
            readonly property bool here: modelData.setting !== undefined && menu.current[modelData.setting] === modelData.value
            // /clear erases at once: it shows in the error colour
            readonly property bool danger: modelData.name === "clear"
            width: menu.width - 16
            // a heading where a group starts (the two languages)
            Item {
                visible: !!entry.modelData.group && (entry.index === 0 || menu.items[entry.index - 1].group !== entry.modelData.group)
                width: parent.width
                height: entry.index === 0 ? 24 : 32
                Text {
                    anchors.left: parent.left
                    anchors.leftMargin: 12
                    anchors.bottom: parent.bottom
                    anchors.bottomMargin: 4
                    text: entry.modelData.group ?? ""
                    color: Theme.surfaceVariantText
                    font.pixelSize: 11
                    font.weight: Font.DemiBold
                    font.letterSpacing: 0.4
                }
            }
            Rectangle {
                width: parent.width
                // 32 like the model menu's rows: /lang's seven rows and two headings fit above the field
                height: 32
                radius: 10
                color: menu.index === entry.index ? Qt.alpha(entry.danger ? Theme.error : Theme.primary, 0.14) : "transparent"
                DIcon {
                    id: icon
                    visible: !!entry.modelData.icon
                    anchors.left: parent.left
                    anchors.leftMargin: 12
                    anchors.verticalCenter: parent.verticalCenter
                    name: entry.modelData.icon ?? ""
                    size: 18
                    color: entry.danger ? Theme.error : menu.index === entry.index ? Theme.primary : Theme.surfaceVariantText
                }
                Text {
                    id: label
                    anchors.left: icon.visible ? icon.right : parent.left
                    anchors.leftMargin: 12
                    anchors.verticalCenter: parent.verticalCenter
                    text: entry.modelData.name ? "/" + entry.modelData.name : entry.modelData.label
                    color: entry.danger ? Theme.error : Theme.surfaceText
                    font.pixelSize: 13
                    font.weight: entry.here || entry.modelData.name ? Font.DemiBold : Font.Medium
                }
                Text {
                    anchors.left: label.right
                    anchors.leftMargin: 10
                    anchors.right: check.left
                    anchors.rightMargin: 8
                    anchors.verticalCenter: parent.verticalCenter
                    text: entry.modelData.desc ?? ""
                    elide: Text.ElideRight
                    color: Theme.surfaceVariantText
                    font.pixelSize: 12
                }
                DIcon {
                    id: check
                    anchors.right: parent.right
                    anchors.rightMargin: 10
                    anchors.verticalCenter: parent.verticalCenter
                    name: "check"
                    size: 18
                    color: Theme.primary
                    opacity: entry.here ? 1 : 0
                }
                MouseArea {
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onEntered: menu.index = entry.index
                    onClicked: {
                        menu.index = entry.index;
                        menu.choose(false);
                    }
                }
            }
        }
    }
}

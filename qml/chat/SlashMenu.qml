pragma ComponentBehavior: Bound

import QtQuick
import "slash.mjs" as Slash
import "../common"

// The composer's command menu (slash.mjs): "/" at the start of the field lists the commands, filtered as you type,
// and a command's choices as a second level. The composer's keys move and pick, so the field keeps the keyboard;
// a click picks too. A pick that runs comes out as ran(), one that changes the field as textAsked(). A /word no
// command has shows "No commands match" instead of rows.
MenuSurface {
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
        if (items.length)
            index = (index + step + items.length) % items.length;
    }
    // Enter or a click runs, or opens the choices; Tab writes the row in the field
    function choose(tabbed) {
        // "No commands match": nothing to run, nothing sent
        if (!items.length)
            return;
        const r = (tabbed ? Slash.tab : Slash.pick)(list, items[index]);
        if (r.text !== undefined)
            textAsked(r.text);
        else
            ran(r.run, r.setting, r.value);
    }

    open: !!list && !dismissed
    onTextChanged: dismissed = false
    // the choice in use, else the first row (as Claude Code's model picker)
    onListChanged: index = Slash.startOf(list, current)
    transformOrigin: Item.BottomLeft
    width: 360

    MenuTitle {
        text: menu.list?.command ? "/" + menu.list.command : "Commands"
        M3Text {
            role: M3E.type.bodySmall
            anchors.right: parent.right
            anchors.rightMargin: 12
            anchors.verticalCenter: parent.verticalCenter
            text: menu.items.length ? "↑↓  Enter  Tab  Esc" : "Esc"
            color: M3E.color.onSurfaceVariant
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
            width: menu.width - 8
            // a heading where a group starts (the two languages)
            Item {
                visible: !!entry.modelData.group && (entry.index === 0 || menu.items[entry.index - 1].group !== entry.modelData.group)
                width: parent.width
                height: entry.index === 0 ? 24 : 32
                M3Text {
                    role: M3E.type.labelMedium
                    anchors.left: parent.left
                    anchors.leftMargin: 12
                    anchors.bottom: parent.bottom
                    anchors.bottomMargin: 4
                    text: entry.modelData.group ?? ""
                    color: M3E.color.onSurfaceVariant
                }
            }
            MenuItem {
                // dense (M3's density -3): /lang's seven rows and two headings fit above the field
                height: 32
                icon: entry.modelData.icon ?? ""
                label: entry.modelData.name ? "/" + entry.modelData.name : entry.modelData.label
                trailing: entry.modelData.desc ?? ""
                selected: entry.here
                emphasized: entry.here || !!entry.modelData.name
                focused: menu.index === entry.index
                danger: entry.danger
                onEntered: menu.index = entry.index
                onClicked: {
                    menu.index = entry.index;
                    menu.choose(false);
                }
            }
        }
    }
    // a /word no command has (a typo), as Claude Code says it; Enter sends nothing
    M3Text {
        visible: !!menu.list?.unknown
        width: menu.width - 8
        height: 32
        leftPadding: 12
        verticalAlignment: Text.AlignVCenter
        text: 'No commands match "' + (menu.list?.unknown ?? "") + '"'
        color: M3E.color.onSurfaceVariant
    }
}

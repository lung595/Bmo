pragma ComponentBehavior: Bound

import QtQuick
import "../common"

// The menu of the chat's text (a right click on a reply, your message, a command or its output, a code, a table):
// Copy (the selection, else the whole), Select all, Ask BMO (the text quoted in the field, not sent) and Read aloud
// (his voice, greyed with a tooltip while it is off or not installed). Up and Down move, Enter picks, Esc closes; it
// opens at the pointer, inside the chat.
MenuSurface {
    id: menu

    required property Client client
    property Composer field: null
    property ReplyScreen replyScreen: null
    // the text right-clicked (a ChatText), and what the menu acts on: its selection, else its whole
    property ChatText target: null
    property string text: ""
    property int index: 0
    readonly property bool voiceOn: client.voice !== "off" && client.voiceReady
    readonly property var rows: [copyRow, allRow, askRow, readRow]

    // at the point p of area (the chat), inside it
    function openAt(target, whole, p, area) {
        menu.target = target;
        text = target.selection || whole;
        index = 0;
        x = Math.max(8, Math.min(area.width - width - 8, p.x));
        y = p.y + height + 8 > area.height ? Math.max(8, p.y - height) : p.y;
        transformOrigin = y < p.y ? Item.BottomLeft : Item.TopLeft;
        target.held = true;
        open = true;
        forceActiveFocus();
    }
    // a text that holds a selection keeps the keyboard (Ctrl+C), else the field takes it back (Space talks)
    function done(toField) {
        if (!toField && target.selectedText)
            target.forceActiveFocus();
        else
            field?.focusInput();
        open = false;
    }
    onOpenChanged: if (!open && target) {
        target.held = false;
        if (!target.activeFocus)
            target.deselect();
    }

    width: 220
    Keys.onPressed: event => {
        if (event.key === Qt.Key_Up || event.key === Qt.Key_Down)
            index = (index + (event.key === Qt.Key_Up ? rows.length - 1 : 1)) % rows.length;
        else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter || event.key === Qt.Key_Space) {
            if (rows[index].enabled)
                rows[index].clicked();
        } else if (event.key === Qt.Key_Escape)
            done(false);
        else
            return;
        event.accepted = true;
    }

    MenuItem {
        id: copyRow
        objectName: "menuCopy"
        icon: "content_copy"
        label: "Copy"
        trailing: "Ctrl+C"
        focused: menu.index === 0
        onEntered: menu.index = 0
        onClicked: {
            menu.replyScreen.copy(menu.text);
            menu.done(false);
        }
    }
    MenuItem {
        id: allRow
        objectName: "menuAll"
        icon: "select_all"
        label: "Select all"
        trailing: "Ctrl+A"
        focused: menu.index === 1
        onEntered: menu.index = 1
        onClicked: {
            menu.target.selectAll();
            menu.done(false);
        }
    }
    MenuItem {
        id: askRow
        objectName: "menuAsk"
        icon: "forum"
        label: "Ask BMO"
        focused: menu.index === 2
        onEntered: menu.index = 2
        onClicked: {
            const field = menu.field.text.replace(/\s+$/, "");
            menu.done(true);
            menu.field.setText((field ? field + " " : "") + '"' + menu.text + '" ');
        }
    }
    // greyed while he cannot speak; the hover (or the keyboard) says why
    Item {
        width: parent.width
        height: readRow.height
        HoverHandler {
            id: readHover
        }
        MenuItem {
            id: readRow
            objectName: "menuRead"
            enabled: menu.voiceOn
            icon: "record_voice_over"
            label: "Read aloud"
            focused: menu.index === 3
            onEntered: menu.index = 3
            onClicked: {
                menu.client.speakLine(menu.text);
                menu.done(false);
            }
        }
        M3Tooltip {
            objectName: "readTip"
            shown: menu.open && !readRow.enabled && (readHover.hovered || menu.index === 3)
            anchors.right: parent.right
            y: parent.height + 4
            text: menu.client.voiceReady ? "BMO's voice is off" : "Voice not installed: run scripts/install-voice.sh"
        }
    }
}

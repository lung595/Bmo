import QtQuick
import Quickshell
import "../common"

// Text of the chat the mouse selects (a drag, a double click a word, a triple click a paragraph), in M3E's selection
// colours: Ctrl+C copies the selection, Ctrl+A selects it all, Esc lets go; a right click opens TextMenu (ReplyScreen
// finds the text under the pointer). It takes the keyboard only while it holds a selection, so after a plain click
// Space still talks; a click action on it (open a row, copy a code) goes in a TapHandler's singleTapped, which a
// drag, a double or a triple click never fires.
TextEdit {
    id: chatText

    // what Copy takes with nothing selected: the message, the whole command, the table
    property string whole: getText(0, length)
    // the codes its links (copy:N) stand for: a code's right click copies that code
    property var codes: []
    // its menu is open: the selection stays while the menu has the keyboard
    property bool held: false
    // the selection with plain line breaks (rich text gives U+2029 and U+2028)
    readonly property string selection: selectedText.replace(/[\u2028\u2029]/g, "\n")

    function wholeAt(x, y) {
        const l = linkAt(x, y);
        return l.startsWith("copy:") ? codes[Number(l.slice(5))] ?? whole : whole;
    }

    readOnly: true
    selectByMouse: true
    persistentSelection: true
    activeFocusOnPress: false
    selectionColor: M3E.bmo.primary
    selectedTextColor: M3E.bmo.onPrimary
    wrapMode: TextEdit.Wrap
    // VT323's "fi" ligature turns "firefox" into "ﬁrefox"
    font.features: {
        "liga": 0
    }
    onSelectedTextChanged: {
        if (selectedText)
            forceActiveFocus();
        else if (activeFocus && !held)
            focus = false;
    }
    onActiveFocusChanged: if (!activeFocus && !held)
        deselect()
    // a triple click: the line, a paragraph of the reply (TextEdit selects up to a word). The taps are counted on the
    // clock (tapCount follows the events' timestamps, which QtTest spaces out)
    TapHandler {
        property var taps: []
        onTapped: point => {
            const now = Date.now();
            taps = taps.filter(t => now - t < 2 * Application.styleHints.mouseDoubleClickInterval).concat(now);
            if (taps.length < 3)
                return;
            taps = [];
            const t = chatText.getText(0, chatText.length), at = chatText.positionAt(point.position.x, point.position.y);
            const end = t.indexOf("\n", at);
            chatText.select(t.lastIndexOf("\n", at - 1) + 1, end < 0 ? t.length : end);
        }
    }
    Keys.onPressed: event => {
        if (event.matches(StandardKey.Copy) && selectedText)
            Quickshell.clipboardText = selection;
        else if (event.matches(StandardKey.SelectAll))
            selectAll();
        else if (event.key === Qt.Key_Escape)
            deselect();
        else
            return;
        event.accepted = true;
    }
}

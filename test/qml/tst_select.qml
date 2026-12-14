import QtQuick
import QtTest
import Quickshell
import "../../qml/chat"

// Selecting the chat's text and its menu (qml/chat/ChatText.qml, TextMenu.qml) with the real ReplyScreen, Composer
// and Client on the stubs (test/qml/stubs: the clipboard is the stub's, never the real one), wired as Chat.qml wires
// them: run by qmltestrunner (select.test.ts), the pictures saved in test/qml/out.
Item {
    id: root

    width: 720
    height: 640

    Rectangle {
        anchors.fill: parent
        color: "#18120c"
    }
    Client {
        id: daemon
        chatLang: "fr"
        lang: "auto"
        voice: "dictation"
    }
    ReplyScreen {
        id: screen
        x: 282
        y: 20
        width: 416
        room: 480
        client: daemon
        onTextMenuAsked: (target, whole, at) => menu.openAt(target, whole, screen.mapToItem(root, at.x, at.y), root)
    }
    Composer {
        id: composer
        x: 22
        width: parent.width - 44
        y: parent.height - 14 - height
        client: daemon
    }
    TextMenu {
        id: menu
        client: daemon
        field: composer
        replyScreen: screen
    }

    readonly property var exchange: ({
            ask: "Combien de RAM prend firefox ?",
            reply: "Firefox prend 1,2 Go. Ferme des onglets avec `pkill firefox` si besoin.\n\n| app | RAM |\n|---|---|\n| firefox | 1,2 Go |\n| niri | 900 Mo |\n\nVoilà.",
            cmds: [
                {
                    id: "1",
                    title: "Bmo ran a command",
                    command: "ps -C firefox -o rss=",
                    why: "",
                    kind: "shell",
                    state: "done",
                    code: 0,
                    out: "1234567"
                }
            ],
            tools: [],
            widgets: [],
            changes: []
        })

    TestCase {
        id: tc
        name: "Select"
        when: windowShown

        function initTestCase() {
            daemon.exchanges = [root.exchange];
            daemon.selected = 0;
            // the screen grows to its text
            wait(800);
        }
        function init() {
            menu.open = false;
            daemon.voice = "dictation";
            daemon.voiceReady = true;
            daemon.exchanges = [root.exchange];
            daemon.selected = 0;
            composer.setText("");
            Object(Quickshell).clipboardText = "";
            Object(Quickshell).written = [];
            wait(80);
            for (const t of [line(), reply(), ask()])
                t.deselect();
        }
        function reply() {
            return findChild(screen, "replyText");
        }
        function line() {
            return findChild(screen, "cmdLine");
        }
        function ask() {
            return findChild(screen, "askLine");
        }
        function board() {
            return Object(Quickshell).clipboardText;
        }
        function spoken() {
            return Object(Quickshell).written.filter(m => m.type === "speak").map(m => m.text);
        }
        // a drag over a text, from x0 to x1 on its first line (or at y)
        function drag(item, x0, x1, y) {
            const at = y ?? 10;
            mousePress(item, x0, at);
            for (let x = x0; x <= x1; x += 10)
                mouseMove(item, x, at);
            mouseRelease(item, x1, at);
        }
        // the point of a text's first link (a code), where a click copies it
        function linkPoint(item) {
            for (let y = 4; y < item.height; y += 6)
                for (let x = 2; x < item.width; x += 4)
                    if (item.linkAt(x, y))
                        return Qt.point(x, y);
            return null;
        }
        function rightClick(item, x, y) {
            mouseClick(item, x, y, Qt.RightButton);
            tryVerify(() => menu.open && menu.opacity === 1);
        }
        function shot(name) {
            let saved = false;
            root.grabToImage(r => {
                r.saveToFile(Qt.resolvedUrl("out/select-" + name + ".png").toString().replace("file://", ""));
                saved = true;
            });
            tryVerify(() => saved, 3000);
        }

        function test_drag_selects_without_click_actions() {
            const row = findChild(screen, "row-1");
            const was = row.open;
            drag(line(), 4, 90);
            verify(line().selectedText.length > 3, line().selectedText);
            wait(600);
            compare(row.open, was, "a selection does not open or close the output");
            // a plain click still does
            mouseClick(line(), 200, 8);
            tryCompare(row, "open", !was, 2000);
            // a drag over a code selects it, copies nothing; a click copies it
            const p = linkPoint(reply());
            verify(p !== null);
            drag(reply(), p.x, p.x + 40);
            verify(reply().selectedText.length > 0);
            wait(600);
            compare(board(), "");
            mouseClick(reply(), p.x, p.y);
            tryCompare(Object(Quickshell), "clipboardText", "pkill firefox", 2000);
        }

        function test_double_and_triple_click_ctrl_c_ctrl_a() {
            mouseDoubleClickSequence(reply(), 30, 12);
            compare(reply().selectedText, "Firefox");
            verify(reply().activeFocus, "a selection takes the keyboard: Ctrl+C copies it");
            keyClick(Qt.Key_C, Qt.ControlModifier);
            compare(board(), "Firefox");
            keyClick(Qt.Key_A, Qt.ControlModifier);
            compare(reply().selection, reply().getText(0, reply().length));
            // a triple click: the paragraph
            reply().deselect();
            wait(1000);
            mouseDoubleClickSequence(reply(), 30, 12);
            mouseClick(reply(), 30, 12);
            verify(reply().selectedText.startsWith("Firefox prend"), reply().selectedText);
            verify(!reply().selectedText.includes("Voil"), reply().selectedText);
            shot("reply");
        }

        function test_copy_with_and_without_selection() {
            // nothing selected: the whole message
            rightClick(reply(), 60, 12);
            shot("menu-reply");
            mouseClick(findChild(menu, "menuCopy"));
            compare(board(), root.exchange.reply);
            verify(!menu.open);
            // a selection: only it
            drag(reply(), 4, 70);
            const sel = reply().selectedText;
            verify(sel.length > 2);
            rightClick(reply(), 40, 12);
            verify(reply().selectedText === sel, "the selection stays while the menu is open");
            mouseClick(findChild(menu, "menuCopy"));
            compare(board(), sel);
            // a command: the whole command; a code: the code; your message: as you wrote it
            rightClick(line(), 30, 8);
            shot("menu-command");
            mouseClick(findChild(menu, "menuCopy"));
            compare(board(), "ps -C firefox -o rss=");
            const p = linkPoint(reply());
            rightClick(reply(), p.x, p.y);
            shot("menu-code");
            mouseClick(findChild(menu, "menuCopy"));
            compare(board(), "pkill firefox");
            wait(1500);
            rightClick(ask(), 40, 8);
            mouseClick(findChild(menu, "menuCopy"));
            compare(board(), "Combien de RAM prend firefox ?");
            // a table: its rows, tab separated
            const cell = findChild(screen, "cell");
            rightClick(cell, 4, 6);
            mouseClick(findChild(menu, "menuCopy"));
            compare(board(), "app\tRAM\nfirefox\t1,2 Go\nniri\t900 Mo");
        }

        function test_ask_bmo_fills_the_composer() {
            drag(reply(), 4, 70);
            const sel = reply().selectedText;
            rightClick(reply(), 40, 12);
            mouseClick(findChild(menu, "menuAsk"));
            compare(composer.text, '"' + sel + '" ');
            tryVerify(() => !reply().activeFocus && composer.card.activeFocus !== undefined);
            compare(Object(Quickshell).written.filter(m => m.type === "say").length, 0, "not sent");
            keyClick("x");
            compare(composer.text, '"' + sel + '" x', "the field has the keyboard");
        }

        function test_keyboard_navigation() {
            rightClick(reply(), 60, 12);
            compare(menu.index, 0);
            keyClick(Qt.Key_Down);
            compare(menu.index, 1);
            keyClick(Qt.Key_Up);
            keyClick(Qt.Key_Up);
            compare(menu.index, 3, "Up from the first goes round to the last");
            keyClick(Qt.Key_Down);
            keyClick(Qt.Key_Down);
            keyClick(Qt.Key_Return);
            verify(!menu.open);
            compare(reply().selection, reply().getText(0, reply().length), "Enter on Select all");
            rightClick(reply(), 60, 12);
            keyClick(Qt.Key_Escape);
            verify(!menu.open);
            verify(reply().selectedText.length > 0, "Esc closes the menu, the selection stays");
            // at the bottom right corner it opens up and left, inside the chat
            rightClick(ask(), ask().width - 2, 8);
            verify(menu.x + menu.width <= root.width - 8);
            verify(menu.y >= 8 && menu.y + menu.height <= root.height);
        }

        // the review's pictures: a selection and its menu on a reply, a command and a code
        function test_pictures() {
            wait(1500);
            drag(reply(), 4, 300);
            rightClick(reply(), 150, 12);
            shot("pick-reply");
            keyClick(Qt.Key_Escape);
            tryCompare(menu, "visible", false);
            drag(line(), 20, 120);
            rightClick(line(), 80, 8);
            shot("pick-command");
            keyClick(Qt.Key_Escape);
            tryCompare(menu, "visible", false);
            const p = linkPoint(reply());
            drag(reply(), p.x - 60, p.x + 90, p.y);
            rightClick(reply(), p.x - 50, p.y);
            shot("pick-code");
            keyClick(Qt.Key_Escape);
            tryCompare(menu, "visible", false);
            verify(reply().selectedText.length > 0);
        }

        function test_read_aloud() {
            rightClick(reply(), 60, 12);
            const read = findChild(menu, "menuRead");
            verify(read.enabled);
            mouseClick(read);
            compare(spoken(), [root.exchange.reply]);
            // Esc in the field stops him, as it stops a song
            daemon.speaking = true;
            composer.focusInput();
            keyClick(Qt.Key_Escape);
            compare(Object(Quickshell).written.filter(m => m.type === "hush").length, 1);
            daemon.speaking = false;
            daemon.voice = "off";
            rightClick(reply(), 60, 12);
            verify(!read.enabled);
            mouseMove(read, 20, 10);
            tryVerify(() => findChild(menu, "readTip").shown);
            compare(findChild(menu, "readTip").text, "BMO's voice is off");
            shot("menu-voice-off");
            mouseClick(read);
            keyClick(Qt.Key_Up);
            keyClick(Qt.Key_Return);
            compare(spoken().length, 1, "nothing said while his voice is off");
            keyClick(Qt.Key_Escape);
            daemon.voice = "dictation";
            daemon.voiceReady = false;
            rightClick(reply(), 60, 12);
            verify(!read.enabled);
            compare(findChild(menu, "readTip").text, "Voice not installed: run scripts/install-voice.sh");
            keyClick(Qt.Key_Escape);
        }
    }
}

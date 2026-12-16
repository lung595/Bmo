import QtQuick
import QtTest
import Quickshell
import "../../qml/chat"

// The screen's scroll-down button (qml/chat/ScrollDown.qml) with the real ReplyScreen, Composer and Client on the
// stubs, wired as Chat.qml wires them: it shows while the end is out of sight, a reply coming in does not move a
// screen scrolled up (a dot says it comes), back at the end it follows again; Ctrl+End and a message sent go down.
// Run by qmltestrunner (scrolldown.test.ts), the pictures saved in test/qml/out.
Item {
    id: root

    width: 720
    height: 528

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
        room: composer.y - 40
        client: daemon
    }
    Composer {
        id: composer
        x: 22
        width: parent.width - 44
        y: parent.height - 14 - height
        client: daemon
        onSent: screen.toBottom(false)
        onBottomAsked: screen.toBottom(true)
    }
    ScrollDown {
        id: down
        replyScreen: screen
        x: screen.x + (screen.width - width) / 2
        y: composer.y - height - 8
    }

    function lines(n) {
        return Array.from({
            length: n
        }, (_, i) => "Ligne " + (i + 1) + " de la réponse de BMO.").join("\n");
    }
    function show(reply, busy) {
        daemon.busy = busy;
        daemon.selected = -1;
        daemon.exchanges = [
            {
                ask: "Une longue réponse",
                reply: reply,
                cmds: [],
                tools: [],
                widgets: [],
                changes: []
            }
        ];
        daemon.selected = 0;
        // a streaming reply is in liveReply, as the deltas leave it
        daemon.liveReply = busy ? reply : "";
    }
    // more of the reply, as a delta brings it
    function grow(reply) {
        daemon.liveReply = reply;
    }

    TestCase {
        id: tc
        name: "ScrollDown"
        when: windowShown

        function view() {
            return findChild(screen, "replyView");
        }
        // the text laid out, taller than the screen, and the screen grown
        function settle() {
            tryVerify(() => view().contentHeight > view().height + 100, 2000);
            wait(700);
        }
        function atEnd() {
            return view().contentY >= view().contentHeight - view().height - 2;
        }
        function shot(name) {
            let saved = false;
            root.grabToImage(r => {
                r.saveToFile(Qt.resolvedUrl("out/scrolldown-" + name + ".png").toString().replace("file://", ""));
                saved = true;
            });
            tryVerify(() => saved, 3000);
        }
        function init() {
            root.show(root.lines(3), false);
            wait(700);
        }

        function test_1_shows_when_the_end_is_out_of_sight() {
            verify(!down.shown);
            compare(down.opacity, 0);
            root.show(root.lines(40), false);
            settle();
            verify(tc.atEnd(), "the newest exchange shows its end");
            verify(!down.shown);
            mouseWheel(view(), 100, 100, 0, 600);
            tryVerify(() => down.shown && down.opacity === 1, 2000);
            shot("shown");
            mouseClick(down);
            tryVerify(() => tc.atEnd() && !down.shown, 2000);
            tryCompare(down, "opacity", 0, 2000);
        }

        function test_2_no_follow_while_scrolled_up() {
            root.show(root.lines(30), true);
            settle();
            verify(tc.atEnd());
            // following: more text keeps the end in sight
            root.grow(root.lines(34));
            tryVerify(() => tc.atEnd(), 2000);
            mouseWheel(view(), 100, 100, 0, 600);
            tryVerify(() => down.shown && !view().moving, 3000);
            const y = view().contentY;
            root.grow(root.lines(40));
            wait(100);
            compare(view().contentY, y, "scrolled up, the view stays");
            verify(down.coming, "the dot says text comes");
            shot("coming");
            // back at the end by hand: it follows again
            mouseWheel(view(), 100, 100, 0, -6000);
            tryVerify(() => tc.atEnd(), 2000);
            root.grow(root.lines(46));
            tryVerify(() => tc.atEnd(), 2000);
            verify(!down.shown);
        }

        function test_3_ctrl_end_and_a_message_sent_go_down() {
            root.show(root.lines(40), false);
            settle();
            verify(tc.atEnd());
            mouseWheel(view(), 100, 100, 0, 600);
            tryVerify(() => down.shown);
            composer.focusInput();
            keyClick(Qt.Key_End, Qt.ControlModifier);
            tryVerify(() => tc.atEnd() && !down.shown, 2000);
            mouseWheel(view(), 100, 100, 0, 600);
            tryVerify(() => down.shown);
            composer.setText("encore");
            keyClick(Qt.Key_Return);
            compare(Object(Quickshell).written.filter(m => m.type === "say").map(m => m.text).slice(-1), ["encore"]);
            verify(tc.atEnd() && screen.following);
        }
    }
}

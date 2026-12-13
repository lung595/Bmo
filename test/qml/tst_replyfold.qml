import QtQuick
import QtTest
import "../../qml/chat"

// A card with many rows (qml/chat/ReplyScreen.qml, the real Client on stubs of DMS and Quickshell): the reply first,
// the auto rows folded under one line that unfolds on a click, a card's row in sight; four rows stay as before.
// Run by qmltestrunner (replyfold.test.ts), the pictures saved in test/qml/out.
Item {
    id: root

    width: 460
    height: 560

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
        x: 22
        y: 16
        width: 416
        room: 528
        client: daemon
    }

    readonly property var moved: [
        {
            id: "1",
            title: "Bmo called DMS",
            command: "dms ipc call smartTimer start '1 min thé'",
            why: "Start a 1 min timer for thé.",
            kind: "shell",
            state: "done",
            code: 1,
            auto: true,
            failed: "Target not found",
            fixed: true,
            out: "Target not found."
        },
        {
            id: "2",
            title: "Bmo wants to run a command",
            command: "systemd-run --user --unit=bmo-timer-mxm4hbqt --on-active=60s notify-send -u critical -a BMO 'thé' '1 min écoulées'",
            why: "A reminder in 1 min: no timer plugin runs.",
            kind: "shell",
            state: "done",
            code: 0,
            out: "Running timer as unit: bmo-timer-mxm4hbqt.timer"
        },
        {
            id: "3",
            title: "Bmo wants to turn a DMS plugin on",
            command: "dms ipc call plugins enable smartTimer",
            why: "Turn Sands back on: timers you can see in the bar.",
            kind: "shell",
            state: "done",
            code: 0,
            out: "PLUGIN_ENABLE_SUCCESS: smartTimer"
        },
        {
            id: "4",
            title: "Bmo called DMS",
            command: "dms ipc call smartTimer start '59 s thé'",
            why: "Move the reminder into Sands: 59 s left for thé.",
            kind: "shell",
            state: "done",
            code: 0,
            auto: true,
            out: "Started: thé - 59 s"
        },
        {
            id: "5",
            title: "Bmo ran a command",
            command: "systemctl --user stop bmo-timer-mxm4hbqt.timer",
            why: "The timer now runs in Sands: the backup reminder stops.",
            kind: "shell",
            state: "done",
            code: 0,
            auto: true,
            out: ""
        }
    ]
    function show(cmds) {
        daemon.exchanges = [
            {
                ask: "mets un minuteur de 1 minute pour le thé",
                reply: "Sands est rallumé et ton minuteur y est passé : il reste 59 s pour le thé. Le rappel de secours est annulé.",
                by: "quick command",
                cmds: cmds,
                tools: [],
                widgets: [],
                changes: []
            }
        ];
        daemon.selected = 0;
        // the rows another test made go once the event loop turns
        tc.wait(50);
    }
    function yOf(item) {
        return item.mapToItem(screen, 0, 0).y;
    }
    function save(name) {
        let saved = false;
        root.grabToImage(r => {
            r.saveToFile(Qt.resolvedUrl("out/" + name).toString().replace("file://", ""));
            saved = true;
        });
        tc.tryVerify(() => saved, 3000);
    }

    TestCase {
        id: tc
        name: "ReplyFold"
        when: windowShown

        function test_many_rows() {
            root.show(root.moved);
            const fold = findChild(screen, "foldLine");
            const reply = findChild(screen, "replyBody");
            tryVerify(() => fold.visible, 2000);
            compare(fold.text, "▸ 3 auto commands");
            // the reply first, then the line, then the two cards' rows; the auto ones hidden
            verify(root.yOf(reply) < root.yOf(fold));
            verify(findChild(screen, "row-2") !== null);
            verify(findChild(screen, "row-3") !== null);
            verify(root.yOf(fold) < root.yOf(findChild(screen, "row-2")));
            compare(findChild(screen, "row-1"), null);
            compare(findChild(screen, "row-4"), null);
            compare(findChild(screen, "row-5"), null);
            wait(400);
            root.save("replyfold-folded.png");
            // a click unfolds them, in their order
            mouseClick(fold);
            tryCompare(fold, "text", "▾ 3 auto commands");
            // the new rows laid out, the old ones gone
            wait(50);
            for (const id of ["1", "2", "3", "4", "5"])
                verify(findChild(screen, "row-" + id) !== null, id);
            verify(root.yOf(findChild(screen, "row-1")) < root.yOf(findChild(screen, "row-5")));
            wait(400);
            root.save("replyfold-open.png");
            mouseClick(fold);
            tryCompare(fold, "text", "▸ 3 auto commands");
        }

        function test_four_rows_as_before() {
            root.show(root.moved.slice(1));
            const fold = findChild(screen, "foldLine");
            const reply = findChild(screen, "replyBody");
            wait(100);
            verify(!fold.visible);
            // the rows above the reply, every one of them
            for (const id of ["2", "3", "4", "5"])
                verify(findChild(screen, "row-" + id) !== null, id);
            verify(root.yOf(findChild(screen, "row-5")) < root.yOf(reply));
        }

        // a running command's next output batch updates its row: the same row, still closed if the user closed it
        function test_output_batch_keeps_the_row() {
            const running = Object.assign({}, root.moved[1], {
                state: "running",
                out: "a"
            });
            root.show([running]);
            const row = findChild(screen, "row-2");
            verify(row.open);
            row.open = false;
            root.show([Object.assign({}, running, {
                    out: "a\nb"
                })]);
            compare(findChild(screen, "row-2"), row);
            verify(!row.open);
            compare(row.modelData.out, "a\nb");
        }
    }
}

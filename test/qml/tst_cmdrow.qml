import QtQuick
import QtTest
import "../../qml/chat"

// The chat's command rows (qml/chat/CommandRow.qml): a call that worked, one whose answer did nothing (failed, its
// reason under it, in red) and one that exited non-zero; run by qmltestrunner (cmdrow.test.ts), the picture saved in
// test/qml/out/cmdrow-failed.png.
Item {
    id: root

    width: 560
    height: 260

    Rectangle {
        anchors.fill: parent
        color: "#1b2b26"
    }
    Column {
        x: 12
        y: 8
        width: 536
        spacing: 6
        CommandRow {
            id: good
            width: parent.width
            modelData: ({
                    id: "a",
                    title: "Bmo called DMS",
                    command: "dms ipc call smartTimer start '30 min lasagnes'",
                    why: "Start a 30 min timer for lasagnes.",
                    kind: "shell",
                    state: "done",
                    code: 0,
                    out: "Started: 30 min - Lasagnes"
                })
        }
        CommandRow {
            id: bad
            width: parent.width
            modelData: ({
                    id: "b",
                    title: "Bmo called DMS",
                    command: "dms ipc call smartTimer add 30",
                    why: "",
                    kind: "shell",
                    state: "done",
                    code: 1,
                    failed: "No timer",
                    out: "No timer"
                })
        }
        CommandRow {
            id: fixed
            width: parent.width
            modelData: ({
                    id: "d",
                    title: "Bmo called DMS",
                    command: "dms ipc call smartTimer start '1 min thé'",
                    why: "",
                    kind: "shell",
                    state: "done",
                    code: 1,
                    auto: true,
                    failed: "Target not found",
                    fixed: true,
                    out: "Target not found."
                })
        }
        CommandRow {
            id: exited
            width: parent.width
            modelData: ({
                    id: "c",
                    title: "Bmo ran",
                    command: "false",
                    why: "",
                    kind: "shell",
                    state: "done",
                    code: 2,
                    out: ""
                })
        }
    }

    TestCase {
        name: "CommandRow"
        when: windowShown

        function stateOf(row) {
            return row.children[0].children[1];
        }

        function test_failed_row() {
            compare(stateOf(good).text, "✓");
            compare(stateOf(bad).text, "✗ failed");
            compare(stateOf(exited).text, "✗ 2");
            // the reason under a failed row; none under the others
            verify(bad.children[1].visible);
            compare(bad.children[1].text, "No timer");
            verify(!good.children[1].visible);
            // failed reads in the error colour, like a non-zero exit
            verify(Qt.colorEqual(stateOf(bad).color, stateOf(exited).color));
            verify(!Qt.colorEqual(stateOf(good).color, stateOf(bad).color));
            // fixed by BMO himself in the same turn: grey, its reason grey too, never the error colour
            compare(stateOf(fixed).text, "auto  fixed by BMO");
            verify(!Qt.colorEqual(stateOf(fixed).color, stateOf(bad).color));
            verify(!Qt.colorEqual(stateOf(fixed).color, stateOf(good).color));
            verify(fixed.children[1].visible);
            verify(!Qt.colorEqual(fixed.children[1].color, bad.children[1].color));
            let saved = false;
            root.grabToImage(r => {
                r.saveToFile(Qt.resolvedUrl("out/cmdrow-failed.png").toString().replace("file://", ""));
                saved = true;
            });
            tryVerify(() => saved, 3000);
        }
    }
}

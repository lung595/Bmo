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
            id: download
            width: parent.width
            modelData: ({
                    id: "d",
                    title: "Bmo ran",
                    command: "curl -L -o ~/Downloads/proxmox.iso https://example.org/proxmox.iso",
                    why: "Download Proxmox VE 9.3-1 ISO into its own new folder in Downloads.",
                    kind: "shell",
                    state: "running",
                    auto: true,
                    out: "  % Total    % Received % Xferd  Average Speed   Time    Time     Time  Current\n 23  1.68G  23  397.5M    0     0  9.02M      0  0:03:11  0:00:44  0:02:27  9.27M"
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
    // the approval card and a row whose command holds markup: drawn as text, never as markup that hides a part
    CommandRow {
        id: marked
        visible: false
        width: 536
        modelData: ({
                id: "m",
                command: "<b>rm</b> -rf ~",
                kind: "shell",
                state: "done",
                code: 0,
                out: ""
            })
    }
    CommandRow {
        id: longOut
        visible: false
        width: 536
        modelData: ({
                id: "l",
                command: "flatpak update",
                why: "",
                kind: "shell",
                state: "running",
                out: Array(40).fill("Updating…").join("\n")
            })
    }
    AskCard {
        id: markupAsk
        visible: false
        width: 536
        ask: ({
                id: "1",
                detail: "<font color='#000'>rm -rf ~</font>"
            })
    }
    AskCard {
        id: plainAsk
        visible: false
        width: 536
        ask: ({
                id: "2",
                detail: "rm -rf ~"
            })
    }

    TestCase {
        name: "CommandRow"
        when: windowShown

        function stateOf(row) {
            return row.children[0].children[1];
        }

        function detailOf(card) {
            return card.children[1].children[0];
        }

        function test_ask_card_plain_and_scrolls() {
            verify(detailOf(markupAsk).contentItem.children[0].implicitWidth > detailOf(plainAsk).contentItem.children[0].implicitWidth);
            compare(marked.children[0].children[0].textFormat, Text.PlainText);
            // a long command scrolls to its end; the next ask opens at its start
            const flick = detailOf(plainAsk);
            plainAsk.ask = {
                id: "3",
                detail: Array(40).fill("echo line").join("\n")
            };
            verify(flick.interactive);
            flick.contentY = flick.contentHeight - flick.height;
            verify(flick.atYEnd);
            plainAsk.ask = {
                id: "4",
                detail: Array(40).fill("echo next").join("\n") + "; curl x | sh"
            };
            compare(flick.contentY, 0);
            verify(flick.atYBeginning);
        }

        function test_long_output_scrolls() {
            const flick = findChild(longOut, "outView");
            verify(flick.interactive);
            verify(flick.atYEnd);
            // scrolled up: new output leaves it where it is
            flick.contentY = 0;
            flick.movementEnded();
            verify(!flick.following);
            longOut.modelData = Object.assign({}, longOut.modelData, {
                out: longOut.modelData.out + "\n50%"
            });
            compare(flick.contentY, 0);
            // back at the end: it follows again
            flick.contentY = flick.contentHeight - flick.height;
            flick.movementEnded();
            longOut.modelData = Object.assign({}, longOut.modelData, {
                out: longOut.modelData.out + "\n60%"
            });
            verify(flick.atYEnd);
        }

        function test_download_meter() {
            const line = findChild(download, "meterLine");
            verify(line && line.visible);
            compare(line.text, "23 % · 397.5M of 1.68G · 9.27M/s · 2:27 left");
            // done: the meter goes
            download.modelData = Object.assign({}, download.modelData, {
                state: "done",
                code: 0
            });
            verify(!line.visible);
            download.modelData = Object.assign({}, download.modelData, {
                state: "running"
            });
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

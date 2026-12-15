import QtQuick
import QtTest
import "../../qml/common"
import "../../qml/talk"

// Talk mode's sheet (qml/talk/TalkSheet.qml) in each state, on a stand-in of Talk.qml, in the Island's colours: its
// size as talk.mjs gives it, the review's Enter, Shift+Enter and Esc, the approval's guard on Enter, the read time held
// by the pointer. Run by qmltestrunner (talk.test.ts); the pictures land in test/qml/out/talk-<state>.png.
Item {
    id: root

    width: 720
    height: 300

    // DMS's fonts when they are installed: its type and the icons' font
    FontLoader {
        source: "file:///usr/share/quickshell/dms/DCommon/assets/fonts/google-sans-flex/GoogleSansFlex.ttf"
    }
    FontLoader {
        source: "file:///usr/share/quickshell/dms/DCommon/assets/fonts/material-design-icons/variablefont/MaterialSymbolsRounded[FILL,GRAD,opsz,wght].ttf"
    }

    QtObject {
        id: fakeClient
        property var levels: [0.05, 0.1, 0.3, 0.55, 0.8, 0.62, 0.4, 0.7, 0.95, 0.75, 0.5, 0.3, 0.45, 0.66, 0.88, 0.6, 0.35, 0.2, 0.4, 0.72, 0.9, 0.68, 0.5, 0.32, 0.15, 0.3, 0.55, 0.8, 0.6, 0.42, 0.25, 0.5, 0.7, 0.85, 0.58, 0.3, 0.12, 0.06, 0.4, 0.62]
        property var exchanges: [
            {
                "at": 1,
                "ask": "",
                "reply": "",
                "cmds": [
                    {
                        "id": "d",
                        "command": "curl -L -o ~/Downloads/proxmox-ve_9.3-1.iso https://enterprise.proxmox.com/iso/proxmox-ve_9.3-1.iso",
                        "why": "Download the ISO",
                        "kind": "shell",
                        "state": "running",
                        "auto": true,
                        "out": " 23  1.68G  23  397.5M    0     0  9.02M      0  0:03:11  0:00:44  0:02:27  9.27M"
                    }
                ]
            }
        ]
        property var asks: []
        property real askShownAt: 0
        property bool speaking: false
        function hush() {
        }
        function stopCmd(id) {
        }
    }
    QtObject {
        id: fakeTalk
        property string mode: "idle"
        property var client: fakeClient
        property real pressAt: Date.now() - 4200
        property real releaseAt: Date.now() - 100
        property string from: "idle"
        property string words: ""
        property string said: "télécharge l'ISO de Proxmox dans Téléchargements"
        property string reply: "C'est fait ! Rappel demain à 9 h : appeler maman. Je te le dirai même si tu es en réunion, promis."
        property var kind: null
        property string problem: "Discord is using it"
        property var calls: []
        function note(what) {
            calls = calls.concat([what]);
        }
        function send(text) {
            note("send:" + text);
            return true;
        }
        function cancel() {
            note("cancel");
        }
        function answer(yes, always) {
            note("answer:" + yes);
        }
        function openChat() {
            note("open");
        }
        function timedOut() {
            note("timeout");
        }
        function typeInstead() {
            note("type");
        }
    }

    // the Island grown into a sheet: its surface, near corners 26, far ones 34
    Rectangle {
        id: island
        x: Math.round((root.width - width) / 2)
        y: 4
        width: sheet.implicitWidth
        height: sheet.implicitHeight
        color: M3E.color.surfaceContainer
        topLeftRadius: 26
        topRightRadius: 26
        bottomLeftRadius: 34
        bottomRightRadius: 34
        TalkSheet {
            id: sheet
            anchors.fill: parent
            talk: fakeTalk
        }
    }

    TestCase {
        name: "Talk"
        when: windowShown

        function shot(name) {
            let saved = false;
            wait(400);
            island.grabToImage(r => {
                r.saveToFile(Qt.resolvedUrl("out/talk-" + name + ".png").toString().replace("file://", ""));
                saved = true;
            });
            tryVerify(() => saved, 3000);
        }
        function show(mode) {
            fakeTalk.mode = mode;
            fakeTalk.calls = [];
            wait(50);
        }

        function test_1_each_state_at_its_size() {
            const sizes = {
                "listening": [448, 92],
                "transcribing": [448, 92],
                "working": [600, 150],
                "voice": [264, 76],
                "reply": [600, 148],
                "silence": [448, 92],
                "waking": [448, 92],
                "micbusy": [448, 92]
            };
            for (const mode of Object.keys(sizes)) {
                show(mode);
                tryVerify(() => sheet.size[1] === sizes[mode][1], 1000, mode);
                compare([sheet.size[0], sheet.size[1]], sizes[mode], mode);
                // the Island is told the design's size 1.5x smaller
                compare([sheet.implicitWidth, sheet.implicitHeight], sizes[mode].map(v => Math.round(v * 2 / 3)), mode);
                // his mouth open as a sentence plays, for the wave
                if (mode === "voice")
                    findChild(sheet, "face").speak(Date.now(), [[0, "open", 1], [400, "mid", 0.6], [800, "open", 1], [1200, "wide", 0.8]], 10000, "happy");
                shot(mode);
            }
        }

        function test_1b_working_with_no_command_is_one_short_block() {
            const cmds = fakeClient.exchanges;
            fakeClient.exchanges = [
                {
                    "at": 1,
                    "ask": "",
                    "reply": "",
                    "cmds": []
                }
            ];
            show("working");
            compare([sheet.size[0], sheet.size[1]], [600, 92]);
            shot("working-wait");
            fakeClient.exchanges = cmds;
        }

        function test_2_review_enter_sends_shift_enter_a_new_line_esc_cancels() {
            fakeTalk.words = "rappelle-moi d'appeler maman de main à 9 h";
            show("review");
            compare([sheet.size[0], sheet.size[1]], [600, 124]);
            const field = findChild(sheet, "field");
            field.forceActiveFocus();
            shot("review");
            keyClick(Qt.Key_Return, Qt.ShiftModifier);
            compare(fakeTalk.calls, []);
            compare(field.lineCount, 2);
            tryVerify(() => sheet.size[1] === 148);
            keyClick(Qt.Key_Return);
            compare(fakeTalk.calls.length, 1);
            verify(fakeTalk.calls[0].startsWith("send:rappelle-moi"), fakeTalk.calls[0]);
            keyClick(Qt.Key_Escape);
            compare(fakeTalk.calls[1], "cancel");
        }

        function test_3_approval_enter_waits_400_ms() {
            fakeClient.asks = [
                {
                    "id": "1",
                    "why": "Free 12 GB: remove the old Flatpak runtimes nothing uses.",
                    "detail": "flatpak uninstall --unused -y && rm -rf ~/.cache/thumbnails"
                }
            ];
            fakeTalk.said = "fais de la place sur le disque";
            fakeClient.askShownAt = Date.now();
            show("approval");
            compare([sheet.size[0], sheet.size[1]], [640, 224]);
            sheet.forceActiveFocus();
            keyClick(Qt.Key_Return);
            compare(fakeTalk.calls, [], "Enter right away is the one that sent the message");
            wait(420);
            keyClick(Qt.Key_Return);
            compare(fakeTalk.calls, ["answer:true"]);
            shot("approval");
            fakeClient.asks = [];
        }

        function test_4_rich_and_the_read_time_held_by_the_pointer() {
            fakeTalk.said = "montre-moi mes disques";
            fakeTalk.kind = {
                "kind": "table",
                "icon": "table_chart",
                "title": "A table: 4 rows",
                "gist": "nvme0n1 is 91 % full"
            };
            show("rich");
            compare([sheet.size[0], sheet.size[1]], [600, 144]);
            shot("rich");
            fakeTalk.reply = "ok";
            show("reply");
            // 4 s for a short reply, from when the Island's morph settles
            verify(sheet.remain > 4300 && sheet.remain <= 4500, sheet.remain);
            mouseMove(sheet, 10, 10);
            wait(100);
            const held = sheet.remain;
            wait(300);
            compare(sheet.remain, held, "the pointer holds it");
            mouseMove(root, 2, root.height - 2);
            tryVerify(() => sheet.remain < held, 1000);
        }
    }
}

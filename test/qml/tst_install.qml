import QtQuick
import QtTest
import Quickshell
import "../../qml/common"
import "../../qml/install"
import "../../qml/chat"
import "../../qml/settings"
import "../../qml/install/install.mjs" as Install

// Settings › System › Dependencies, BMO's first run and the chat's offer (qml/install/) on stubs of DMS and Quickshell, with
// the states the daemon's real Installer made (install.test.ts writes them to out/install-states.json): what each
// click sends the daemon, and their pictures in out/install-*.png. Nothing reaches a daemon or the clipboard.
Item {
    id: root

    width: 960
    height: 2400

    property var fakes: ({})

    function load() {
        const x = new XMLHttpRequest();
        x.open("GET", Qt.resolvedUrl("out/install-states.json"), false);
        x.send();
        fakes = JSON.parse(x.responseText);
    }
    // a state with its first run's answers changed, a row's status, a job going on
    function withSetup(st, o) {
        return Object.assign({}, st, {
            "setup": Object.assign({}, st.setup, o)
        });
    }
    function withRows(st, o) {
        return Object.assign({}, st, {
            "rows": st.rows.map(r => o[r.id] ? Object.assign({}, r, o[r.id]) : r)
        });
    }
    function running(st, id, title, pct, i, n) {
        const rows = {};
        rows[id] = {
            "status": "running",
            "pct": pct
        };
        return Object.assign(withRows(st, rows), {
            "run": {
                "id": id,
                "title": title,
                "i": i,
                "n": n,
                "phase": "Downloading",
                "pct": pct,
                "sys": false
            },
            "log": ["$ pkexec dnf install -y playerctl ffmpeg-free cups-client", "Complete!", "· " + title + ": started"]
        });
    }

    // Settings › System in BMO's window, on its own store and a stub of DMS's plugin service
    QtObject {
        id: service
        property var data: ({})
        signal pluginDataChanged(string pluginId)
        function loadPluginData(id, key, fallback) {
            return key in data ? data[key] : fallback;
        }
        function savePluginData(id, key, value) {
            const d = Object.assign({}, data);
            d[key] = value;
            data = d;
            pluginDataChanged(id);
        }
    }
    Store {
        id: prefs
        pluginService: service
    }
    SettingsPage {
        id: settings
        visible: false
        width: 960
        height: 640
        store: prefs
    }

    // the settings page, about as wide as DMS's settings window gives it
    Rectangle {
        id: pageBox
        width: 720
        height: page.implicitHeight + 48
        // the settings page's own background
        color: M3E.color.surfaceContainer
        Dependencies {
            id: page
            x: 24
            y: 24
            width: 672
            link: pageLink
        }
    }
    InstallLink {
        id: pageLink
    }

    // the chat's sheet: BMO, his screen or his first run, the offer, the composer
    Rectangle {
        id: sheet
        width: 720
        height: 528
        visible: false
        color: "#18120c"
        FaceBox {
            id: box
            x: 6
            y: 6
            width: 262
            height: composer.y - y - 4
        }
        Rectangle {
            x: 282
            y: 64
            width: 416
            height: 120
            radius: 14
            color: "#21322a"
            visible: !guide.shows
            Text {
                x: 14
                y: 12
                text: "❯ BMO\nVolume is at 30 now."
                color: "#b9f5cf"
                font.pixelSize: 20
            }
        }
        RunMini {
            x: box.x + 12
            width: box.width - 24
            y: box.y + box.height - height - 8
            link: chatLink
        }
        Setup {
            id: guide
            x: 282
            y: 14
            width: 416
            height: composer.y - y - 12
            visible: shows
            link: chatLink
        }
        ChatOffer {
            id: offer
            x: 282
            width: 416
            y: composer.y - height - 12
            visible: !!chatLink.offer && !guide.shows
            link: chatLink
        }
        FinishChip {
            id: chip
            x: 282
            y: composer.y - height - 10
            visible: wanted && !chatLink.offer && !guide.shows
            link: chatLink
        }
        // as tall as the real one: the field, its tools, and the strip under it
        Rectangle {
            id: composer
            x: 22
            width: 676
            height: 96
            y: sheet.height - 44 - height
            radius: 26
            color: "#272019"
            border.color: "#5c5044"
            Text {
                x: 18
                anchors.verticalCenter: parent.verticalCenter
                text: "Write to BMO…"
                color: "#d4c4b5"
                font.pixelSize: 15
            }
        }
    }
    InstallLink {
        id: chatLink
    }

    TestCase {
        name: "Install"
        when: windowShown

        function initTestCase() {
            root.load();
        }
        function init() {
            Object(Quickshell).written = [];
        }
        // what went to the daemon (the installer's messages only)
        function sent() {
            return Object(Quickshell).written.filter(m => m.type === "install");
        }
        function last() {
            return sent()[sent().length - 1];
        }
        function find(item, test) {
            if (!item)
                return null;
            if (test(item))
                return item;
            for (const c of item.children ?? []) {
                const f = find(c, test);
                if (f)
                    return f;
            }
            return null;
        }
        // a shown button by its words (or its icon), under within (the whole test by default)
        function button(label, within) {
            const b = find(within ?? root, i => i.visible && "variant" in i && (i.label === label || i.icon === label && i.label === ""));
            verify(b, "no button " + label);
            return b;
        }
        // after a wait: what a click shows is laid out at the next frame
        function click(label, within) {
            wait(50);
            mouseClick(button(label, within));
        }
        function rowOf(id) {
            return find(page, i => i.visible && "row" in i && "installAsked" in i && "confirming" in i && i.row?.id === id);
        }
        function shot(item, name) {
            wait(650);
            grabImage(item).save(Qt.resolvedUrl("out/install-" + name + ".png").toString().replace(/^file:\/\//, ""));
        }
        function showPage(st) {
            sheet.visible = false;
            pageBox.visible = true;
            page.planShown = false;
            pageLink.plan = null;
            pageLink.install = st;
        }
        function showSheet(st) {
            pageBox.visible = false;
            sheet.visible = true;
            chatLink.offer = null;
            chatLink.install = st;
        }

        function test_1_install_all_shows_the_plan_then_runs_it() {
            showPage(root.fakes.half);
            shot(pageBox, "page-half");
            click("Install all (2)");
            compare(last().action, "plan");
            compare(last().ids.slice().sort(), ["cups", "engine", "ffmpeg", "playerctl"]);
            verify(last().force, "several things: the plan shows");
            pageLink.handle(JSON.stringify({
                "type": "installPlan",
                "plan": root.fakes.planHalf
            }));
            verify(page.planShown);
            shot(pageBox, "page-plan");
            click("Install · asks your password");
            compare(last().action, "start");
            compare(last().ids, root.fakes.planHalf.ids);
            verify(!page.planShown);
        }
        function test_2_one_small_item_starts_at_once() {
            showPage(root.fakes.half);
            click("Install", rowOf("engine"));
            compare(last().action, "plan");
            compare(last().ids, ["engine"]);
            verify(!last().force);
            pageLink.handle(JSON.stringify({
                "type": "installPlan",
                "plan": root.fakes.planEngine
            }));
            compare(last().action, "start", "nothing to say: no plan shown");
            compare(last().ids, ["engine"]);
            verify(!page.planShown);
        }
        function test_3_the_states_in_pictures() {
            showPage(root.fakes.fresh);
            shot(pageBox, "page-fresh");
            mouseClick(find(page, i => i.visible && "warn" in i && "clicked" in i && i.text.indexOf(" free") > 0));
            verify(page.foundShown, "a chip says what it changes");
            shot(pageBox, "page-found");
            click("OK");
            verify(!page.foundShown);
            showPage(root.running(root.fakes.half, "engine", "llama.cpp", 42, 2, 2));
            shot(pageBox, "page-running");
            click("Details");
            shot(pageBox, "page-running-details");
            click("Hide details");
            showPage(root.fakes.build);
            shot(pageBox, "page-build-net");
            showPage(root.fakes.nix);
            shot(pageBox, "page-nix");
            showPage(root.fakes.laptop);
            pageLink.handle(JSON.stringify({
                "type": "installPlan",
                "plan": root.fakes.planLaptop
            }));
            shot(pageBox, "page-laptop-plan");
            click("When I plug in");
            compare(last().action, "schedule");
            showPage(root.fakes.offline);
            shot(pageBox, "page-offline");
            verify(!find(page, i => i.visible && "variant" in i && String(i.label).startsWith("Install all (")).enabled, "offline: nothing can install");
            showPage(root.fakes.ready);
            shot(pageBox, "page-ready");
        }
        function test_4_a_package_not_found() {
            showPage(root.fakes.pkg);
            shot(pageBox, "page-pkg");
            click("Install the 2 others");
            compare(last().action, "retry");
            verify(last().others);
            click("Copy the command");
            compare(Object(Quickshell).clipboardText, root.fakes.pkg.sysErr.cmd);
            click("Dismiss");
            verify(!find(page, i => i.visible && "acted" in i && i.title.indexOf("does not know") >= 0));
        }
        function test_5_remove_says_what_it_does_first() {
            showPage(Object.assign({}, root.fakes.ready, {
                "disk": {
                    "voice": 11210,
                    "dictation": 990,
                    "engine": 870,
                    "models": 4200,
                    "other": 48,
                    "partial": 232
                }
            }));
            verify(!rowOf("expressive"), "a ready card folds");
            click("expand_more", find(page, i => "cap" in i && i.cap.id === "voice"));
            // the card grows on a spring: a click while it moves would miss
            wait(700);
            const r = rowOf("expressive");
            click("more_vert", r);
            tryVerify(() => r.menu, 1000, "the menu opens");
            click("Remove · frees 13 GB", r);
            shot(pageBox, "page-remove");
            compare(sent().filter(m => m.action === "remove").length, 0, "nothing before the second click");
            wait(50);
            mouseClick(find(r, i => i.visible && "variant" in i && i.variant === "filled" && i.label === "Remove"));
            compare(last().action, "remove");
            compare(last().ids, ["expressive"]);
            click("Remove everything BMO downloaded");
            shot(pageBox, "page-remove-all");
            click("Remove everything");
            compare(last().action, "removeAll");
        }
        // in DMS's own window the section gets about 440 px, 290 at its narrowest
        function test_5b_narrow_pages() {
            for (const w of [440, 290]) {
                showPage(root.fakes.half);
                pageBox.width = w + 48;
                page.width = w;
                shot(pageBox, "page-narrow-" + w);
                showPage(root.fakes.pkg);
                shot(pageBox, "page-narrow-pkg-" + w);
            }
            pageBox.width = 720;
            page.width = 672;
        }
        function test_6_the_first_run_step_by_step() {
            const fresh = root.fakes.fresh;
            showSheet(fresh);
            verify(guide.shows, "a PC without his voice or ears sees it");
            shot(sheet, "setup-hello");
            click("Let's go");
            compare(last().setup, {
                "state": "on",
                "step": "voice"
            });
            let st = root.withSetup(fresh, last().setup);
            chatLink.install = st;
            shot(sheet, "setup-voice");
            click("Install · 74 MB");
            compare(sent().slice(-2).map(m => m.action), ["start", "setup"]);
            compare(sent().slice(-2)[0].ids, ["piper"], "the voice starts now: no password");
            compare(last().setup.voice, "light");
            st = root.running(root.withSetup(st, last().setup), "piper", "Light voice", 35, 1, 1);
            chatLink.install = st;
            shot(sheet, "setup-dictation");
            click("Install");
            compare(sent().slice(-2)[0].ids, ["wmodel"], "the model now, whisper's build tools at the end");
            compare(last().setup.dictation, "yes");
            st = root.withSetup(st, last().setup);
            chatLink.install = st;
            shot(sheet, "setup-brain");
            verify(button("Use Claude").enabled, "the claude command is here: Claude is picked");
            mouseClick(find(guide, i => i.visible && "picked" in i && i.modelData?.id === "key"));
            verify(button("Open Settings › Brain").visible, "a key is pasted in Settings › Brain");
            mouseClick(find(guide, i => i.visible && "picked" in i && i.modelData?.id === "claude"));
            click("Use Claude");
            compare(last().setup.brain, "claude");
            compare(last().setup.step, "local");
            st = root.withSetup(st, last().setup);
            chatLink.install = st;
            shot(sheet, "setup-local");
            click("Not now");
            compare(last().setup.local, "no");
            st = root.withSetup(st, last().setup);
            chatLink.install = st;
            compare(last().action, "plan", "the list asks what Finish will run");
            chatLink.handle(JSON.stringify({
                "type": "installPlan",
                "plan": root.fakes.planList
            }));
            shot(sheet, "setup-list");
            click("Finish · asks your password");
            const start = sent().slice(-2)[0];
            compare(start.action, "start");
            compare(start.ids, ["whisper", "wmodel", "playerctl", "ffmpeg", "cups"], "not the voice: it installs already");
            compare(last().setup.state, "done");
            chatLink.install = root.withSetup(st, last().setup);
            verify(guide.shows, "Open the chat closes it");
            shot(sheet, "setup-done");
            click("Open the chat");
            verify(!guide.shows);
        }
        function test_7_skipped_leaves_the_chip() {
            showSheet(root.withSetup(root.fakes.fresh, {
                "state": "on",
                "step": "voice"
            }));
            click("Skip setup");
            compare(last().setup, {
                "state": "skipped"
            });
            chatLink.install = root.withSetup(root.fakes.fresh, last().setup);
            verify(!guide.shows);
            verify(chip.visible);
            shot(sheet, "chat-chip");
            mouseClick(find(chip, i => "cursorShape" in i));
            compare(last().setup, {
                "state": "on",
                "step": "voice"
            });
            click("close", chip);
            compare(last().setup, {
                "hidden": true
            });
        }
        function test_8_the_chat_offer() {
            showSheet(root.withSetup(root.fakes.fresh, {
                "state": "done"
            }));
            chatLink.handle(JSON.stringify(root.fakes.offer));
            verify(offer.visible);
            shot(sheet, "offer");
            click("Install…");
            compare(sent().length, 0, "the command shows first");
            shot(sheet, "offer-asked");
            click("Install · asks your password");
            compare(last().action, "start");
            compare(last().ids, root.fakes.offer.plan.ids);
            chatLink.install = root.running(chatLink.install, "wmodel", "Hearing model", 61, 3, 3);
            shot(sheet, "offer-run");
            chatLink.install = root.withRows(root.withSetup(root.fakes.fresh, {
                "state": "done"
            }), {
                "build": {
                    "status": "ok"
                },
                "whisper": {
                    "status": "ok"
                },
                "wmodel": {
                    "status": "ok"
                }
            });
            shot(sheet, "offer-done");
            click("OK");
            verify(!offer.visible);
            chatLink.handle(JSON.stringify(root.fakes.offer));
            click("Not now");
            compare(last(), {
                "type": "install",
                "action": "offer",
                "feature": "dictation",
                "answer": "later"
            });
            verify(!chatLink.offer);
            chatLink.handle(JSON.stringify(root.fakes.offer));
            click("Do not ask again");
            compare(last().answer, "never");
        }

        // Settings › System: Dependencies is its first group, with the daemon's last state at once; install, whisper
        // or voice find its cards, and Enter opens System on the card, lit
        function test_9_in_settings_system() {
            pageBox.visible = false;
            sheet.visible = false;
            settings.visible = true;
            Install.remember(root.fakes.half);
            settings.open("system");
            wait(300);
            const deps = find(settings, i => i.visible && i.sysAct !== undefined);
            verify(deps, "Dependencies in System");
            compare(deps.rows.length, root.fakes.half.rows.length);
            shot(settings, "settings-system");
            settings.open("general");
            for (const words of ["install", "whisper", "voice"]) {
                settings.find(words);
                verify(settings.grouped.counts.system > 0, words);
            }
            settings.find("install whisper");
            shot(settings, "settings-search");
            keyClick(Qt.Key_Return);
            tryCompare(settings, "section", "system");
            tryVerify(() => find(settings, i => i.settingKey === "depDictation" && i.light !== undefined));
            wait(150);
            grabImage(settings).save(Qt.resolvedUrl("out/install-settings-lit.png").toString().replace(/^file:\/\//, ""));
            settings.compact = true;
            settings.width = 720;
            settings.height = 528;
            settings.open("system");
            shot(settings, "settings-system-island");
            settings.visible = false;
        }
    }
}

import QtQuick
import QtTest
import "../../qml/common"
import "../../qml/settings"

// DMS's page for heyBMO (qml/settings/Settings.qml) next to BMO's own settings page, on one plugin service as in the
// shell: the same seven sections in the rail's order, a change on either shows on the other, the source's link at the
// foot (run by qmltestrunner from settings.test.ts; pictures in test/qml/out). Brain, Local AI and Permissions are
// still DMS's own widgets, which the stubs do not have: only their titles show here.
Item {
    id: root

    width: 720 + 960
    height: 640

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
    Flickable {
        id: scroller
        width: 720
        height: parent.height
        contentHeight: dms.height
        clip: true
        // DMS's settings window behind the page
        Rectangle {
            width: 720
            height: Math.max(dms.height, scroller.height)
            color: M3E.color.surfaceContainer
        }
        Settings {
            id: dms
            width: 720
            pluginService: service
        }
    }
    Store {
        id: prefs
        pluginService: service
    }
    SettingsPage {
        id: wide
        x: 720
        width: 960
        height: 640
        store: prefs
    }

    function find(item, test) {
        if (test(item))
            return item;
        for (const c of item.children) {
            const f = find(c, test);
            if (f)
                return f;
        }
        return null;
    }
    function all(item, test, out) {
        if (test(item))
            out.push(item);
        for (const c of item.children)
            all(c, test, out);
        return out;
    }
    function row(page, key) {
        return find(page, i => i.settingKey === key && i.light !== undefined);
    }

    TestCase {
        name: "DmsPage"
        when: windowShown

        function shot(item, name) {
            item.grabToImage(r => r.saveToFile(Qt.resolvedUrl("out/settings-" + name + ".png").toString().replace("file://", "")));
            wait(80);
        }

        function test_1_the_seven_sections_in_the_rails_order() {
            const heads = root.all(dms, i => i.sectionId !== undefined, []);
            heads.sort((a, b) => a.mapToItem(dms, 0, 0).y - b.mapToItem(dms, 0, 0).y);
            compare(heads.map(h => h.sectionId), ["general", "appearance", "voice", "brain", "local", "permissions", "system"]);
            // every row of General, Appearance and Voice is there, as on the page
            for (const key of ["chatLang", "shortcut", "history", "motion", "danceMusic", "thinkDance", "islandFace", "winterOutfit", "voice", "voiceEngine", "expressiveVoice", "voiceLang", "conversation", "dictWords"])
                verify(root.row(dms, key), key);
            // the DMS link is not on DMS's own page
            verify(!root.find(dms, i => i.label === "DMS page" && i.visible));
            shot(dms, "dms-top");
        }

        function test_2_a_change_on_either_page_shows_on_the_other() {
            mouseClick(root.find(root.row(dms, "chatLang"), i => i.text === "English"));
            compare(service.data.chatLang, "en");
            compare(root.find(root.row(wide, "chatLang"), i => i.options !== undefined).value, "en");
            wide.open("appearance");
            wait(200);
            mouseClick(root.find(root.row(wide, "thinkDance"), i => i.text === "New dance"));
            compare(service.data.thinkDance, "new");
            compare(root.find(root.row(dms, "thinkDance"), i => i.options !== undefined).value, "new");
            // DMS's page scrolls to it, then a click there
            scroller.contentY = root.row(dms, "thinkDance").mapToItem(dms, 0, 0).y - 100;
            wait(50);
            mouseClick(root.find(root.row(dms, "thinkDance"), i => i.text === "Current dance"));
            compare(root.find(root.row(wide, "thinkDance"), i => i.options !== undefined).value, "busy");
        }

        function test_3_links_and_clear_history() {
            scroller.contentY = 0;
            wait(50);
            // General's link to the dictation target scrolls DMS's page there and lights it
            mouseClick(root.find(root.row(dms, "dictTargetLink"), i => i.label === "Voice"));
            const target = root.row(dms, "dictTarget");
            tryVerify(() => root.find(target, i => i.color !== undefined && i.opacity > 0.5 && i.color.toString() === "#495731") !== null, 1000, "the row lights");
            // Clear history asks first, in DMS's dialog
            mouseClick(root.find(root.row(dms, "history"), i => i.label === "Clear history"));
            const modal = root.find(dms, i => i.options !== undefined && i.showWithOptions !== undefined);
            compare(modal.options.title, "Clear history?");
            compare(modal.options.danger, true);
        }

        function test_4_the_source_at_the_foot() {
            const link = root.find(dms, i => i.label === "github.com/lung595/heyBMO");
            verify(link);
            const system = root.find(dms, i => i.dmsLink !== undefined);
            verify(link.mapToItem(dms, 0, 0).y > system.mapToItem(dms, 0, 0).y + system.height, "under the last section");
            verify(dms.height - link.mapToItem(dms, 0, 0).y < 60, "at the very foot");
            // on BMO's page it stays at the pane's foot whatever the scroll
            const foot = root.find(wide, i => i.label === "github.com/lung595/heyBMO");
            const y0 = foot.mapToItem(wide, 0, 0).y;
            const f = root.find(wide, i => i.contentY !== undefined && i.contentHeight !== undefined);
            f.contentY = 300;
            wait(50);
            compare(foot.mapToItem(wide, 0, 0).y, y0);
            verify(y0 > wide.height - 48);
            scroller.contentY = scroller.contentHeight - scroller.height;
            wait(100);
            shot(scroller, "dms-foot");
        }
    }
}

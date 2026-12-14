import QtQuick

// Loads the plugin's Store (its URL after `--`) on a fake plugin service that still holds the old Sounds
// setting, reloads it as a settings change would, and prints what it read (store.test.ts); then saves what the
// chat's /lang and /voice ask, a wrong value too, and prints what was saved.
Window {
    id: probe

    readonly property var args: Qt.application.arguments
    // the Store, untyped: it is loaded by URL
    property var store: null

    QtObject {
        id: service
        property var data: ({
                "fartSound": true,
                "motion": "spiderverse"
            })
        signal pluginDataChanged(string id)
        function loadPluginData(id, key, fallback) {
            return key in data ? data[key] : fallback;
        }
        // as DMS does: a save tells the plugin its data changed
        function savePluginData(id, key, value) {
            data[key] = value;
            pluginDataChanged(id);
        }
    }

    Loader {
        id: loader
        source: probe.args[probe.args.length - 1]
        onLoaded: {
            probe.store = item;
            probe.store.pluginService = service;
            service.pluginDataChanged("heybmo");
            console.info("STORE " + JSON.stringify({
                "motion": probe.store.motion,
                "comic": probe.store.comic,
                "voice": probe.store.voice,
                "fartSound": "fartSound" in probe.store
            }));
            probe.store.setChatLang("en");
            probe.store.setChatLang("de");
            probe.store.setVoice("always");
            probe.store.setVoice("loud");
            console.info("SAVED " + JSON.stringify({
                "chatLang": service.data.chatLang,
                "voice": service.data.voice
            }));
            // the speaker button: off, then back to Always, after a restart (the store read again) too
            probe.store.toggleVoice();
            const off = service.data.voice;
            service.pluginDataChanged("heybmo");
            probe.store.toggleVoice();
            console.info("TOGGLE " + JSON.stringify({
                "off": off,
                "back": service.data.voice
            }));
            Qt.callLater(Qt.quit);
        }
    }
}

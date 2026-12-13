import QtQuick
import Quickshell
import Quickshell.Io
import "face/sweater.mjs" as Sweater

// BMO's winter sweater (face/sweater.mjs's wardrobe): whether he wears it now, and the scene due at his next
// appearance, from Settings › Appearance › Winter outfit, the date and what winter.json in his folder remembers (that
// he put it on this winter; it holds no conversation, so /clear keeps it). The date is read again every minute, so
// December 1 and March 1 come while he runs.
Item {
    id: wardrobe

    // Settings › Appearance › Winter outfit
    property bool setting: true
    property var today: new Date()
    // what winter.json holds ({on, winter}), null before his first winter
    property var kept: null
    property bool loaded: false
    readonly property var now: Sweater.wardrobe(kept, today, setting)
    // worn at rest, and the scene due at his next appearance ("sweater", "sweaterOff" or "")
    readonly property bool wear: now.wear
    readonly property string due: now.scene

    // the due scene starts (the chat, the settings page's BMO): remembered, so it plays once
    function played() {
        remember(now.after);
    }
    function remember(s) {
        if (!loaded || JSON.stringify(s) === JSON.stringify(kept))
            return;
        kept = s;
        file.setText(JSON.stringify(s) + "\n");
    }
    // the setting turned off: remembered at once, so turning it back on puts it on again
    function settle() {
        if (!now.scene)
            remember(now.after);
    }
    onNowChanged: settle()

    visible: false

    FileView {
        id: file
        path: (Quickshell.env("XDG_DATA_HOME") || Quickshell.env("HOME") + "/.local/share") + "/heybmo/winter.json"
        blockLoading: true
        printErrors: false
        atomicWrites: true
    }
    Component.onCompleted: {
        try {
            kept = JSON.parse(file.text());
        } catch (e) {
            kept = null;
        }
        loaded = true;
        settle();
    }
    Timer {
        interval: 60000
        running: true
        repeat: true
        onTriggered: {
            const d = new Date();
            if (d.toDateString() !== wardrobe.today.toDateString())
                wardrobe.today = d;
        }
    }
}

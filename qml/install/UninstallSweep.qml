import QtQuick
import Quickshell
import Quickshell.Io
import "sweep.mjs" as Sweep

// Deleting heyBMO's folder leaves nothing big behind (like browserGlass's UninstallSweep): DMS removes the folder,
// then unloads the plugin; as it goes, this checks whether plugin.json is still there. Disabling the plugin, a
// restart or quitting the shell keep the folder, so nothing happens then. The command (sweep.mjs) starts detached,
// so it outlives the plugin, waits a grace period and checks again (an update puts the folder back), then stops the
// daemon and removes what the installer downloaded. At rest it costs one string.
Item {
    id: sweep

    // read while the folder is there
    property string pluginDir: ""

    visible: false

    FileView {
        id: manifest
        blockLoading: true
        printErrors: false
    }
    // a cheap first look; the command looks again, for real, after its grace
    function present() {
        if (!pluginDir)
            return true;
        manifest.path = pluginDir + "/plugin.json";
        manifest.reload();
        return manifest.text() !== "";
    }

    Component.onCompleted: pluginDir = decodeURIComponent(Qt.resolvedUrl("../..").toString().replace(/^file:\/\//, "")).replace(/\/+$/, "")
    Component.onDestruction: {
        if (!present())
            Quickshell.execDetached(Sweep.sweepArgv(pluginDir));
    }
}

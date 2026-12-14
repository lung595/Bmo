import QtQuick

// Draws replies with tables, bar charts and gauges on BMO's green screen, headless, and saves each as a PNG
// (blocks.test.ts): bars with 1, 3 and 9 items, long labels, zeros, ties; gauges from 0 to 100 %; a table with
// long cells; a narrow screen; blocks cut mid-stream or malformed; "fi" with no ligature. Arguments after `--`:
// ReplyBody's URL and the folder the PNGs go to.
Window {
    id: probe

    readonly property var args: Qt.application.arguments
    readonly property string outDir: args[args.length - 1]
    readonly property string bars3: "Here is who eats the RAM:\n```bars\n# RAM\nfirefox: 1.9 GB\nniri: 1241 MB\nqs: 926 MB\n```\nFirefox is the hungriest!"
    readonly property string gauges: "```gauge\n# Health\nBattery: 0 %\nVolume: 50%\nDisk /: 455/500 GB\nRAM: 32/32 GiB\n```"
    readonly property string table: "Services:\n| Service | State | What it does |\n|---|---|---|\n| `NetworkManager.service` | running | Network connection manager for wired and wireless links |\n| bluetooth | dead | Bluetooth service |\n| `pipewire-pulse` | running | PipeWire PulseAudio |"
    readonly property var cases: [
        {
            "name": "bars-1",
            "reply": "Only one big eater:\n```bars\nniri: 1241 MB\n```"
        },
        {
            "name": "bars-3",
            "reply": probe.bars3
        },
        {
            "name": "bars-9-long",
            "reply": "```bars\n# Top RAM, biggest first\nVisual Studio Code Helper (Renderer): 2.1 GB\nfirefox: 1.9 GB\norg.gnome.Nautilus.SearchProvider: 1241 MB\nqs: 926 MB\nopencode: 434 MB\npipewire: 120 MB\nniri: 96 MB\nwireplumber: 40 MB\nnot-shown: 10 MB\n```"
        },
        {
            "name": "bars-zero-equal",
            "reply": "```bars\n# Zeros\nsteam: 300 MB\ndiscord: 0 MB\nspotify: 0 MB\n```\n```bars\n# Ties\ncpu0: 50%\ncpu1: 50%\ncpu2: 50%\n```\n```bars\n# All zero\na: 0\nb: 0\n```"
        },
        {
            "name": "gauges",
            "reply": probe.gauges + "\nDisk / is almost full!"
        },
        {
            "name": "table-long",
            "reply": probe.table
        },
        {
            "name": "narrow",
            "width": 240,
            "reply": probe.bars3 + "\n" + probe.gauges + "\n" + probe.table
        },
        {
            "name": "stream-cut",
            "streaming": true,
            "reply": "Let me look...\n```bars\n# RAM\nfirefox: 1.9 GB\nniri: 12"
        },
        {
            "name": "stream-fence",
            "streaming": true,
            "reply": "Let me look...\n```ba"
        },
        {
            "name": "stream-table",
            "streaming": true,
            "reply": "Services:\n| Service | State |\n|---|---|\n| niri | runn"
        },
        {
            "name": "malformed",
            "reply": "```bars\n# Oops\nlots of stuff\nno numbers here\n```\n```gauge\nCPU: 65 °C\nDisk /: 120/500 GB\n```\nRun `df -h` to see more."
        },
        {
            "name": "ligatures",
            "reply": "Tu es fier de firefox ? Le fichier est prêt, profile-le.\n```bars\n# firefox\nfirefox: 1.9 GB\nfichier: 120 MB\n```\n| Fichier | Taille |\n|---|---|\n| fichier.txt | 12 Ko |\n| firefox.desktop | 1 Ko |\nIl est fier."
        },
        {
            "name": "reply-fr",
            "reply": "Voilà ce qui mange ta RAM :\n```bars\n# RAM\nfirefox: 1.9 Go\nniri: 1241 Mo\nqs: 926 Mo\nopencode: 434 Mo\n```\nFirefox est le plus gourmand ! `free -h` en dit plus."
        }
    ]
    property var body: null
    property int at: 0

    width: 640
    height: 1400
    visible: true
    color: "#000000"

    FontLoader {
        id: vt323
        source: "../../assets/fonts/VT323-Regular.ttf"
    }
    Rectangle {
        id: screen
        width: (probe.cases[probe.at].width ?? 380) + 36
        height: (probe.body ? probe.body.height : 0) + 36
        radius: 10
        color: "#21322a"
    }
    // the texts in VT323 that still draw its "fi" ligature
    function ligatures(item) {
        let n = (item instanceof Text || item instanceof TextEdit) && item.font.family === vt323.name && item.font.features.liga !== 0 ? 1 : 0;
        for (const c of item.children)
            n += ligatures(c);
        return n;
    }
    function shoot() {
        const c = cases[at];
        body.width = c.width ?? 380;
        body.streaming = !!c.streaming;
        body.reply = c.reply;
        snap.restart();
    }
    Timer {
        id: snap
        interval: 60
        onTriggered: screen.grabToImage(r => {
            const c = probe.cases[probe.at];
            r.saveToFile(probe.outDir + "/" + c.name + ".png");
            console.info("BLOCK " + JSON.stringify({
                "name": c.name,
                "height": probe.body.height,
                "parts": probe.body.parts.map(p => p.kind),
                "ligatures": probe.ligatures(probe.body)
            }));
            if (probe.at + 1 < probe.cases.length) {
                probe.at++;
                probe.shoot();
            } else
                Qt.quit();
        })
    }
    Component.onCompleted: {
        const comp = Qt.createComponent(args[args.length - 2]);
        if (comp.status !== Component.Ready) {
            console.error(comp.errorString());
            Qt.exit(1);
            return;
        }
        body = comp.createObject(screen, {
            "x": 18,
            "y": 18,
            "fontFamily": vt323.name
        });
        shoot();
    }
}

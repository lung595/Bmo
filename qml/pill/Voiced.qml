import QtQuick
import "pill.mjs" as Pill

// Whether his pill shows in the closed Island: he speaks, or did a moment ago (pill.mjs voiceHolds), read from
// Presence's line (voiced). quietAt: when his voice last ended
Item {
    id: voice

    // Presence: his voice heard on the daemon's line
    property var presence: null
    property bool voiced: false
    property real quietAt: 0

    visible: false

    function hold() {
        const speaking = presence?.speaking === true;
        voiced = Pill.voiceHolds(speaking, Date.now() - quietAt, presence?.thinking === true);
    }
    Connections {
        target: voice.presence
        ignoreUnknownSignals: true
        function onSpeakingChanged() {
            if (!voice.presence.speaking)
                voice.quietAt = Date.now();
            voice.hold();
        }
        function onThinkingChanged() {
            voice.hold();
        }
    }
    // the pill's quiet and linger, read again only while they run
    Timer {
        interval: 250
        repeat: true
        running: voice.voiced && voice.presence?.speaking !== true
        onTriggered: voice.hold()
    }
}

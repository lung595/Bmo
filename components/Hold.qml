import QtQuick

// The user always wins, for one control of a live card. While the user holds it (pressed, or up to 2 s after
// letting go), a change from anywhere else (Bmo, another app) is undone: their value is put back (apply) and
// kept(key, value) tells the daemon, which tells the tool that tried.
QtObject {
    id: hold

    property string key
    // the live value, bound to the service
    property var value
    property bool pressed: false
    signal apply(var v)
    signal kept(string key, var v)

    property var mine
    property real until: 0
    // the values the user just set: the service catching up with them is no change from elsewhere
    property var recent: []

    // the user sets the control
    function set(v) {
        mine = v;
        until = Date.now() + 2000;
        recent = recent.slice(-9).concat([v]);
        apply(v);
    }
    onPressedChanged: if (!pressed)
        until = Date.now() + 2000
    onValueChanged: {
        if (mine === undefined || value === mine || recent.includes(value) || !(pressed || Date.now() < until))
            return;
        // after this change has settled, so the service sees the user's value last
        Qt.callLater(() => {
            apply(mine);
            kept(key, mine);
        });
    }
}

import QtQuick

// One of BMO's faces in the bar or the Island: MiniFace showing the plugin's Presence and Settings › BMO in the
// bar, his hover counted, a click and the pick-up handed to the plugin. origin: the window's top left on its
// screen, so a drop lands where the pointer is.
MiniFace {
    id: bmo

    // the plugin (Plugin.qml): its presence, its settings, what a click and a drop do; null while DMS starts it
    property var plugin: null
    property var screen: null
    property point origin: Qt.point(0, 0)
    // false while nobody can see him (the bar hidden, the screen locked or off)
    property bool shown: true
    readonly property var presence: plugin?.presence ?? null
    // the presence this face is one of (its faces), and whether the pointer counted in it
    property var registered: null
    property bool counted: false

    face: held ? "wow" : presence?.shownFace ?? "idle"
    sign: presence?.sign ?? ""
    dots: presence?.dots ?? 3
    lit: (presence?.lit ?? true) || held
    asleep: presence?.asleep ?? false
    style: plugin?.store.miniStyle ?? "smooth"
    comic: plugin?.store.comic ?? false
    running: shown && visible

    // the pointer on him counts once, until it leaves or he goes
    function count(on) {
        if (!presence || on === counted)
            return;
        counted = on;
        presence.hovers += on ? 1 : -1;
    }
    onHoveredChanged: {
        if (hovered && presence && !presence.lit)
            play("wake");
        count(hovered);
    }
    function register() {
        if (registered === presence)
            return;
        if (registered)
            registered.faces = registered.faces.filter(f => f !== bmo);
        registered = presence;
        if (presence)
            presence.faces = presence.faces.concat([bmo]);
    }
    onPresenceChanged: register()
    Component.onCompleted: register()
    Component.onDestruction: {
        count(false);
        if (registered)
            registered.faces = registered.faces.filter(f => f !== bmo);
    }
    Connections {
        target: bmo.presence
        function onMoveSeqChanged() {
            bmo.play(bmo.presence.move);
        }
    }

    onClicked: plugin?.openFromMini()
    onPickedUp: plugin?.pickUp(bmo)
    onDragged: at => plugin?.pickMove(bmo, origin.x + at.x, origin.y + at.y)
    onDropped: at => plugin?.pickDrop(bmo, origin.x + at.x, origin.y + at.y)
    onBroughtBack: plugin?.pickBack()
}

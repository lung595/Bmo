import QtQuick
import Quickshell.Services.Mpris
import qs.Services
import "media.mjs" as Media

// The music, while BMO shows: the player DMS's media widget follows (MprisController), read from its events
// alone (no polling, nothing heard to know that something plays). A song: he dances on its beat (the tempo
// from the daemon: cached, or heard once on AC; else 110), its cover on his screen a moment. A video: he sits
// and watches it on his screen while it plays (paused, he stands up). Nothing here runs while active is false:
// the player is not even looked at.
Item {
    id: music

    // BMO shows (the Island open or his window) and Settings › Dance to music is on
    property bool active: false
    // he may listen to a new song to learn its tempo (on AC)
    property bool mayListen: false
    // the chat's Client (the daemon) and the face
    property var client: null
    property var face: null

    readonly property MprisPlayer player: active ? MprisController.activePlayer : null
    readonly property bool playing: !!player && player.isPlaying
    readonly property string artUrl: player?.trackArtUrl ?? ""
    readonly property var meta: player ? {
        "identity": player.identity,
        "desktopEntry": player.desktopEntry,
        "dbusName": player.dbusName,
        "url": String(player.metadata["xesam:url"] ?? ""),
        "trackId": String(player.metadata["mpris:trackid"] ?? ""),
        "title": player.trackTitle,
        "artist": player.trackArtist,
        "album": player.trackAlbum,
        "artW": picture?.w ?? 0,
        "artH": picture?.h ?? 0
    } : null
    readonly property string kind: meta ? Media.mediaKind(meta).kind : ""
    readonly property string key: meta ? Media.trackKey(meta) : ""
    // a song playing: he dances; a video on (playing or paused): he watches
    readonly property bool dancing: playing && kind === "music"
    readonly property bool watching: !!player && kind === "video" && player.playbackState !== MprisPlaybackState.Stopped
    // the picture for his screen, once loaded: its size is the new picture's, never the last one's (the
    // bindings may see the new URL while the Image still holds the old picture)
    property var artInfo: null
    readonly property var picture: artUrl && artInfo?.url === artUrl ? {
        "url": artUrl,
        "w": artInfo.w,
        "h": artInfo.h
    } : null
    function artCheck() {
        artInfo = art.status === Image.Ready ? {
            "url": artUrl,
            "w": art.implicitWidth,
            "h": art.implicitHeight
        } : null;
    }

    // the song's tempo (bpm, offset, energy, key; guess: none known), the key asked for and whether he listens
    property var tempo: null
    property string askedKey: ""
    property bool askedListen: false
    property string hearing: ""
    // the position the beat was last set from, to tell a jump (a seek) from the time passing
    property real lastPos: 0
    property real lastAt: 0
    // a new song's cover shows once it is loaded
    property bool coverDue: false

    // for `dms ipc call heybmo music`: what he hears and the beat he is on, against the player's
    function report() {
        const g = face?.groove, t = tempo && tempo.key === key ? tempo : Media.DEFAULT_TEMPO;
        return {
            "active": active,
            "player": player?.identity ?? "",
            "kind": kind,
            "why": meta ? Media.mediaKind(meta).why : "",
            "key": key,
            "playing": playing,
            "dancing": dancing,
            "watching": watching,
            "tempo": tempo,
            "hearing": hearing,
            "pos": player?.positionSupported ? player.position : null,
            "faceBeat": g ? g.b0 + (face.t - g.t0) * g.bpm / 60 : null,
            "playerBeat": player?.positionSupported && dancing ? Media.beatAt(player.position, t) : null
        };
    }

    // the media controls on his screen: prev, toggle or next
    function control(what) {
        if (what === "prev")
            MprisController.previousOrRewind();
        else if (what === "next")
            MprisController.next();
        else
            MprisController.playPause();
    }

    // the face's beat from the player's position: beat n at offset + n * 60 / bpm of the track
    function sync() {
        if (!face)
            return;
        if (!active || !dancing) {
            face.groove = null;
            return;
        }
        const t = tempo && tempo.key === key ? tempo : Media.DEFAULT_TEMPO;
        const pos = player.positionSupported ? player.position : Date.now() / 1000;
        face.groove = Media.anchor(pos, t, face.t, Media.songSeed(key || player.identity));
        lastPos = pos;
        lastAt = Date.now();
    }
    // the daemon: the tempo of this song (listening to it when allowed and it plays)
    function ask() {
        if (!active || !client || !key || kind !== "music")
            return;
        const listen = mayListen && playing && player.positionSupported;
        if (askedKey === key && (askedListen || !listen))
            return;
        if (!client.askTempo({
            "key": key,
            "pos": player.position,
            "at": Date.now(),
            "rate": player.rate || 1,
            "listen": listen
        }))
            return;
        askedKey = key;
        askedListen = listen;
        hearing = listen ? key : "";
    }
    // the song stopped or moved while he listened: what he heard is no good
    function stopHearing() {
        if (hearing && client)
            client.askTempo({
                "key": hearing,
                "abort": true
            });
        // a listen cut short is asked again (play resumes, the seek's ask)
        if (hearing)
            askedKey = "";
        hearing = "";
    }

    onKeyChanged: {
        stopHearing();
        tempo = null;
        coverDue = kind === "music" && !!key;
        // through "" (Dance to music off, no metadata a moment): the same song is asked again
        askedKey = "";
        ask();
        sync();
    }
    onDancingChanged: {
        if (!dancing)
            stopHearing();
        ask();
        sync();
        settleBeat.restart();
    }
    onMayListenChanged: ask()
    onActiveChanged: sync()
    onFaceChanged: sync()
    onPictureChanged: if (picture && coverDue && face) {
        coverDue = false;
        face.flashArt();
    }

    Connections {
        target: music.client
        function onTempo(ev) {
            if (ev.key !== music.key)
                return;
            if (music.hearing === ev.key)
                music.hearing = "";
            music.tempo = ev.bpm ? {
                "key": ev.key,
                "bpm": ev.bpm,
                "offset": ev.offset || 0,
                "energy": ev.energy === undefined ? 0.5 : Media.danceEnergy(ev.energy)
            } : Object.assign({
                "key": ev.key
            }, Media.DEFAULT_TEMPO);
            music.sync();
        }
        function onConnectedChanged() {
            if (music.client.connected) {
                music.askedKey = "";
                music.ask();
            }
        }
    }
    // a seek (Quickshell turns the player's Seeked into positionChanged) or a jump: the beat again from there
    Connections {
        target: music.player
        enabled: music.dancing
        function onPositionChanged() {
            if (!music.player.positionSupported)
                return;
            const expect = music.lastPos + (Date.now() - music.lastAt) / 1000 * (music.player.rate || 1);
            if (Math.abs(music.player.position - expect) > 0.25) {
                music.stopHearing();
                music.ask();
                music.sync();
            }
        }
    }
    // the face's clock and the player's drift apart a little (a frame that took too long): a look every few
    // seconds, from what Quickshell already knows (no call to the player)
    function checkDrift() {
        const g = face?.groove;
        if (!g || !dancing || !player?.positionSupported)
            return;
        const want = Media.beatAt(player.position, tempo && tempo.key === key ? tempo : Media.DEFAULT_TEMPO);
        if (Math.abs(g.b0 + (face.t - g.t0) * g.bpm / 60 - want) > 0.03)
            sync();
    }
    Timer {
        interval: 5000
        repeat: true
        running: music.dancing && !!music.face && !!music.player?.positionSupported
        onTriggered: music.checkDrift()
    }
    // a player that just started reports its position a moment late: a first look soon after
    Timer {
        id: settleBeat
        interval: 1200
        onTriggered: music.checkDrift()
    }
    // the picture, to know its shape (a wide thumbnail is a video's) and to show it on his screen
    Image {
        id: art
        visible: false
        asynchronous: true
        // decoded no larger than his screen needs (a cover can be 3000 px a side: 36 MB as pixels)
        sourceSize.width: 512
        source: music.artUrl
        onSourceChanged: {
            music.artInfo = null;
            Qt.callLater(music.artCheck);
        }
        onStatusChanged: music.artCheck()
    }
}

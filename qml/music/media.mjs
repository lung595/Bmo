// What plays, from the MPRIS player's own words (no listening): music BMO dances to, or a video he sits and
// watches. Also the key a track's tempo is cached under, and the beat at a point of the track.

// Sites by host: the music ones are checked first (music.youtube.com is music, youtube.com a video)
const MUSIC_HOSTS =
    /(^|\.)(music\.youtube\.com|open\.spotify\.com|spotify\.com|soundcloud\.com|bandcamp\.com|deezer\.com|music\.apple\.com|tidal\.com|music\.amazon\.[a-z.]+|pandora\.com|mixcloud\.com|last\.fm|radio\.[a-z.]+|qobuz\.com|napster\.com|jamendo\.com|audiomack\.com|nts\.live)$/i;
const VIDEO_HOSTS =
    /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|vimeo\.com|twitch\.tv|dailymotion\.com|netflix\.com|primevideo\.com|disneyplus\.com|hulu\.com|max\.com|hbomax\.com|crunchyroll\.com|tiktok\.com|bilibili\.com|nebula\.tv|odysee\.com|rumble\.com|kick\.com|peertube\.[a-z.]+|tv\.apple\.com|plex\.tv|arte\.tv|france\.tv)$/i;
const AUDIO_EXT =
    /\.(mp3|flac|ogg|oga|opus|m4a|aac|wav|wma|alac|aiff?|ape|mka|mpc|wv|dsf|dff|mid|midi|mod|xm|it|s3m)$/i;
const VIDEO_EXT = /\.(mp4|mkv|webm|avi|mov|wmv|flv|m4v|mpe?g|ts|m2ts|3gp|ogv|vob|rmvb)$/i;
// Players by their name (identity, desktop entry or bus name), lower case
const MUSIC_PLAYERS =
    /spotify|rhythmbox|lollypop|amberol|elisa|strawberry|clementine|audacious|cmus|mpd|ncspot|spotube|quod ?libet|tauon|g4music|gapless|deadbeef|musikcube|cider|tidal|youtube.?music|feishin|sublime.?music|euphonica|fooyin|harmonoid|plexamp|shortwave|cantata|juk|pithos|exaile|guayadeque|museeks|nuclear|sonixd|supersonic|tempo|musicpod|resonance|kew|termusic|mopidy|moc|ario|gnome.?music|apple.?music|qmmp|audacity/;
const VIDEO_PLAYERS =
    /celluloid|totem|gnome.?videos|showtime|haruna|smplayer|dragon|kodi|jellyfin|freetube|stremio|plex(?!amp)|clapper|parole|mplayer|kaffeine|bomi|invidious|grayjay|pipe.?viewer|minitube|vidcutter|kdenlive/;
const BROWSERS =
    /firefox|chrom|brave|vivaldi|edge|opera|epiphany|gnome.?web|librewolf|zen|floorp|waterfox|plasma.?browser|qutebrowser|falkon|midori|thorium|mullvad.?browser|tor.?browser|electron/;

function host(url) {
    const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#:]+)/i.exec(url || "");
    return m ? m[1].toLowerCase() : "";
}
function pathOf(url) {
    const s = String(url || "")
        .replace(/[?#].*$/, "")
        .replace(/\/+$/, "");
    try {
        return decodeURIComponent(s);
    } catch (_e) {
        return s;
    }
}

// m: identity, desktopEntry, dbusName, url (xesam:url), title, artist, album, artW and artH (the picture's size,
// when known). Returns { kind: "music" or "video", why } — why says which clue decided, for the logs and tests.
export function mediaKind(m) {
    m = m || {};
    const who = [m.identity, m.desktopEntry, m.dbusName].filter(Boolean).join(" ").toLowerCase();
    const h = host(m.url);
    if (h && MUSIC_HOSTS.test(h)) return { kind: "music", why: "site " + h };
    if (h && VIDEO_HOSTS.test(h)) return { kind: "video", why: "site " + h };
    const p = pathOf(m.url);
    if (AUDIO_EXT.test(p)) return { kind: "music", why: "audio file" };
    if (VIDEO_EXT.test(p)) return { kind: "video", why: "video file" };
    if (MUSIC_PLAYERS.test(who)) return { kind: "music", why: "music player" };
    if (VIDEO_PLAYERS.test(who)) return { kind: "video", why: "video player" };
    // a browser's tab says its site in the title sometimes
    if (/ [-–|] youtube$/i.test(m.title || "") && !/youtube music$/i.test(m.title || ""))
        return { kind: "video", why: "youtube title" };
    // the picture: a wide thumbnail is a video's, a square cover a record's
    const aspect = m.artW > 0 && m.artH > 0 ? m.artW / m.artH : 0;
    if (aspect >= 1.45) return { kind: "video", why: "wide picture" };
    if (aspect > 0 && aspect <= 1.15) return { kind: "music", why: "square cover" };
    // a record's metadata: an album (a browser fills the artist with the channel's name, never the album)
    if (m.album) return { kind: "music", why: "album" };
    if (BROWSERS.test(who)) return { kind: "video", why: "browser" };
    if (/\bmpv\b|vlc/.test(who))
        return m.artist ? { kind: "music", why: "artist" } : { kind: "video", why: "media player" };
    return { kind: "music", why: "default" };
}

// The key a track's tempo is kept under: its artist and title (the same song from any player), else its URL,
// else the player's track id; "" when there is nothing to know it by
export function trackKey(m) {
    m = m || {};
    const title = String(m.title || "")
        .trim()
        .toLowerCase();
    const artist = String(m.artist || "")
        .trim()
        .toLowerCase();
    if (title) return (artist ? artist + "\n" : "") + title;
    if (m.url) return "url:" + m.url;
    if (m.trackId && !/\/NoTrack$/.test(m.trackId)) return "id:" + m.trackId;
    return "";
}

// A song's seed for its dance (FNV-1a of its key): a song always gets the same sets
export function songSeed(key) {
    let h = 2166136261;
    for (const ch of String(key)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return h >>> 0;
}

// The beat number at pos seconds into a track: beat n falls at offset + n * 60 / bpm
export function beatAt(pos, tempo) {
    return ((pos - tempo.offset) * tempo.bpm) / 60;
}

// The face's beat anchor (Face.groove) for a track at pos seconds when the face's idle clock reads faceT
export function anchor(pos, tempo, faceT, seed) {
    return { bpm: tempo.bpm, t0: faceT, b0: beatAt(pos, tempo), energy: tempo.energy, seed: seed };
}

// What a tempo is when none is known and none may be heard (on battery): a moderate 110, phase unknown
// The heard energy (daemon/src/tempo.ts) spread over the dance's 0 to 1: real songs land between ~0.15 (a slow
// rap) and ~0.6 (a fast one), so dance.mjs's wild sets (over 0.7) never came and every song danced alike
export const danceEnergy = (e) => Math.max(0, Math.min(1, (e - 0.2) / 0.4));
export const DEFAULT_TEMPO = { bpm: 110, offset: 0, energy: 0.5, guess: true };

// BMO in the bar and the closed Island, the pure parts: which kind a notification is, when he sleeps, what his
// screen shows (face and sign) and his short moves as keyframes. Presence.qml and MiniFace.qml read them.

// The kinds of notification he can react to, in the settings' order, and the ones checked by default
export const KINDS = ["messages", "email", "calendar", "system", "downloads", "other", "screenshots", "music"];
export const KIND_NAMES = {
    messages: "Messages",
    email: "E-mails",
    calendar: "Calendar",
    system: "System",
    downloads: "Downloads",
    other: "Other apps",
    screenshots: "Screenshots",
    music: "Music",
};
export const DEFAULT_KINDS = ["messages", "email", "calendar", "system", "downloads", "other"];

// biome-ignore format: lists of app names read best as rows
const APPS = {
    reminder: ["smarttimer", "sands", "gnome-clocks", "org.gnome.clocks", "clocks", "kalarm", "evolution-alarm-notify",
        "alarm-clock-applet", "remembrance", "io.github.dgsasha.remembrance", "reminders", "errands"],
    messages: ["discord", "vesktop", "webcord", "telegram", "telegramdesktop", "org.telegram.desktop", "signal",
        "signal-desktop", "org.signal.signal", "slack", "element", "im.riot.riot", "whatsapp", "zapzap", "fractal",
        "org.gnome.fractal", "teams", "skype", "hexchat", "polari", "dino", "gajim", "nheko", "beeper", "ferdium",
        "kdeconnect", "messages", "chatterino", "revolt", "session"],
    email: ["thunderbird", "betterbird", "evolution", "geary", "org.gnome.geary", "mailspring", "kmail",
        "claws-mail", "mail", "tutanota", "protonmail", "proton mail"],
    calendar: ["gnome-calendar", "org.gnome.calendar", "calendar", "korganizer", "merkuro"],
    music: ["spotify", "rhythmbox", "lollypop", "amberol", "elisa", "strawberry", "clementine", "cider",
        "tidal-hifi", "music", "mpd", "ncspot", "youtube-music", "deezer", "quodlibet", "audacious", "g4music",
        "gapless", "tauon", "pear-desktop", "feishin"],
    downloads: ["transmission", "qbittorrent", "fragments", "de.haeckerfelix.fragments", "motrix", "downloads",
        "deluge", "ktorrent", "warehouse"],
    system: ["dms", "dankmaterialshell", "dank material shell", "quickshell", "networkmanager", "nm-applet",
        "network", "power", "upower", "battery", "udiskie", "disks", "polkit", "systemd", "dnf", "packagekit",
        "gnome-software", "software", "discover", "bluetooth", "blueman", "pipewire", "flatpak", "fwupd",
        "firewall", "firewalld", "niri", "xdg-desktop-portal", "heybmo", "updates", "kernel"],
};
const SCREENSHOT = /screenshot|capture d['’]écran|screen ?shot|copied to clipboard|capturé/i;
const DOWNLOAD = /\bdownload(ed|s)?\b|téléchargement|téléchargé/i;

// The kind of a notification { app, entry (desktop entry), category (freedesktop hint), summary }: "reminder" (timers
// and alarms, which always count) or one of KINDS; anything unknown is "other"
export function kindOf(n) {
    const app = String(n.app || "").toLowerCase(),
        entry = String(n.entry || "").toLowerCase(),
        cat = String(n.category || "").toLowerCase(),
        text = String(n.summary || "");
    const is = (k) => APPS[k].includes(app) || APPS[k].includes(entry);
    if (SCREENSHOT.test(text) || ["flameshot", "satty", "swappy", "spectacle", "gnome-screenshot"].includes(app))
        return "screenshots";
    if (is("reminder") || /alarm|reminder/.test(cat)) return "reminder";
    if (cat.startsWith("im") || cat.startsWith("call") || is("messages")) return "messages";
    if (cat.startsWith("email") || is("email")) return "email";
    if (is("calendar")) return "calendar";
    if (cat.startsWith("transfer") || is("downloads") || DOWNLOAD.test(text)) return "downloads";
    if (is("music")) return "music";
    if (cat.startsWith("device") || cat.startsWith("network") || is("system")) return "system";
    return "other";
}

// Does he react to it? kinds: the kinds checked in the settings; an urgent one and a reminder always count
export function reacts(n, kinds) {
    const k = kindOf(n);
    return n.urgent === true || k === "reminder" || kinds.includes(k);
}

// The fixed hours, and the hours used when DMS's night light has no schedule
export const NIGHT = [22 * 60, 7 * 60];

const inside = (m, from, to) => (from <= to ? m >= from && m < to : m >= from || m < to);
const minutes = (d) => d.getHours() * 60 + d.getMinutes();

// The window of minutes he sleeps in for a rule ("night": DMS's night light schedule, "fixed": 22:00-7:00), or
// null when it is not a time window (DND, the sun's position)
function hoursOf(rule, s) {
    if (rule === "fixed") return NIGHT;
    if (rule !== "night") return null;
    if (!s.nightAuto) return NIGHT;
    if (s.nightMode === "time") return [s.start[0] * 60 + s.start[1], s.end[0] * 60 + s.end[1]];
    return null;
}

// Is he asleep at now? s: { dnd, nightAuto, nightMode ("time" or "location"), start [h, m], end [h, m], isDay }
export function asleep(rule, now, s) {
    if (rule === "dnd") return !!s.dnd;
    const h = hoursOf(rule, s);
    if (h) return inside(minutes(now), h[0], h[1]);
    return s.isDay === false;
}

// Milliseconds until the sleep rule may change by the clock alone, or -1 when only an event changes it
export function nextChange(rule, now, s) {
    const h = hoursOf(rule, s);
    if (rule === "dnd" || !h) return -1;
    // a Date, not minutes: the night the clocks change is not 1440 minutes long
    const at = (b) => {
        const t = new Date(now);
        t.setHours(Math.floor(b / 60), b % 60, 0, 0);
        if (t <= now) t.setDate(t.getDate() + 1);
        return t - now;
    };
    return Math.max(1000, Math.min(at(h[0]), at(h[1])));
}

// The sign in the corner of his screen: what waits for you comes first
export function signOf(st) {
    if (st.reply) return "bubble";
    if (st.reminder) return "bell";
    if (st.thinking) return "dots";
    if (st.music) return "note";
    if (st.asleep) return "zz";
    return "";
}

// His faces, as the chat's eyes and mouth (qml/face/body.mjs screenFace)
export const FACES = {
    idle: { eyes: "open", mouth: "smile" },
    blink: { eyes: "open", mouth: "smile", blink: true },
    content: { eyes: "closed", mouth: "smile" },
    sleep: { eyes: "closed", mouth: "closed" },
    happy: { eyes: "happy", mouth: "open" },
    joy: { eyes: "open", mouth: "open" },
    wow: { eyes: "wide", mouth: "o" },
    alert: { eyes: "wide", mouth: "open" },
    think: { eyes: "open", mouth: "closed" },
};

// What an event does: his face, the move, how long the face holds before he goes back to idle (ms)
export const REACTIONS = {
    notify: { face: "wow", move: "hop", hold: 1100 },
    music: { face: "happy", move: "wake", hold: 2600 },
    reminder: { face: "alert", move: "ring", hold: 1800 },
    reply: { face: "joy", move: "hop", hold: 1500 },
};

// The moves, keyframes in the face's units (1 = one pixel at 34 x 28): t (0-1), x, y, s (scale), r (degrees)
// biome-ignore format: tables of keys read best as rows
export const MOVES = {
    hop: { ms: 460, keys: [{ t: 0 }, { t: 0.32, y: -3.2, s: 1.08 }, { t: 0.62, y: 0.8, s: 0.97 }, { t: 1 }] },
    nodL: { ms: 500, keys: [{ t: 0 }, { t: 0.42, y: 2, r: -4 }, { t: 1 }] },
    nodR: { ms: 500, keys: [{ t: 0 }, { t: 0.42, y: 2, r: 4 }, { t: 1 }] },
    ring: { ms: 700, keys: [{ t: 0 }, { t: 0.15, x: -1, r: -7 }, { t: 0.35, x: 1, r: 6 }, { t: 0.55, x: -1, r: -5 },
        { t: 0.75, x: 1, r: 3 }, { t: 1 }] },
    wake: { ms: 300, keys: [{ t: 0, s: 0.95 }, { t: 0.5, s: 1.04 }, { t: 1 }] },
};

const ease = (u) => u * u * (3 - 2 * u);

// The move's pose at ms since it started, or null once it is over. pixel: whole cells (cell: a cell's size), no
// turn and no scale, as an LCD would
export function moveAt(name, ms, pixel, cell) {
    const m = MOVES[name];
    if (!m || ms >= m.ms) return null;
    const t = Math.max(0, ms / m.ms),
        k = m.keys;
    let i = 0;
    while (i < k.length - 2 && t > k[i + 1].t) i++;
    const a = k[i],
        b = k[i + 1],
        u = ease((t - a.t) / (b.t - a.t || 1)),
        at = (p, d) => (a[p] ?? d) + ((b[p] ?? d) - (a[p] ?? d)) * u;
    const pose = { x: at("x", 0), y: at("y", 0), s: at("s", 1), r: at("r", 0) };
    if (!pixel) return pose;
    // halves round down, so a nod of 1.5 cells is one cell
    const c = cell || 1,
        snap = (v) => Math.ceil(v / c - 0.5) * c || 0;
    return { x: snap(pose.x), y: snap(pose.y), s: 1, r: 0 };
}

// The screen under a point given on screen `from` (the bar's: the pointer stays the bar's while he is held, so a
// point on another screen comes outside it), in the compositor's space (screens: [{name, x, y, width, height}],
// logical), else the nearest one, and the point on it; null without screens
export function screenAt(screens, from, x, y) {
    const o = screens.find((s) => s.name === from) ?? { x: 0, y: 0 };
    const gx = o.x + x,
        gy = o.y + y;
    let best = null,
        far = Infinity;
    for (const s of screens) {
        const dx = Math.max(s.x - gx, 0, gx - (s.x + s.width - 1)),
            dy = Math.max(s.y - gy, 0, gy - (s.y + s.height - 1)),
            d = dx * dx + dy * dy;
        if (d < far) {
            far = d;
            best = s;
        }
    }
    return best && { screen: best.name, x: gx - best.x, y: gy - best.y };
}

// His window dropped there: on the screen under the pointer, its top centre under it, all of it on that screen
// (size: the window's {width, height})
export function dropPlace(screens, from, x, y, size) {
    const on = screenAt(screens, from, x, y);
    if (!on) return null;
    const s = screens.find((s) => s.name === on.screen),
        keep = (v, most) => Math.round(Math.max(0, Math.min(v, most)));
    return {
        screen: on.screen,
        x: keep(on.x - size.width / 2, s.width - size.width),
        y: keep(on.y - 24, s.height - size.height),
    };
}

// A line of the daemon's about his voice (speech.ts): a sentence's mouth ({at, shapes, len, mood}, at on the epoch
// clock), "on" when his voice starts, "hush" when it ends, null for any other line
export function voiced(line) {
    if (line.startsWith('{"type":"speaking","on":false')) return "hush";
    if (line.startsWith('{"type":"speaking","on":true')) return "on";
    if (!line.startsWith('{"type":"mouth"')) return null;
    const ev = JSON.parse(line);
    return { at: ev.at, shapes: ev.shapes, len: ev.len, mood: ev.mood ?? "" };
}

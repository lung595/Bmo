// The composer's slash commands: "/" at the start of the field lists them, filtered by the word typed; a command
// with choices lists them as a second level ("/lang " then "fr"). A text that matches nothing has no menu and is
// sent as it is. Pure, so node tests it (test/qml/slash.test.ts); SlashMenu.qml draws it, Chat.qml runs a pick.

// The commands in the menu's order (the one that erases last)
export const COMMANDS = [
    { name: "new", icon: "add_comment", desc: "Start a new conversation" },
    { name: "model", icon: "neurology", desc: "Pick the model BMO thinks with" },
    { name: "lang", icon: "translate", desc: "Reply and dictation languages" },
    { name: "voice", icon: "record_voice_over", desc: "When BMO speaks aloud" },
    { name: "look", icon: "animation", desc: "Smooth or Spider-Verse" },
    { name: "dico", icon: "menu_book", desc: "Open the dictionary" },
    { name: "settings", icon: "settings", desc: "heyBMO's page in DMS settings" },
    { name: "clear", icon: "delete_sweep", desc: "Erase the whole history" },
];

// A command's choices: the setting a pick writes and its value (Settings' own values); group: a heading
const langs = (setting, group, auto) => [
    { setting, group, value: "fr", label: "Français" },
    { setting, group, value: "en", label: "English" },
    { setting, group, value: "auto", label: "Auto", desc: auto },
];
export const CHOICES = {
    // the history goes for good: a second Enter, like the settings' Clear history asks first
    clear: [{ setting: "clear", value: "all", label: "Erase everything", desc: "Every exchange, for good" }],
    lang: langs("chatLang", "Reply language", "your language").concat(
        langs("voiceLang", "Dictation language", "whisper guesses"),
    ),
    voice: [
        { setting: "voice", value: "off", label: "Off", desc: "BMO stays quiet" },
        { setting: "voice", value: "dictation", label: "Dictation", desc: "He speaks when you dictate" },
        { setting: "voice", value: "always", label: "Always", desc: "He speaks every reply" },
    ],
    look: [
        { setting: "motion", value: "smooth", label: "Smooth", desc: "60 fps" },
        { setting: "motion", value: "spiderverse", label: "Spider-Verse", desc: "12 drawings a second" },
    ],
};

// The menu for the field's text: null, or { command: "" (the commands) or the one whose choices show, items }.
// hidden: the commands this chat lacks
export function menuOf(text, hidden = []) {
    const m = /^\/(\w*)(?: (.*))?$/.exec(text);
    if (!m) return null;
    const word = m[1].toLowerCase(),
        arg = m[2];
    if (arg !== undefined && CHOICES[word] && !hidden.includes(word)) {
        // every word typed starts a word of the choice ("dict en": Dictation language, English)
        const typed = arg
            .toLowerCase()
            .split(/\s+/)
            .filter((w) => w);
        const items = CHOICES[word].filter((c) => {
            const words = (c.value + " " + c.label + " " + (c.group ?? "")).toLowerCase().split(" ");
            return typed.every((t) => words.some((w) => w.startsWith(t)));
        });
        return items.length ? { command: word, items } : null;
    }
    // "/new " is still /new; "/new idea" is a message
    const items = COMMANDS.filter(
        (c) =>
            !hidden.includes(c.name) && (arg === undefined ? c.name.startsWith(word) : c.name === word && !arg.trim()),
    );
    return items.length ? { command: "", items } : null;
}

// Enter or a click: a command with choices opens them (text: the field's new text), the rest runs
export function pick(menu, item) {
    if (!menu.command && CHOICES[item.name]) return { text: "/" + item.name + " " };
    return { run: menu.command || item.name, setting: item.setting ?? "", value: item.value ?? "" };
}

// Tab: a command's name is completed (its choices open), a choice is picked
export function tab(menu, item) {
    return menu.command ? pick(menu, item) : { text: "/" + item.name + (CHOICES[item.name] ? " " : "") };
}

// The plugin's settings and their defaults, one place for the settings page (Settings.qml) and the plugin
// (Store.qml).
export const PLUGIN_ID = "heybmo";

export const DEFAULTS = {
    // "smooth" (60 fps) or "spiderverse" (12 drawings a second)
    motion: "smooth",
    // "last" brings back the window while it is open, "island" always opens the Island
    shortcut: "last",
    fartSound: false,
    // "off", "dictation" (says the reply to a dictated message) or "always"; gags and falls speak unless off
    voice: "dictation",
    // "fr", "en" or "auto"
    voiceLang: "fr",
    chatLang: "fr",
    // the brain: a provider (claude: the subscription's CLI) and one of its models
    provider: "claude",
    model: "claude-opus-5-5",
};

export const MOTIONS = ["smooth", "spiderverse"];
export const LANGS = ["fr", "en", "auto"];
export const VOICES = ["off", "dictation", "always"];

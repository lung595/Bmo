// The plugin's settings and their defaults, one place for the settings page (Settings.qml) and the plugin
// (Store.qml).
export const PLUGIN_ID = "heybmo";

export const DEFAULTS = {
    // "smooth" (60 fps) or "spiderverse" (12 drawings a second)
    motion: "smooth",
    // "last" brings back the window while it is open, "island" always opens the Island
    shortcut: "last",
    // he dances to the music that plays (MPRIS), and watches a video on his screen
    danceMusic: true,
    // while he works on a reply: "off", "busy" (the dance on the spot) or "new" (the music's dance, fixed tempo)
    thinkDance: "busy",
    // "off", "dictation" (says the reply to a dictated message) or "always"; gags and falls speak unless off
    voice: "dictation",
    // "light" (Piper), "expressive" (Chatterbox, when the PC can run it) or "auto" (expressive with free VRAM)
    voiceEngine: "auto",
    // the expressive voice: "hybrid-bmo" (M3's sentences, fish-speech's interjections, bmo.onnx's timbre),
    // "hybrid-fish" (the same in the Fish Audio BMO voice's timbre), "m3" (Chatterbox v3) or "fish" (fish-speech)
    expressiveVoice: "hybrid-fish",
    // "fr", "en" or "auto"
    voiceLang: "fr",
    chatLang: "fr",
    // the brain: a provider (claude: the subscription's CLI) and one of its models
    provider: "claude",
    // Sonnet; plain requests go to Haiku when Automatic model is on (Settings › Brain › Speed)
    model: "claude-sonnet-5-5",
};

export const MOTIONS = ["smooth", "spiderverse"];
export const LANGS = ["fr", "en", "auto"];
export const VOICES = ["off", "dictation", "always"];
export const VOICE_ENGINES = ["light", "expressive", "auto"];
export const EXPRESSIVE_VOICES = ["hybrid-bmo", "hybrid-fish", "m3", "fish"];
export const THINK_DANCES = ["off", "busy", "new"];

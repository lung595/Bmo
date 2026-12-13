// What deleting heyBMO's folder leaves behind, cleaned up like browserGlass does (UninstallSweep.qml runs it as the
// plugin unloads, detached so it outlives the shell's plugin): after a grace period (an update or a reinstall puts
// plugin.json back, and then nothing happens), the daemon stops and the parts of BMO's folder the installer filled
// go, as Remove everything does, with his cache and his processes' names in the process list. His conversations,
// settings, keys and memory stay, and so do the system packages. Tested by node (test/qml/install.test.ts) on a temp
// home.

// The parts of ~/.local/share/heybmo the installer filled (daemon/src/install: voices, Pythons, dictation, the local
// AI, uv, unfinished downloads, its own state); never history.json, the skills or anything else there
export const PARTS = ["piper", "expressive", "python", "whisper", "models", "llama", "uv", "downloads", "install.json"];
// BMO's processes' names, whose hidden desktop entries and icons the daemon writes for the process list
// (daemon/src/names.ts), and heybmo/bin their links
export const NAMES = ["bmo", "bmo-pc", "bmo-voice", "bmo-voice-lite", "bmo-brain", "bmo-ears", "bmo-local-ai"];
export const GRACE_S = 4;

// The command: sh with the script, then the grace, the plugin's folder and the parts as its arguments
export function sweepArgv(pluginDir, grace) {
    const script = [
        '[ -n "$2" ] || exit 0',
        'sleep "$1"',
        '[ -e "$2/plugin.json" ] && exit 0',
        // the chat's --start, and a daemon of an older heyBMO
        'pkill -f "$2/daemon/src/main.ts"',
        // the daemon is called bmo: the one with this HOME, never a test's in a temp home
        'for p in $(pgrep -x bmo); do tr "\\0" "\\n" 2>/dev/null <"/proc/$p/environ" | grep -qx "HOME=$HOME" && kill "$p"; done',
        'd=$XDG_DATA_HOME; [ -n "$d" ] || d=$HOME/.local/share',
        'c=$XDG_CACHE_HOME; [ -n "$c" ] || c=$HOME/.cache',
        "shift 2",
        'for p in "$@"; do rm -rf -- "$d/heybmo/$p"; done',
        'rm -rf -- "$c/heybmo"',
        "for n in " +
            NAMES.join(" ") +
            '; do rm -f -- "$d/applications/$n.desktop" "$d/icons/hicolor/scalable/apps/hey$n.svg"; done',
        'rm -rf -- "$d/heybmo/bin"',
        "exit 0",
    ].join("\n");
    return ["sh", "-c", script, "heybmo-sweep", String(grace ?? GRACE_S), pluginDir].concat(PARTS);
}

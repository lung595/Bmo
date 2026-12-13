// What deleting heyBMO's folder leaves behind, cleaned up like browserGlass does (UninstallSweep.qml runs it as the
// plugin unloads, detached so it outlives the shell's plugin): after a grace period (an update or a reinstall puts
// plugin.json back, and then nothing happens), the daemon stops and the parts of BMO's folder the installer filled
// go, as Remove everything does, with his cache. His conversations, settings, keys and memory stay, and so do the
// system packages. Tested by node (test/qml/install.test.ts) on a temp home.

// The parts of ~/.local/share/heybmo the installer filled (daemon/src/install: voices, Pythons, dictation, the local
// AI, uv, unfinished downloads, its own state); never history.json, the skills or anything else there
export const PARTS = ["piper", "expressive", "python", "whisper", "models", "llama", "uv", "downloads", "install.json"];
export const GRACE_S = 4;

// The command: sh with the script, then the grace, the plugin's folder and the parts as its arguments
export function sweepArgv(pluginDir, grace) {
    const script = [
        '[ -n "$2" ] || exit 0',
        'sleep "$1"',
        '[ -e "$2/plugin.json" ] && exit 0',
        'pkill -f "$2/daemon/src/main.ts"',
        'd=$XDG_DATA_HOME; [ -n "$d" ] || d=$HOME/.local/share',
        'c=$XDG_CACHE_HOME; [ -n "$c" ] || c=$HOME/.cache',
        "shift 2",
        'for p in "$@"; do rm -rf -- "$d/heybmo/$p"; done',
        'rm -rf -- "$c/heybmo"',
        "exit 0",
    ].join("\n");
    return ["sh", "-c", script, "heybmo-sweep", String(grace ?? GRACE_S), pluginDir].concat(PARTS);
}

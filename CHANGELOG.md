# Changelog

All notable changes to Bmo are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/).

## Unreleased

### Added

- The repository: README, roadmap, changelog and MIT license. No plugin code yet.
- Roadmap: the rendering choice (3D toon in Qt Quick 3D), the 3D model step, tiredness on low battery, and the battery swap in detail.
- `assets/models/bmo-realistic`: the fan-made BMO (Realistic) model by mikeinel (CC BY 4.0), with its textures and an idle animation.
- A first Island prototype: `dms ipc call heybmo toggle` shows the 3D Bmo, looping one clip, in the Island. DMS 2.1 has no plugin face for the Island, so Bmo borrows the power menu sheet and gives it back when the Island closes. The model is read from a local build (`~/.local/share/bmo/qml`) for now.
- A 2D look for the Island, drawn like the show in a QML Canvas: flat fills, black ink, poses held on twos. The box is projected, so it turns in volume. Bmo breathes, blinks and waves every 8 s. `dms ipc call heybmo look 2d|3d` switches between the 2D drawing and the 3D model; 2D is the default. The arms leave the middle of the O of the side lettering, and the hands are the arm's own end split into three short round lobes.
- The 2D Bmo has slightly rounded corners, buttons that stand out of the face, and feet like the show's (a short boot with a round toe).
- The battery swap, version 2 (rated 8/10 by the user): `dms ipc call heybmo swap` opens the Island and plays it, 10 s at 60 fps, on the show's own staging. Two new batteries fall from the sky and Bmo catches them, walks, bends over and lays them down, turns round, opens the hatch and throws the old ones off left and right. The power dies, he falls flat on his back right onto the new batteries, which go in by themselves; the screen flickers back on, he springs up and turns to you happy. Every track is a smooth spline, feet stay planted while he walks, the far arm wraps round the edge of the box, and the scene ends on the idle pose with no jump. The trigger on a real charger plug comes next.
- Settings › Motion: Smooth (60 fps, the default) or Spider-Verse. Spider-Verse draws Bmo at 12 drawings a second with a smooth camera, halftone dots, a light red/cyan misregistration, smears, a glitch at the power cut and spider-sense lines. Its swap lasts 16.6 s: the catch, the throw, the fall onto the batteries and the leap each freeze for 1.5 s as comic panels, with close-ups, lettering (CATCH!, ZOU!, BZZT, CLIC!, BOING!) and short bubbles in French.
- The 2D feet are an L, like the show's: the leg bends into a short foot of the same thickness.

- The brain: a local daemon (`daemon/bmo.ts`, Node 22) keeps one `claude -p` stream-json session on the user's subscription, talks to the Island over `$XDG_RUNTIME_DIR/heybmo.sock` and forgets after 10 min idle. `heybmo "..."` asks from a terminal. BMO plays BMO: a full character, in the user's language, no emoji unless asked.
- PC control as a separate MCP server (`mcp/server.ts`, bmo-pc): media, volume, apps, niri windows, shell and files, over stdio or localhost HTTP with a token. Shell and files ask first with a card in the chat (Allow · Enter / Deny · Esc), showing the command and why; admin commands go through pkexec, so the password is typed in the DMS dialog and Bmo never sees it. The output streams under the reply, with Stop and the exit code, kept per exchange.
- The chat in the Island: Bmo on the left, his green screen with the reply on the right (your line in your DMS colour), a flat timeline of past exchanges on top (wheel, click, Now), and a two-part composer: the field that grows, attach (paste, drop, pick images), Fast (less thinking), the model menu (Opus, Sonnet, Haiku, Fable; the conversation is kept on a switch), Send and the mic; under it a strip with speed, tokens, cost, context and minutes before Bmo forgets. Commands in replies are amber and copied on one click. The interface is in English.
- Voice: hold Space on an empty field (or click the mic) to talk. whisper.cpp large-v3-turbo on the GPU through Vulkan (`scripts/install-whisper.sh`) with Silero VAD; the level shows as bars, with a warning when the mic is too low or clips; what was heard lands in the field to read before Enter. Lines whisper makes up from silence are dropped.
- A detachable window: the open-in-new button turns the Island into a niri window with DMS blur (720x528), and back; never both at once. The shortcut brings back the one you left.
- Bmo is alive under the mouse: he faces the chat, his buttons react, and you can grab and turn him against a spring. He moves when asked (`bmo_act`): spin, jump, dance, wave, nod, shake, backflip, frontflip, cartwheel, bow, shrug, sleep, look around, celebrate, or any move the model writes as keyframes (turn, flip, roll, lift, lean, arms, mood).
- The 2D face repaints at most 60 times a second (about a third of the CPU it used at 165 Hz).
- Settings: a gear button opens Bmo's settings page; the shortcut can always open the Island instead of the last place.

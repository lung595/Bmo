# Changelog

All notable changes to Bmo are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/).

## Unreleased

### Added

- BMO speaks: a short spoken English version of each reply, written by the model first in a hidden `<say>` block, in his own voice (a fan-made Piper voice by brenpoly, MIT, now in `assets/voice`; Piper installs with `scripts/install-voice.sh`). He starts with the first sentence before the screen's text arrives, and his mouth follows the phonemes (lips shut, open, round, wide, f/v) in both looks. Settings › Voice: Off, Dictation (the default: when you dictated) or Always, and a speaker in the strip turns it off and back on. He goes quiet at once when you talk, type or send.
- The lines after a fall are in English, like his voice, and he says them aloud; the hey gag says "Hey!" and the fart gets a spoken excuse in a bubble.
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
- Live widgets in the chat: Network (Wi-Fi, networks, Bluetooth devices), Audio (volume, output, now playing), Screen (brightness per screen, night mode) and Power (battery, time left, profiles). They show when BMO touches the subject or when asked; the card of the exchange on screen is live, older ones show what changed. While you hold a control, or for 2 s after, your value wins and BMO is told.
- The two looks cover everything: in Spider-Verse the big moves (flips, cartwheel, jump, celebrate, a shock) and the moves BMO writes as keyframes get a comic freeze frame with English lettering; all the swap's bubbles are in English. Ask BMO to switch looks and the setting follows.
- The recharge: "recharge-toi" plays the battery swap in BMO's box in the chat; on a laptop it plays when you plug the charger in under the DMS low threshold, once per discharge, not in fullscreen or Do Not Disturb.
- Gags: `dms ipc call heybmo fart` (also when asked, or rarely on his own; Settings › Fart sound plays a generated sound, different each time) and `dms ipc call heybmo hey` (in Spider-Verse a bare greeting gets it 1 time in 5, answered at once without the model). The hey face is the user's mockup in pixel art, 48 by 40 cells in the screen's greens (neutral, then shy, then "hey" with the mouth open); in Spider-Verse it gets a pink comic panel with "HEY!". The comic lettering gained E, D and V.
- The composer: the mic in the strip opens a menu (mute, volume, sources); the model menu matches it; both are frosted glass. The strip under it shows speed, tokens, cost, context and minutes left in segments. The timeline can be dragged; ↑ / ↓ recall what you asked.
- Knock him over: a hard pull (a grab moved fast) while he moves or dances makes him fall toward the pull: on his back, on his belly, on his side, rolling over, head first with the legs kicking in turn, dazed with stars, or on his bottom with his legs out. He gets up by himself vexed, dazed or laughing and says a line in a bubble, in the reply language; Spider-Verse adds a BONK!, CRASH! or OUCH! panel. At rest a grab still only turns him. `dms ipc call heybmo fall <kind>` plays one.
- The legs go over the box whenever they point toward the viewer, so they no longer vanish behind it.
- The fart cloud has volume: more lumps, a darker belly, a light top, and three wavy smell lines.
- Settings › Dictation language (FR, EN or Auto; the strip's language button writes it), Reply language (BMO answers in it and reads unclear words in it, but a clearly different language still wins) and Model (a model picked in the chat's menu stays the default).
- The face repaints at 60 frames a second only while he moves; at rest 30, and 12 in Spider-Verse, and the drawing is rasterised off the UI thread (it took about half a core).
- The timeline's chosen step is opaque, so the rail's line no longer shows through it.
- The history is saved (`~/.local/share/heybmo/history.json`, readable by you only, the last 200 exchanges, pictures by their path) and outlives the daemon, DMS and a reboot. A message within 10 minutes of the last one resumes the conversation; later, a new one starts and the timeline shows a small gap there, the old exchanges still in it. The rule holds across restarts and reboots. Detaching the Island to a window, `dms restart` and a reboot keep the chat, the exchange on screen and a reply still streaming; a daemon killed mid-reply keeps what came, shown as ⚠ Interrupted. A history file of the first format is copied aside (`history.json.v1-…`) and converted on load.
- Erasing: Settings › Clear history (after a confirmation), and a right click on a step of the timeline: Delete exchange. Claude cannot forget one exchange of its session, so after deleting one of the current conversation the next message starts a new one. The daemon takes `clear` and `delete {at}`; `heybmo --clear` erases everything; `dms ipc call heybmo island | timeline | select <i> | stepmenu <i>` help test it.
- Widget cards are compact: one card is a single line with its main control (volume, brightness, Wi-Fi and Bluetooth, power profile); several sit in DMS's M3 carousel, the one in focus wide, the others pills. A click anywhere on a card opens it, and the open Island grows to fit it. The wheel moves between cards, not the sliders' value.

### Fixed

- The chat's gear opened the settings of the old plugin id (`plugin:bmo`, "Plugin not found").
- BMO read a wired connection as offline, could not read the brightness, and saw a battery on a desktop.
- A tool asking for approval opens the Island again: the daemon still called the IPC target of the old plugin id.
- A reply language other than fr, en or auto (such as `toString`) is refused instead of breaking the system prompt.
- A line on the daemon's socket that is JSON but no object (`null`) no longer ends the daemon.
- A picture the daemon cannot read is skipped instead of ending the daemon.
- A chat that connects during a reply (the Island detached to a window) no longer ends it on screen with "Wait for the reply to finish before switching": a setting changed during a reply applies at its end, and one that changes nothing is ignored (claude no longer restarts for it).
- A comic freeze frame no longer draws a fast arm twice (the ghost arm and the smear stayed on the held drawing).

### Changed

- The comic freeze frames are shorter: their drawings, close-ups and bubbles come 20 % sooner, and a freeze frame ends 0.35 s after its last close-up or bubble (half a second at most for one with only a word); the battery swap's panels last about 0.9 s instead of 1.5 s.
- The plugin is heyBMO: id `heybmo`, `dms ipc call heybmo …`, the `heybmo` command, data in `~/.local/share/heybmo`, repository lung595/heyBMO.
- The repository is laid out by layer and split by role, with no change of behaviour: the plugin in `qml/` (`Plugin.qml`, `IslandSlot.qml`, `chat/` with its state in `Client.qml` and one file per view, `face/` with the drawing in ES modules by domain, `widgets/`, `settings/` with a store and shared defaults), the daemon in `daemon/src` (one module per role, `main.ts` wires them) and `daemon/test`, the MCP server in `mcp/src` (tools grouped under `tools/`) and `mcp/test`, the socket protocol typed in `shared/protocol.ts`, design material in `docs/`. The daemon runs as `node daemon/src/main.ts`; `scripts/heybmo` is the terminal command; `npm install` now runs at the root (npm workspaces).
- Tooling: `npm test`, `npm run test:render` (headless screenshots of the face against references), `npm run check` (tsc strict, Biome, qmllint with no warning, qmlformat) and `npm run fmt`; GitHub Actions runs them. ARCHITECTURE.md and CONTRIBUTING.md describe the layers, the protocol and how to add a move, a widget, a tool or a setting.

### Removed

- The 3D look (`dms ipc call heybmo look 2d|3d`), its toon and ink shaders and the BMO (Realistic) model: the 2D Bmo replaced it long ago and nothing loaded them any more.

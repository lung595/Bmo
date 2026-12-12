<div align="center">

# heyBMO

**A little robot assistant in the Island of [Dux Modular Shell](https://github.com/duxlabs-dev/dux-shell) (DMS).**

Call it with a key or `heybmo "..."`. It listens, thinks, answers and acts on your PC.
Anything risky waits for your yes.

[Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md) · [License](LICENSE)

</div>

> [!NOTE]
> **Not installable yet, but it runs.** `dms ipc call heybmo toggle` (niri: Mod+Shift+B) opens BMO in the Island, or detached in a window: a chat with his green screen, a two-part composer, voice (hold Space), live widgets and command cards. The brain is a local daemon on the `claude` CLI (your Claude subscription) with a local MCP server that acts on the PC. Two looks: Smooth or Spider-Verse (Settings › Motion, or ask him). The [roadmap](ROADMAP.md) says what is done and what comes next.

## What it does

- **Lives in the Island**: an animated 2D BMO next to a chat. He faces you, reacts to clicks, turns when you grab him, and moves when asked (flips, cartwheels, dances, or moves the model writes as keyframes). Detach him into his own window.
- **Talks your language**: write, or hold Space and speak (whisper.cpp on the GPU, all local). ↑ brings back what you asked, like a shell.
- **Acts on your PC**: media, volume, apps and niri windows, Wi-Fi, Bluetooth, screen, power profiles, files and terminal. Live cards in the chat let you take over; you always win.
- **Asks first**: files and shell wait for *Allow* on a card that shows the exact command and why; admin goes through the system password dialog, never through BMO.
- **Claude for a brain**: the `claude` CLI on your subscription, model picked in the composer (Opus, Sonnet, Haiku, Fable), with speed, tokens and cost shown under it.
- **A bit of fun**: the battery swap when you plug the charger in low (or ask him), comic freeze frames in Spider-Verse, and a couple of gags.

## Requirements

DMS 2.1 or later on niri, Node 22, the `claude` CLI signed in, and for voice whisper.cpp built with `scripts/install-whisper.sh` (Vulkan). Data lives in `~/.local/share/heybmo`.

Details, order and open questions: [ROADMAP.md](ROADMAP.md).

## License

[MIT](LICENSE) © lung595, for the code and the docs.

The 3D model in [`assets/models/bmo-realistic`](assets/models/bmo-realistic) is [BMO (Realistic)](https://sketchfab.com/3d-models/bmo-realistic-5d8a3f209118401da46e3b1b38903961) by [mikeinel](https://sketchfab.com/mikeinel), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

heyBMO is a fan project. BMO and *Adventure Time* belong to Cartoon Network. Apart from that fan-made model, no art or voice from the show is in this repository.

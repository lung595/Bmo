<div align="center">

# heyBMO

**A little robot assistant in the Island of [Dux Modular Shell](https://github.com/duxlabs-dev/dux-shell) (DMS).**

Call it with a key or `heybmo "..."`. It listens, thinks, answers and acts on your PC.
Anything risky waits for your yes.

[Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md) · [Architecture](ARCHITECTURE.md) · [Contributing](CONTRIBUTING.md) · [License](LICENSE)

</div>

> [!NOTE]
> **Not installable yet, but it runs.** `dms ipc call heybmo toggle` (niri: Mod+Shift+B) opens BMO in the Island, or detached in a window: a chat with his green screen, a two-part composer, dictation (hold Space) and his own spoken voice, live widgets and command cards. The brain is a local daemon on your Claude subscription (the `claude` CLI), an API key (Anthropic, OpenAI, OpenRouter) or a model on your PC (Ollama, LM Studio, any OpenAI-compatible server), with a local MCP server that acts on the PC. Two looks: Smooth or Spider-Verse (Settings › Motion, or ask him). The [roadmap](ROADMAP.md) says what is done and what comes next.

## What it does

- **Lives in the Island**: an animated 2D BMO next to a chat. He faces you, reacts to clicks, turns when you grab him, and moves when asked (flips, cartwheels, dances, or moves the model writes as keyframes). Detach him into his own window.
- **Talks your language**: write, or hold Space and speak (whisper.cpp on the GPU, all local). ↑ brings back what you asked, like a shell.
- **Speaks back**: BMO answers aloud in his own (fan-made) English voice, a short spoken version of his reply whichever brain wrote it, with his mouth in sync; the screen keeps your language. Piper on the CPU, all local. Settings › Voice: Off, Dictation (when you dictated) or Always.
- **Acts on your PC**: media, volume, apps and niri windows, Wi-Fi, Bluetooth, screen, power profiles, files and terminal. Live cards in the chat let you take over; you always win.
- **Asks first**: files and shell wait for _Allow_ on a card that shows the exact command and why; admin goes through the system password dialog, never through BMO.
- **Any brain**: the `claude` CLI on your subscription, Anthropic, OpenAI or OpenRouter with a key (kept in the system keyring), or a local model (Ollama, LM Studio, llama.cpp, vLLM). Pick a model in the composer, browse and pin more in Settings › Brain; speed, tokens and cost (from models.dev) show under it. Optional failover to the next brain when one fails.
- **A bit of fun**: the battery swap when you plug the charger in low (or ask him), skateboard tricks (and bails), comic freeze frames in Spider-Verse, and a couple of gags.

## Requirements

DMS 2.1 or later on niri, Node 22.18 or later, a brain (the `claude` CLI signed in, an API key, or a local model server), `secret-tool` (libsecret) for the keys, for dictation whisper.cpp built with `scripts/install-whisper.sh` (Vulkan), and for his voice Piper (`scripts/install-voice.sh`, about 210 MB) and PipeWire's `pw-play`. Data lives in `~/.local/share/heybmo`.

Clone the repository into `~/.config/dms/plugins/heyBMO`, run `npm install` there (the MCP server's dependencies), enable heyBMO in DMS's plugin settings and bind `dms ipc call heybmo toggle` to a key. `scripts/heybmo` is the terminal command: link it onto your `PATH`. More in [CONTRIBUTING.md](CONTRIBUTING.md).

## How it is built

The plugin (`qml/`) draws BMO and the chat; a local daemon (`daemon/`) keeps the conversation with the brain in use and talks to the chat over a Unix socket; an MCP server (`mcp/`) gives the model its tools. [ARCHITECTURE.md](ARCHITECTURE.md) explains the layers, the protocol and the life of a reply.

Details, order and open questions: [ROADMAP.md](ROADMAP.md).

## License

[MIT](LICENSE) © lung595, for the code and the docs.

heyBMO is a fan project. BMO and _Adventure Time_ belong to Cartoon Network. No art or audio from the show is in this repository. BMO's voice (`assets/voice/bmo.onnx`) is a fan-made Piper voice by brenpoly, MIT: see [its credits](assets/voice/README.md).

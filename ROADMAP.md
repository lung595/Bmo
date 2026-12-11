# Roadmap

Ideas, not promises, and no dates. The sections come in this order, each one built, tested and reviewed before the next. Bmo uses the network only to reach the Claude API, and only when you call it.

## Design

- [x] The states to show: idle, listening, thinking, speaking, waiting for a reply, error.
- [x] Three directions for the Island and the chat: native Island, Console, Companion.
- [ ] Pick one direction, then port it to QML.

## The face in the Island

- [ ] An animated face in the Island with its states. Always visible (default) or only when called.
- [ ] The open Island: a chat with the transcript, the reply as it streams, confirmation cards and a text field.
- [ ] Idle life: blinks, sleep, a dance when music plays, a reaction to notifications.
- [ ] Battery swap: when the battery is under the DMS critical threshold and the charger is plugged in, Bmo changes its batteries.

## The brain

- [ ] A local Python daemon on the Claude Messages API, with prompt caching. The model is picked in the settings (default `claude-opus-5-5`).
- [ ] A new conversation after 10 minutes idle; long chats are compacted.
- [ ] Memory in local files, shown and erased from the settings.

## Inputs

- [ ] A niri shortcut: press to talk, press again to stop.
- [ ] `bmo "..."` from a terminal.
- [ ] Typing in the open Island.

## Tools and permissions

- [ ] Media: Feishin, Jellyfin Desktop, Jellyseerr.
- [ ] Apps and niri windows, system settings.
- [ ] Terminal and files.
- [ ] The screen, web search, clipboard, timers and reminders.
- [ ] Safe actions run at once. Files, shell, power and downloads ask with a *Yes* / *No* card in the Island, or a spoken "yes".

## Voice

- [ ] Spoken replies with a local voice model. Voice models are downloaded, never stored in this repository.
- [ ] A French voice: still open.

## Waiting on Dux Modular Shell

DMS 2.1 has no plugin interface for the Island. `IslandActivityService` (on dux-shell `master`, in no release yet) lets plugins publish their own live activities: Bmo uses it as soon as a release has it. Until then, Bmo can borrow an Island sheet the way Sands does, checked before each use and given back after.

## Later

- **A local model** (Ollama) as an option beside Claude.
- **Driving other plugins** through a generic DMS IPC tool.

# Changelog

All notable changes to Bmo are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/).

## Unreleased

### Added

- The repository: README, roadmap, changelog and MIT license. No plugin code yet.
- Roadmap: the rendering choice (3D toon in Qt Quick 3D), the 3D model step, tiredness on low battery, and the battery swap in detail.
- `assets/models/bmo-realistic`: the fan-made BMO (Realistic) model by mikeinel (CC BY 4.0), with its textures and an idle animation.
- A first Island prototype: `dms ipc call bmo toggle` shows the 3D Bmo, looping one clip, in the Island. DMS 2.1 has no plugin face for the Island, so Bmo borrows the power menu sheet and gives it back when the Island closes. The model is read from a local build (`~/.local/share/bmo/qml`) for now.
- A 2D look for the Island, drawn like the show in a QML Canvas: flat fills, black ink, poses held on twos. The box is projected, so it turns in volume. Bmo breathes, blinks and waves every 8 s. `dms ipc call bmo look 2d|3d` switches between the 2D drawing and the 3D model; 2D is the default. The arms leave the middle of the O of the side lettering, and the hands are the arm's own end split into three short round lobes.
- The 2D Bmo has slightly rounded corners, buttons that stand out of the face, and feet like the show's (a short boot with a round toe).
- The battery swap, first pass (blocking): `dms ipc call bmo swap` opens the Island and plays it. Bmo catches two new batteries, sets them down, turns round, opens the hatch, throws the old ones over his shoulder, falls flat on his back with a black screen, snaps the new ones in, flickers back on and jumps up happy. The trigger on a real charger plug comes after the passes are approved.

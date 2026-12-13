---
name: dms
description: Dux Modular Shell (DMS, formerly DankMaterialShell), the bar and shell around the desktop - its IPC, notifications, do-not-disturb, theme, wallpaper, restarting it.
---

# DMS, the shell

DMS (Dux Modular Shell, formerly DankMaterialShell; the `dms` command) draws the bar, the Island where BMO lives, the notifications, the launcher and
the settings, on Quickshell.

## Talk to it

- `dms ipc show` lists every target and function. Call one with `dms ipc call <target> <function> [args]`.
- Read-only calls run at once (`get…`, `list`, `status`): `dms ipc call theme getMode`,
  `dms ipc call wallpaper get`, `dms ipc call powerprofile status`.
- Prefer BMO's own tools when there is one: `volume`, `media_control`, `screen` (brightness, night light),
  `power_profile`, `notifications` (read, send, do-not-disturb), `wifi`, `bluetooth`.

## Common asks (they ask the user)

- Dark or light: `dms ipc call theme toggle` (or `dark`, `light`).
- Wallpaper: `dms ipc call wallpaper set <absolute path>`, `next`, `prev`.
- Notification center: `dms ipc call notifications open`; clear them all: `clearAll` (only when asked).
- Something looks stuck: `dms restart` restarts the shell (BMO comes back with it). Say so before.

## Files

- Settings: `~/.config/dms/settings.json` (DMS writes it; change it through its settings, not by hand).
- Plugins: `~/.config/dms/plugins` (BMO is the heyBMO plugin there: never edit it).
- Health check: `dms doctor`.

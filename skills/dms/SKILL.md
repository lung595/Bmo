---
name: dms
description: Dux Modular Shell (DMS, formerly DankMaterialShell), the bar and shell around the desktop - its IPC, notifications, do-not-disturb, theme, wallpaper, restarting it.
---

# DMS, the shell

DMS (Dux Modular Shell, formerly DankMaterialShell; the `dms` command) draws the bar, the Island where BMO lives, the notifications, the launcher and
the settings, on Quickshell.

## Talk to it

- The `dms_ipc` tool, never `run_shell`: your prompt lists the targets; a target alone gives its guide (what each
  function does, its arguments, the answers that mean it failed, how to check). Then call it with the function and
  its arguments in order; a text with spaces is one argument (`start` `["30 min lasagnes"]`).
- A call that answers "No timer", not found or an error did nothing: read the guide it gives, retry once with the
  right call, then say what went wrong. Say done only when the answer or the state read back shows it.
- Read-only calls run at once (`get…`, `list`, `status`): `theme getMode`, `wallpaper get`,
  `powerprofile status`. A plugin installed but off: `plugins enable <id>`, after asking.
- Prefer BMO's own tools when there is one: `volume`, `media_control`, `screen` (brightness, night light),
  `power_profile`, `pc_power` (lock, sleep, restart, shut down), `notifications` (read, send, do-not-disturb),
  `wifi`, `bluetooth`.

## Common asks (they ask the user)

- Dark or light: `theme toggle` (or `dark`, `light`).
- Wallpaper: `wallpaper set <absolute path>`, `next`, `prev`.
- Notification center: `notifications open`; clear them all: `clearAll` (only when asked).
- A timer: the timer plugin's guide (Sands: `smartTimer start "30 min lasagnes"`, never `add` to start one). No Sands:
  `dms_ipc plugins install smartTimer` (a card asks). A reminder of BMO's (`bmo-timer-…`) still waiting once Sands is
  there: start it in Sands for the time left, check `status`, then `systemctl --user stop bmo-timer-<n>.timer`.
- Something looks stuck: `dms restart` restarts the shell (BMO comes back with it). Say so before.

## Files

- Settings: `~/.config/dms/settings.json` (DMS writes it; change it through its settings, not by hand).
- Plugins: `~/.config/dms/plugins` (BMO is the heyBMO plugin there: never edit it).
- Health check: `dms doctor`.

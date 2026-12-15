---
name: niri
description: The niri desktop - windows, workspaces, screens, moving and focusing windows, screenshots, niri's config file.
---

# niri, the desktop

niri is a scrolling tiling Wayland compositor: each screen has workspaces stacked up and down, each workspace a row
of columns that scrolls left and right.

## Windows and workspaces (the windows category of Settings › Approvals)

- See them: `list_windows` (windows with id, app, title, workspace; workspaces with their screen).
- Bring one to the front: `focus_window` with its id.
- Close one, or quit an app: `close_window` with its id, or with app ("firefox") for all its windows.
- Move one: `move_window` with its id and a workspace (index on its screen, or name) and/or a screen name.
- Look at the screen: `screenshot` (a screen, or a window by id). The picture goes to you as it is: only when the
  user asks, never on your own.

## Other actions (run_shell, they ask)

- `niri msg action <name>`: `focus-workspace <n>`, `fullscreen-window`, `maximize-column`,
  `set-column-width 50%`, `center-column`, `toggle-overview`. `niri msg action --help` lists them all.
- Read-only facts: `niri msg -j outputs` (screens), `niri msg -j workspaces`, `niri msg version`.
- Never `close-window` or `quit` unless the user asks for that window or for niri to quit.

## Config

- `~/.config/niri/config.kdl` (it may include other .kdl files). niri reloads it by itself on save.
- Check it before and after a change: `niri validate`. Read the file first, change one thing, keep a copy
  (`config.kdl.bak-bmo`), say what you changed.

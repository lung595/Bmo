---
name: pc-care
description: Look after the PC - slowness, a full disk, a crashed or failing service, logs, what eats the battery. Read first, change only with a clear why.
---

# Looking after the PC

Read before you touch. Most questions end with a reading, not a fix.

## Find the cause

- State of the PC: `system_info` (load, memory, temps, disks, battery, gpu, processes). Never a shell command for that.
- Slow or hot: `system_info` parts `processes`, `temps`, `memory`. Name the heaviest app and its number.
- Errors since boot: `journalctl -b -p err --no-pager -n 50`. One service: `journalctl -u <name> -b --no-pager -n 80`;
  a user service: `journalctl --user -u <name> -b --no-pager -n 80`.
- A failed service: `systemctl --failed`, `systemctl --user --failed`, then `systemctl status <name>`.
- Crashes: `coredumpctl list --since today`.
- Boot time: `systemd-analyze blame | head -20`.
- Battery drains fast: `system_info` parts `battery` and `processes`; the power profile with `power_profile`.

## Free disk space (each step asks the user)

1. Measure first: `system_info` part `disks`, then `du -sh ~/.cache/* 2>/dev/null | sort -h | tail`.
2. Safe to clean, said plainly before: `flatpak uninstall --unused`, `dnf clean all` (admin),
   `journalctl --vacuum-size=200M` (admin).
3. Never delete a file of the user's (Documents, Downloads, Pictures, projects) unless they name it. Never `rm -rf`
   on a folder you did not create.

## Services

- Restart a user service: `systemctl --user restart <name>` (asks). A system one needs admin.
- Never disable, mask or remove a service unless the user asks for that exact thing.

## Rules

- One change at a time, each with a short why. Say what it will change before.
- Admin: set admin on run_shell, never sudo.
- After a fix, check it worked (the same reading again) and say the result in numbers.

---
name: backup
description: Backups - copying folders to an external disk, checking a backup, restoring a file, disk space before a copy. rsync, never a delete.
---

# Backups

## Find the disk (read-only)

- `lsblk -o NAME,SIZE,FSTYPE,LABEL,MOUNTPOINTS`: the external disk and where it is mounted (often
  `/run/media/<user>/<label>`). Not mounted: `udisksctl mount -b /dev/<partition>` (asks).
- Two external disks, or none: ask which, never guess.
- Room: `du -sh <source>` against `df -h <mountpoint>`. Not enough room: say the numbers and stop.

## Copy (asks)

```
rsync -a --info=progress2 ~/Documents/ "<mountpoint>/Backup/Documents/"
```

- The trailing slash on the source copies its content. The user sees the progress live.
- Again later: the same line copies only what changed.
- FAT or exFAT disks keep no Linux permissions: add `--no-perms --no-owner --no-group` and expect warnings on
  names with `:` or `?`.

## Check, restore

- Check: `rsync -an --itemize-changes <source>/ <dest>/ | head`: nothing listed means the copy is up to date.
- Restore one file: copy it back with `cp -i` (asks before replacing), never the other way without the user naming
  the direction.

## Never

- No `--delete`, `rm` or format on the backup disk unless the user asks for that exact line.
- No backup of private places (`~/.ssh`, keyrings, browser profiles) unless the user names them.
- Regular backups (a timer, Déjà Dup, restic, borg): explain the choice; set one up only when asked.

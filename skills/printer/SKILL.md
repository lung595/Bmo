---
name: printer
description: Printers and scanning - a printer that does not print, the queue, adding a printer, printing a file. CUPS (lpstat, lp, lpadmin).
---

# Printers

CUPS runs them. "This PC" in your prompt lists the printers.

## It does not print (read-only first)

1. `lpstat -p -d`: each printer, enabled or disabled, and why (unplugged, paused, out of paper).
2. `lpstat -o`: the jobs waiting.
3. `systemctl status cups --no-pager`: is CUPS running?
4. A USB printer: `lsusb`; a network one: `lpstat -v` for its address, then `ping -c 2 -W 2 <host>`.
5. Errors: `journalctl -u cups -b --no-pager -n 50`.

## Fix (each asks)

- Disabled after an error: `cupsenable <printer>` (and `cupsaccept <printer>` if it refuses jobs).
- Stuck jobs: `cancel <job-id>`; all of one printer's: `cancel -a <printer>`. Say how many first.
- CUPS stopped: `systemctl restart cups` (admin).

## Add a printer

- Most network printers are found by themselves (IPP Everywhere): `lpstat -e` lists them;
  `lpadmin -p <name> -E -v <uri> -m everywhere` (admin) adds one.
- A USB printer that needs a driver: name the package (`dnf search <brand>`), install only with the user's yes.

## Print

- `lp -d <printer> <file>`; pages: `-P 1-3`; copies: `-n 2`; both sides: `-o sides=two-sided-long-edge`.
- Scanning: `scanimage -L` lists scanners; the GNOME app Document Scanner (simple-scan) is easier for the user.

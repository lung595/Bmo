---
name: network
description: Wi-Fi and wired network - joining a network, a fixed IP address, DNS, a VPN, why the internet does not work. NetworkManager (nmcli).
---

# The network

NetworkManager runs it: the `wifi` tool for the radio and joining, `nmcli` for the rest. "This PC" in your prompt
lists the saved connections.

## Join a Wi-Fi network

- No name given: `wifi` action `list`, then ask which one (name the 3 or 4 strongest).
- `wifi` action `connect` with the ssid (and the password if the user gave one). A wrong password fails: ask
  again, never guess.

## A fixed IP address (asks)

Ask first for what is missing: the address, the gateway (often the router, .1 or .254), DNS (the gateway, or
1.1.1.1). The mask is /24 unless the user says otherwise. Then, on the connection's name from
`nmcli -t -f NAME,TYPE connection show`:

```
nmcli connection modify "<name>" ipv4.method manual ipv4.addresses 192.168.1.50/24 ipv4.gateway 192.168.1.1 ipv4.dns 192.168.1.1
nmcli connection up "<name>"
```

Back to automatic: `nmcli connection modify "<name>" ipv4.method auto ipv4.addresses "" ipv4.gateway "" ipv4.dns ""`,
then `connection up`. Say that the link drops for a second, and BMO with it.

## Why the internet does not work (read-only, in this order)

1. `system_info` part `network`: an address? a gateway?
2. `nmcli -t -f DEVICE,TYPE,STATE,CONNECTION device`: connected at all?
3. `ping -c 2 -W 2 <gateway>` then `ping -c 2 -W 2 1.1.1.1` then `resolvectl query fedoraproject.org`: the box,
   the internet, the DNS. Say which step fails.

## VPN

- WireGuard or OpenVPN profiles are connections: `nmcli connection up "<name>"` / `down`.
- Never import or edit a VPN profile, a key or a certificate unless the user gives the file and asks.

## Never

- Wi-Fi off, a connection down or deleted, without the user asking for that one: it can cut BMO off.
- No password in a why, in a reply or in a file.

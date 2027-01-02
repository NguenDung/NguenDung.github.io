---
title: "TryHackMe — Network Services: Auditing SMB, Telnet & FTP Exposure"
description: "Enumerating legacy network daemons systematically and replacing cleartext protocols with SSH, SFTP, and signed SMBv3."
pubDate: "2025-11-24"
slug: "thm-network-services-smb-telnet-ftp-hardening"
category: "Linux"
series: "tryhackme"
seriesOrder: 11
difficulty: "Beginner"
tags: ["tryhackme","networking","nmap","linux","blue-team"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 5
---

Internal network segments rarely fail because of zero-days; they fail because a forgotten lab host still answers on `8012/tcp` with `telnetd` or serves an unauthenticated `IPC$` share while everyone assumes the perimeter firewall is enough. Working through TryHackMe's **Network Services** room highlights how **SMB**, **Telnet**, and **FTP** leak credentials, configuration backups, and interactive shells in minutes when legacy defaults stay enabled. Below is a repeatable workflow for enumerating non-standard ports, inspecting cleartext exposure on the wire, and locking the host down to SSH/SFTP and signed SMBv3.

![Suisei Intro](/assets/images/markdown/suii.gif)

---

## Finding Non-Standard Listeners Before Banner Grabbing

Scanning only the top 1,000 ports misses half the internal services that matter. Administrators routinely move Telnet or FTP onto high ports (`8012`, `2121`, `2323`) for "security through obscurity," or leave legacy Samba daemons bound on both `139/tcp` (NetBIOS session service) and `445/tcp` (direct SMB over TCP). Start with a full or targeted port discovery sweep, then run version detection and protocol-specific NSE scripts against every open socket:

```bash
# Discover non-standard ports first, then probe banners, anonymous FTP, and SMB dialects
nmap -sS -p- --min-rate 2000 10.10.55.14
nmap -sV -p 21,23,139,445,8012 \
  --script=ftp-anon,smb-protocols,smb-security-mode,telnet-ntlm-info \
  10.10.55.14

# Test unauthenticated SMB share listing and RPC null-session enumeration
smbclient -N -L //10.10.55.14
rpcclient -U "" -N 10.10.55.14 -c "enumdomusers; querydominfo"
```

Typical lab output immediately exposes multiple stacked misconfigurations:

```text
PORT     STATE SERVICE VERSION
21/tcp   open  ftp     vsftpd 3.0.3 (Anonymous FTP login allowed)
139/tcp  open  netbios-ssn Samba smbd 3.X - 4.X
445/tcp  open  netbios-ssn Samba smbd 4.7.6-Ubuntu
8012/tcp open  telnet  Linux telnetd
| smb-security-mode:
|   authentication_level: user
|   message_signing: disabled (dangerous, but default)
```

Notice what `rpcclient -U "" -N` and `smb-security-mode` tell us beyond "SMB is open." When Samba allows unauthenticated connections to `IPC$` (`restrict anonymous = 0`), a client can query SAMR and LSARPC pipes to enumerate local user accounts and group memberships before guessing a single password. Meanwhile, `message_signing: disabled` means SMB packets carry no cryptographic HMAC/CMAC integrity tag, leaving clients on the same L2/L3 segment exposed to NTLM relay and in-transit payload modification.

---

## Protocol Mechanics: Dual-Socket FTP, Telnet IAC, and Unsigned SMB

To understand why these three services are risky even on segmented internal VLANs, look at how their connections actually move across the wire:

```text
[Client] ──(21/tcp Control: USER/PASS/PASV)──────────► [vsftpd]
   │                                                      │
   └───────(Ephemeral Data Port, e.g. 41208/tcp: RETR)────┘  <-- Cleartext credentials + files

[Client] ──(445/tcp SMB2/3 Negotiate: Signing=Optional)──► [smbd]
   ▲                                                          │
   └── Passive observer sniffs NTLMv2 / Relayer tampers payload ──┘
```

Plain FTP splits control and data across two separate TCP connections. Credentials (`USER` and `PASS`) cross `21/tcp` in ASCII, while directory listings (`LIST`) and file transfers (`RETR`, `STOR`) open a second ephemeral TCP socket negotiated via `PORT` (active mode, server connects back to client) or `PASV` (passive mode, server opens a random high port). Unless explicit TLS (`AUTH TLS` / FTPS) wraps both channels, any passive tap on a SPAN port or compromised host in the same broadcast domain captures both passwords and transferred artifacts intact.

Telnet is even simpler: it operates as a raw TCP byte stream interleaved with `0xFF` (`IAC`, Interpret As Command) option-negotiation sequences (`WILL ECHO`, `DO LINEMODE`). Every login prompt, password character, and shell command travels unencrypted. From an authorized lab capture, a single `tshark` filter extracts credentials and shell activity directly:

```bash
# Extract cleartext FTP logins and Telnet keystrokes from an authorized lab capture
tshark -r lab_internal.pcapng \
  -Y 'ftp.request.command == "USER" || ftp.request.command == "PASS" || telnet.data' \
  -T fields -e frame.number -e ip.src -e ftp.request.command -e ftp.request.arg -e telnet.data
```

In a real capture, `USER`, `PASS`, and `telnet.data` print verbatim without cracking hashes or breaking key exchange.

---

## Subtle Audit Edge Cases

A few non-obvious behaviors trip up beginners when auditing or testing these services:

- **Silent guest fallback in Samba:** If `smb.conf` sets `map to guest = Bad User`, supplying a nonexistent username doesn't trigger an authentication failure—Samba silently maps the session to the `guest` account (`nobody`). Analysts checking auth logs for failed logins miss unauthorized share reads completely.
- **Telnet banner truncation with raw `nc`:** Connecting to a Telnet port with `netcat` often prints unreadable characters or hangs before the login prompt because `telnetd` waits for `IAC` option acknowledgments (`WILL`/`WONT`/`DO`/`DONT`). Always verify suspicious high ports with `telnet <ip> <port>` or `nmap -sV` rather than assuming raw `nc` represents the true banner.
- **`PASV` NAT leakage on FTP:** Legacy FTP servers behind NAT sometimes embed their internal RFC 1918 IP inside `227 Entering Passive Mode (10,x,x,x,p1,p2)` responses, revealing internal addressing while forcing firewall admins to open overly broad ephemeral port ranges.

---

## Retiring Cleartext Daemons and Enforcing Signed SMBv3

Fixing this stack cleanly means removing Telnet and plain FTP altogether, migrating file transfers to OpenSSH `internal-sftp`, and locking Samba to signed, encrypted SMBv3.

First, update `/etc/samba/smb.conf` to drop SMBv1/SMBv2 negotiation, mandate message signing (`server signing = mandatory`), require SMBv3 encryption (`smb encrypt = required`), and disable anonymous `IPC$` enumeration:

```ini
[global]
   workgroup = WORKGROUP
   server min protocol = SMB3
   server signing = mandatory
   smb encrypt = required
   map to guest = Never
   restrict anonymous = 2

[team-artifacts]
   path = /srv/samba/team-artifacts
   browseable = yes
   read only = no
   guest ok = no
   valid users = @ops-group
   create mask = 0640
   directory mask = 0750
```

Next, stop and mask `telnet.socket` and `vsftpd.service` so neither a package upgrade nor a socket-activation trigger can silently revive them. Use OpenSSH's built-in `Subsystem sftp internal-sftp` paired with `ChrootDirectory` and `ForceCommand internal-sftp` for transfer-only service accounts, then validate the live daemon state:

```bash
# Disable and mask legacy daemons, verify Samba config, and audit listening sockets
sudo systemctl disable --now telnet.socket vsftpd.service
sudo systemctl mask telnet.socket
testparm -s 2>/dev/null | grep -iE "min protocol|signing|encrypt|guest|restrict"
sudo systemctl restart smbd && ss -tulpn | grep -E ":(21|22|23|445|8012)\b"
```

Re-run `nmap -sV -p 22,445 --script=smb-protocols,smb-security-mode <target>` after the restart and verify two lines in the output: `SMB 3.1.1` as the negotiated dialect and `message_signing: required`.

---

## Production Hardening & Detection Guardrails

Once the host configuration is clean, add network-level and monitoring guardrails so regressions surface immediately:

- **Host firewall scoping:** Restrict `445/tcp` in `nftables` or `ufw` to explicit workstation/admin CIDRs (`ufw allow from 10.20.0.0/24 to any port 445 proto tcp`) instead of exposing SMB to every internal VLAN.
- **SFTP confinement:** Require Ed25519 keys (`PasswordAuthentication no`) in `/etc/ssh/sshd_config` and lock dedicated transfer users with `AllowTcpForwarding no` and `X11Forwarding no`.
- **Telemetry checks:** Alert in Zeek or Suricata whenever any internal host negotiates `NT LM 0.12` (SMBv1), sends unencrypted `FTP USER` commands, or spawns a listener on `23/tcp` or non-standard ports matching `telnet` protocols.

---

## Thanks for reading!

Retire those cleartext ports and keep your segments quiet — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/linux/suimaid.gif)

---
title: "Hack The Box Tier 0 — Meow & Fawn (Telnet & FTP Hygiene)"
description: "Starting Point Tier 0 notes for HTB Meow and Fawn: VPN checks, nmap service discovery, unauthenticated Telnet, and anonymous FTP misconfigurations."
pubDate: "2024-07-09"
slug: "htb-tier0-meow-and-fawn"
category: "Linux"
series: "hackthebox"
seriesOrder: 1
difficulty: "Beginner"
tags: ["hackthebox", "networking", "recon", "linux", "nmap", "ssh"]
officialUrl: "https://app.hackthebox.com/starting-point"
comments: true
readingTime: 5
---

Most first-time Hack The Box troubleshooting has nothing to do with exploitation—it happens when `nmap` quietly sends probes out `eth0` instead of `tun0` and reports every port filtered. Once your OpenVPN tunnel is verified, **Meow** and **Fawn** strip away all web and application complexity to focus on two foundational 1970s protocols—Telnet (`23/tcp`) and FTP (`21/tcp`)—that still appear in embedded appliance audits and legacy enterprise VLANs.

![Suisei Linux](/assets/images/natas/suipad.gif)

## Tunnel Routing & Packet-Path Verification

Before touching any target IP, verify that the kernel actually holds a route through your VPN interface (`tun0`) and check whether ICMP echo replies return cleanly. A dropped tunnel or overlapping corporate subnet causes silent packet loss that mimics a host firewall.

```bash
# Confirm tun0 is UP, inspect the exact egress route, and test latency
ip -brief addr show tun0
# tun0             UP             10.10.14.22/23

ip route get 10.129.1.17
# 10.129.1.17 dev tun0 src 10.10.14.22 uid 1000

ping -c 2 10.129.1.17
```

Two subtle edge cases appear early in lab and internal assessments:
- **ICMP suppression and MTU mismatches:** Hosts behind strict host firewalls drop `ICMP Type 8` echo requests, causing `nmap` host discovery to skip the target unless you pass `-Pn`. Meanwhile, encapsulated OpenVPN packets lower effective path MTU (typically 1360–1420 bytes rather than 1500); if PMTUD fails across a misconfigured gateway, small SYN probes succeed while larger TLS or SMB payloads silently stall.
- **Unprivileged vs. raw SYN scans:** Running `nmap` without `CAP_NET_RAW` (or `sudo`) falls back from a half-open SYN scan (`-sS`) to a full TCP `connect()` scan (`-sT`), completing the three-way handshake and generating noisy accept-loop logs on every listening service.

Once reachability is solid, run a full-port sweep (`-p-`) with default NSE scripts (`-sC`, which restricts itself to non-intrusive discovery scripts) and banner/version probing (`-sV`).

## Meow: Telnet's Cleartext Byte Stream (`23/tcp`)

Scanning **Meow** reveals a single remote-administration daemon listening on TCP port 23:

```bash
sudo nmap -sS -sC -sV -p- --min-rate 2000 10.129.1.17
# PORT   STATE SERVICE VERSION
# 23/tcp open  telnet  Linux telnetd
```

Telnet operates over a raw TCP byte stream using the **Network Virtual Terminal (NVT)** specification. Before any login prompt renders, client and server exchange `IAC` (*Interpret As Command*, byte `0xFF`) option-negotiation sequences (`DO`, `DONT`, `WILL`, `WONT`) to agree on terminal type, echo behavior, and window size. There is **no cryptographic handshake**, **no integrity MAC**, and **no host-key pinning**.

Connecting directly confirms the misconfiguration:

```bash
telnet 10.129.1.17
# Trying 10.129.1.17...
# Connected to 10.129.1.17.
# Ubuntu 20.04.2 LTS
# Meow login: root
# root@Meow:~# id
# uid=0(root) gid=0(root) groups=0(root)
```

Typing `root` skips password verification entirely and drops straight into `uid=0`. From a defender's standpoint, two separate failures overlap here:

1. **Unauthenticated privileged account:** Embedded appliances and lab images occasionally ship with empty password hashes (`root::` in `/etc/passwd` or `/etc/shadow`) paired with PAM `nullok` settings, letting `login` bypass authentication checks completely.
2. **Wire-level exposure:** Even if a strong password were enforced, Telnet's character-at-a-time echo mode transmits every keystroke in its own TCP packet. Anyone positioned on the same broadcast domain or upstream span port can reconstruct the entire session—keystroke timing, credentials, environment variables, and stdout—with a single `tshark` capture:

```bash
# Inspect cleartext Telnet payloads in a lab packet capture
tshark -i tun0 -f "tcp port 23" -Y "telnet.data" -T fields -e ip.src -e telnet.data
```

## Fawn: FTP's Dual-Channel State Machine (`21/tcp`)

Moving to **Fawn**, `nmap` identifies `vsftpd 3.0.3` on TCP port 21 and automatically tests anonymous authentication via the `ftp-anon` NSE script:

```bash
sudo nmap -sS -sC -sV -p- --min-rate 2000 10.129.1.18
# PORT   STATE SERVICE VERSION
# 21/tcp open  ftp     vsftpd 3.0.3
# | ftp-anon: Anonymous FTP login allowed (FTP code 230)
# | -rw-r--r--    1 0        0              32 Jun 04  2021 flag.txt
# |_ftp-syst: STAT status: ...
```

Unlike single-socket protocols, plain FTP splits control and data across separate TCP connections:

```text
Client (10.10.14.22)                        Fawn vsftpd (10.129.1.18)
  |--- TCP Control: USER anonymous / PASS --->|  Port 21/tcp (Cleartext commands)
  |<-- 230 Login successful ------------------|
  |--- PASV --------------------------------->|
  |<-- 227 Entering Passive Mode (ip,p1,p2) --|  Port = p1*256 + p2
  |--- TCP Data: RETR flag.txt -------------->|  Ephemeral Port (Cleartext payload)
```

That dual-channel architecture explains why FTP causes recurring firewall headaches as well as security risks. In **Active mode (`PORT`)**, the client opens a listener and asks the server to connect back from `20/tcp`, which fails behind client NAT. In **Passive mode (`PASV`)**, the server opens an ephemeral port (`p1 * 256 + p2`) for the file transfer, requiring either stateful FTP connection-tracking (`nf_conntrack_ftp`) or a wide ephemeral firewall allowance. FTP replies also follow three-digit status classes: `2xx` indicates completed actions (such as `230 Login successful` or `226 Transfer complete`), `3xx` requests the next authentication step (`331 Please specify the password`), and `5xx` signals permanent rejection.

Logging in as `anonymous` confirms read access to the FTP root:

```bash
ftp 10.129.1.18
# Name (10.129.1.18:kali): anonymous
# 331 Please specify the password.
# Password: <enter>
# 230 Login successful.
# ftp> ls -la
# -rw-r--r--    1 0        0              32 Jun 04  2021 flag.txt
# ftp> get flag.txt
# 226 Transfer complete.
```

In real engagements, always check whether anonymous write access (`anon_upload_enable=YES` in `vsftpd.conf`) is also active alongside read access—writable anonymous FTP turns a public server into an unauthenticated malware dropbox or disk-exhaustion target. Even if `anonymous_enable=NO` were set, plain FTP still sends `USER` and `PASS` in cleartext over `21/tcp`, and file contents traverse the data channel unencrypted.

## Production Baselines: SSH, SFTP Chroots & Wire Verification

Remediation means replacing cleartext administration and file-transfer daemons with OpenSSH (`22/tcp`), which multiplexes terminal sessions and `SFTP` file transfers over a single encrypted channel without extra passive data ports:

```ini
# /etc/ssh/sshd_config — Key-only SSH + chrooted SFTP
PermitRootLogin no
PasswordAuthentication no
PubkeyAuthentication yes
AllowUsers deploy_ops sftp_ingest
Subsystem sftp internal-sftp

Match User sftp_ingest
    ChrootDirectory /srv/sftp/ingest
    ForceCommand internal-sftp
    AllowTcpForwarding no
    X11Forwarding no
```

One classic operational failure mode when deploying `ChrootDirectory`: OpenSSH strictly requires `/srv/sftp/ingest` (and every parent directory up to `/`) to be owned by `root:root` with permissions no looser than `0755`. If you assign ownership of the chroot directory itself to `sftp_ingest`, `sshd` immediately drops the connection with `fatal: bad ownership or modes for chroot directory`. Create a writable `upload/` subdirectory inside it owned by `sftp_ingest` instead.

If a legacy industrial client strictly forces `vsftpd`, disable anonymous logins and enforce TLS (`FTPS`) on both control and data sockets:

```ini
# /etc/vsftpd.conf — Hardened FTPS fallback when SFTP is unsupported
anonymous_enable=NO
local_enable=YES
chroot_local_user=YES
ssl_enable=YES
allow_anon_ssl=NO
force_local_logins_ssl=YES
force_local_data_ssl=YES
require_ssl_reuse=YES
```

Finally, purge `telnetd` (`systemctl disable --now telnet.socket && sudo apt purge -y telnetd`), verify listening sockets with `ss -tlnp`, and confirm `nmap` no longer detects `23/tcp` or unencrypted `ftp-anon` access.

Until next time — **Otsumachi!! 💙☄️✨**

![Wah](/assets/images/utumno/sui.gif)

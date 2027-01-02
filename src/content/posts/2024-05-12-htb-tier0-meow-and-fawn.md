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
readingTime: 4
---

Halloo, **SuiiKawaii** dessu!! ✨ **Meow** and **Fawn** are the very first boxes in Hack The Box Starting Point Tier 0. Even though they take minutes to solve, they establish the exact lab workflow you will reuse on every Linux target—from verifying your OpenVPN tunnel (`tun0`) to recognizing why legacy unauthenticated protocols remain instant security incidents.

![Suisei Linux](/assets/images/natas/suipad.gif)

## Lab Setup & Tunnel Diagnostics

Before scanning any HTB IP, confirm your VPN interface (`tun0`) is up and routing packets toward the lab subnet. Many early troubleshooting headaches happen when `nmap` sends packets out `eth0` instead of `tun0` or hits a stale VPN session.

```bash
# Confirm tun0 interface, kernel route, and ICMP reachability
ip -brief addr show tun0
# tun0             UP             10.10.14.22/23

ip route get 10.129.1.17
# 10.129.1.17 dev tun0 src 10.10.14.22 uid 1000

ping -c 2 10.129.1.17
```

Once ICMP responds cleanly (keep in mind later boxes drop ICMP, requiring `-Pn` in `nmap`), run a full TCP port sweep with default NSE scripts (`-sC`) and service fingerprinting (`-sV`).

## Meow: Unauthenticated Telnet (`23/tcp`)

Scanning **Meow** exposes a single legacy remote-administration service listening on TCP port 23:

```bash
nmap -sC -sV -p- --min-rate 2000 10.129.1.17
# PORT   STATE SERVICE VERSION
# 23/tcp open  telnet  Linux telnetd
```

Telnet (`23/tcp`) predates modern cryptographic transport: every login prompt, password, and interactive shell command travels in **plaintext** across the network. Worse still, legacy embedded appliances and misconfigured lab VMs often leave administrative accounts with empty passwords or vendor-default credentials.

Connecting with a standard Telnet client verifies the exposure directly:

```bash
telnet 10.129.1.17
# Trying 10.129.1.17...
# Connected to 10.129.1.17.
# Ubuntu 20.04.2 LTS
# Meow login: root
# root@Meow:~# id
# uid=0(root) gid=0(root) groups=0(root)
# root@Meow:~# ls -la
# flag.txt  snap
```

Entering `root` drops straight into a privileged shell with zero password or key verification. On a shared LAN or routed enterprise segment, a passive observer running `tcpdump` or Wireshark sees every byte of that session—because Telnet provides neither encryption nor host-key authentication to warn users about man-in-the-middle interception.

## Fawn: Anonymous FTP (`21/tcp`)

Moving to **Fawn**, service enumeration immediately flags another classic legacy exposure on TCP port 21—this time revealed directly by `nmap`'s `ftp-anon` script (`-sC`) alongside the daemon banner:

```bash
nmap -sC -sV -p- --min-rate 2000 10.129.1.18
# PORT   STATE SERVICE VERSION
# 21/tcp open  ftp     vsftpd 3.0.3
# | ftp-anon: Anonymous FTP login allowed (FTP code 230)
# | -rw-r--r--    1 0        0              32 Jun 04  2021 flag.txt
# |_ftp-syst: STAT status: ...

ftp 10.129.1.18
# Name (10.129.1.18:kali): anonymous
# 331 Please specify the password.
# Password: <enter>
# 230 Login successful.
# ftp> ls -la
# -rw-r--r--    1 0        0              32 Jun 04  2021 flag.txt
# ftp> get flag.txt
# 226 Transfer complete.
# ftp> bye
```

Notice two separate security issues on Fawn:

1. **Unauthenticated read access:** `vsftpd 3.0.3` is configured with `anonymous_enable=YES`, allowing any client to log in as `anonymous` (or `ftp`) without credentials and download files from the FTP root.
2. **Cleartext dual-channel transport:** Plain FTP transmits both control commands (`USER`, `PASS` on `21/tcp`) and file payloads (on passive/active data ports) unencrypted. Even after disabling anonymous logins, plain FTP exposes valid user credentials to wire sniffing unless wrapped in TLS (**FTPS**) or replaced with **SFTP**.

## Hardening & Remediation Notes

Both Meow and Fawn illustrate why modern Linux server baselines disable Telnet and anonymous FTP immediately at provisioning time:

```ini
# /etc/ssh/sshd_config — Replace Telnet with key-authenticated SSH + SFTP
PermitRootLogin no
PasswordAuthentication no
PubkeyAuthentication yes
AllowUsers deploy_ops
Subsystem sftp internal-sftp

# /etc/vsftpd.conf — If FTP is strictly required for legacy clients, enforce TLS and disable anon
anonymous_enable=NO
local_enable=YES
ssl_enable=YES
allow_anon_ssl=NO
force_local_logins_ssl=YES
force_local_data_ssl=YES
```

In production environments, purge `telnetd` completely (`systemctl disable --now telnet.socket && apt purge -y telnetd`), enforce host-key-verified SSH on `22/tcp`, and migrate automated file transfers to OpenSSH **SFTP** with `ChrootDirectory` isolation so credentials and payloads stay encrypted end to end.

Until next time — **Otsumachi!! 💙☄️✨**

![Wah](/assets/images/utumno/sui.gif)

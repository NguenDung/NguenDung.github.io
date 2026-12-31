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
readingTime: 4
---

Konmachi~ **SuiiKawaii** here! 💙☄️ Internal network segments often stay alive on legacy convenience protocols long after the perimeter is locked down. In TryHackMe's **Network Services** room, three classics—**SMB**, **Telnet**, and **FTP**—demonstrate how anonymous file shares and unencrypted administrative channels expose credentials and configuration files within minutes. Here is how to audit them cleanly and replace them with modern encrypted defaults.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## 1. Systematic Service Enumeration

Never rely solely on default port assumptions—Telnet and FTP frequently sit on high ephemeral ports (`8012`, `2121`) during labs and real internal audits. Run targeted version detection and protocol-specific NSE scripts against discovered TCP ports:

```bash
# Probe discovered ports for service banners, anonymous FTP, and SMB dialects
nmap -sV -p 21,23,139,445,8012 \
  --script=ftp-anon,smb-protocols,smb-security-mode,telnet-ntlm-info \
  10.10.55.14
smbclient -N -L //10.10.55.14
```

Realistic lab output immediately highlights three distinct exposure points:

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

Notice two critical details: anonymous FTP login is enabled, and SMB message signing is **disabled**, leaving clients vulnerable to relay and tampering attacks on the local L2/L3 segment.

---

## 2. Observing Cleartext Exposure on the Wire

Telnet and plain FTP (without explicit TLS/`FTPS`) transmit every keystroke, username, password, and file payload in plaintext. Even worse, many legacy FTP servers advertise `PASV` high-port data channels without TLS wrapping, allowing any passive observer on the same VLAN or spanning switch to reconstruct downloaded configuration files and SSH private keys. From an authorized lab capture or audit mirror port, a quick `tshark` filter demonstrates why network-level sniffing trivializes credential theft:

```bash
# Inspect cleartext FTP credentials and Telnet command payloads in a lab pcap
tshark -r lab_internal.pcapng -Y 'ftp.request.command == "USER" || ftp.request.command == "PASS" || telnet.data' \
  -T fields -e frame.number -e ip.src -e ftp.request.command -e ftp.request.arg -e telnet.data
```

In a typical capture, every `USER` / `PASS` pair and interactive shell keystroke appears verbatim in the output—no brute-forcing or decryption required. Similarly, unauthenticated SMBv1/SMBv2 sessions without mandatory message signing allow attackers on the same broadcast domain to intercept NTLMv2 challenge-response exchanges or tamper with file payloads in transit.

---

## 3. Hardening Samba & Eliminating Telnet / FTP

Remediation has two halves: **retire cleartext daemons completely**, and **enforce encryption plus mandatory signing on SMB**.

First, edit `/etc/samba/smb.conf` to drop legacy SMBv1/SMBv2 dialects, require cryptographic signing, enable SMBv3 transport encryption, and disable guest fallback (`restrict anonymous = 2` blocks unauthenticated IPC$ share/user enumeration):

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

Next, shut down and mask `telnet.socket` and plain `vsftpd`, replacing file transfers with OpenSSH's built-in `internal-sftp` subsystem (which supports key-based authentication and chroot confinement out of the box), then validate the active configuration:

```bash
# Disable legacy daemons, apply Samba config, and verify live listeners
sudo systemctl disable --now telnet.socket vsftpd.service
sudo systemctl mask telnet.socket
testparm -s 2>/dev/null | grep -iE "min protocol|signing|encrypt|guest"
sudo systemctl restart smbd && ss -tulpn | grep -E ":(21|22|23|445)\b"
```

Confirm that only `22/tcp` (OpenSSH/SFTP) and `445/tcp` (signed/encrypted SMBv3) remain listening, and re-run `nmap --script=smb-protocols,smb-security-mode` to verify `message_signing: required` and `SMB 3.1.1` negotiation.

---

## 4. Blue-Team Hardening Checklist

- **Eliminate Telnet:** Mask `telnet.socket` / `inetd` entries and standardize on SSH with Ed25519 keys (`PasswordAuthentication no`).
- **Replace plain FTP with SFTP:** Use OpenSSH `Subsystem sftp internal-sftp` with `ForceCommand internal-sftp` and `ChrootDirectory` for transfer-only accounts.
- **Mandate SMBv3 signing & encryption:** Set `server min protocol = SMB3`, `server signing = mandatory`, and `smb encrypt = required` in `smb.conf`.
- **Disable anonymous/guest access:** Set `map to guest = Never`, `guest ok = no`, and restrict `445/tcp` at the host firewall (`ufw`/`nftables`) to authorized subnets only.

---

## Thanks for reading!

Retire those cleartext ports and keep your segments quiet — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)

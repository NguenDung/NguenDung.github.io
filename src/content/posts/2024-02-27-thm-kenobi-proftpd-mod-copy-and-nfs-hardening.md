---
title: "TryHackMe — Kenobi: ProFTPD `mod_copy`, NFS Exports & SUID Path Audit"
description: "Inspecting how unauthenticated `SITE CPFR/CPTO` paired with readable NFS shares exposes SSH private keys, plus hardening custom SUID helpers."
pubDate: "2024-02-27"
slug: "thm-kenobi-proftpd-mod-copy-and-nfs-hardening"
category: "Linux"
series: "tryhackme"
seriesOrder: 30
difficulty: "Intermediate"
tags: ["tryhackme","linux","ssh","permissions","priv-esc"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **TryHackMe — Kenobi: ProFTPD `mod_copy`, NFS Exports & SUID Path Audit**, focusing on **FTP module minimization, SSH key passphrases, and absolute-path binary execution** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## 1. Overview & Security Context

Inspecting how unauthenticated `SITE CPFR/CPTO` paired with readable NFS shares exposes SSH private keys, plus hardening custom SUID helpers.

### Root Cause & Core Principle
Allowing unauthenticated `mod_copy` writes into an NFS-exported folder lets attackers copy private SSH keys out of home directories.

| Field | Detail |
|---|---|
| **Core Focus** | FTP module minimization, SSH key passphrases, and absolute-path binary execution |
| **Difficulty** | Intermediate |
| **Category** | Linux |
| **Tags** | `#tryhackme` · `#linux` · `#ssh` · `#permissions` · `#priv-esc` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Protect SSH private keys with strict permissions and a hardware key or passphrase
chmod 700 ~/.ssh && chmod 600 ~/.ssh/id_ed25519
ssh-keygen -p -f ~/.ssh/id_ed25519
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Disable unnecessary ProFTPD modules (`mod_copy`) or migrate completely to SFTP.
- **Action:** Restrict NFS exports to explicit client IP allowlists and never export `/var` or `/home` broadly.
- **Action:** Protect SSH private keys with passphrases or FIDO2 hardware keys (`ed25519-sk`).

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

---
title: "TryHackMe — Mr Robot CTF: `robots.txt` Discovery, WordPress & SUID Audit"
description: "Tracing how exposed dictionaries, weak CMS credentials, and legacy SUID binaries chain together—and how to harden WordPress deployments."
pubDate: "2024-02-02"
slug: "thm-mr-robot-ctf-wordpress-and-nmap-suid"
category: "Web"
series: "tryhackme"
seriesOrder: 28
difficulty: "Intermediate"
tags: ["tryhackme","web","recon","suid","priv-esc"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **TryHackMe — Mr Robot CTF: `robots.txt` Discovery, WordPress & SUID Audit**, focusing on **WordPress login throttling, file-editor disabling, and eliminating interactive SUID tools** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## 1. Overview & Security Context

Tracing how exposed dictionaries, weak CMS credentials, and legacy SUID binaries chain together—and how to harden WordPress deployments.

### Root Cause & Core Principle
Unthrottled `/wp-login.php` combined with enabled theme PHP editing turns weak passwords into RCE, while SUID `nmap --interactive` grants root.

| Field | Detail |
|---|---|
| **Core Focus** | WordPress login throttling, file-editor disabling, and eliminating interactive SUID tools |
| **Difficulty** | Intermediate |
| **Category** | Web |
| **Tags** | `#tryhackme` · `#web` · `#recon` · `#suid` · `#priv-esc` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```php
// Disable in-dashboard PHP theme/plugin editing in wp-config.php
define('DISALLOW_FILE_EDIT', true);
define('DISALLOW_FILE_MODS', true);
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Set `DISALLOW_FILE_EDIT` in WordPress and enforce MFA + login rate limiting.
- **Action:** Never leave wordlist, backup, or credential files inside publicly served web directories.
- **Action:** Audit SUID binaries and upgrade legacy tools that support interactive shell escapes.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

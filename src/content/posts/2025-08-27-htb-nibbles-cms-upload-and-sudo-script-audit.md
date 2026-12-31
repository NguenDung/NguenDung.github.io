---
title: "Hack The Box — Nibbles: Outdated CMS Hardening & Writable Sudo Scripts"
description: "Preventing authenticated PHP CMS upload RCE and verifying ownership of every script permitted in `sudoers`."
pubDate: "2025-08-27"
slug: "htb-nibbles-cms-upload-and-sudo-script-audit"
category: "Web"
series: "hackthebox"
seriesOrder: 31
difficulty: "Beginner"
tags: ["hackthebox","web","file-upload","php","priv-esc"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Hack The Box — Nibbles: Outdated CMS Hardening & Writable Sudo Scripts**, focusing on **CMS patch management, rate-limited login portals, and immutable root-owned sudo scripts** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## 1. Overview & Security Context

Preventing authenticated PHP CMS upload RCE and verifying ownership of every script permitted in `sudoers`.

### Root Cause & Core Principle
Weak admin credentials on an unpatched CMS allow plugin/image upload RCE, and permitting `sudo` on a user-writable shell script grants immediate root.

| Field | Detail |
|---|---|
| **Core Focus** | CMS patch management, rate-limited login portals, and immutable root-owned sudo scripts |
| **Difficulty** | Beginner |
| **Category** | Web |
| **Tags** | `#hackthebox` · `#web` · `#file-upload` · `#php` · `#priv-esc` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Inspect sudoers entries and verify target script ownership & permissions
sudo -l
stat -c "%U:%G %a %n" /usr/local/sbin/monitor.sh
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Keep CMS platforms patched, disable unused admin endpoints, and enforce MFA/rate-limiting.
- **Action:** Ensure every script listed in `/etc/sudoers` is owned by `root:root` and mode `0750` (never user-writable).
- **Action:** Use `NOEXEC` in sudoers where applicable and log all sudo invocations centrally.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

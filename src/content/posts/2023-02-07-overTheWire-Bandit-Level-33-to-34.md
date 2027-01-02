---
title: "OverTheWire Bandit — Level 33 → 34"
description: "A step by step tutorial for OverTheWire Bandit Level 33 → 34."
pubDate: "2023-07-02"
slug: "overTheWire-Bandit-Level-33-to-34"
category: "Linux"
series: "bandit"
seriesOrder: 34
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "priv-esc", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit34.html"
comments: true
readingTime: 5
---

## Login

Log in as **bandit33** using the password you obtained from Level 32 → 33.

```bash
ssh bandit33@bandit.labs.overthewire.org -p 2220
# password: tQdtbs5D5i2vJwkO8mEyYEyTL8izoeJ0
```

> Why? Each Bandit level is a separate UNIX user. To “solve” 33 → 34 you just need to log in as `bandit33`.

## Task

![Task placeholder](/assets/images/bandit/level-33-to-34/task.jpg)

There is actually **no Level 34**. This is the **final level** of Bandit. Read the message left for you in the home directory.

## A little bit of Theory

After 33 levels of jumping from user to user, it is worth stepping back to see how Bandit itself is put together on a single shared Linux machine.

Every level is an isolated UNIX user (`bandit0` through `bandit33`). The credential files in `/etc/bandit_pass/` use standard UNIX ownership and mode bits so that `banditN` can read `/etc/bandit_pass/banditN`, while `banditN-1` cannot read `/etc/bandit_pass/banditN+1`. When a level uses a SUID binary or a local daemon, the Linux kernel tracks both your **Real UID** (`banditN`) and your **Effective UID** (`banditN+1` during the SUID execution, or the service user's UID), letting the helper read the next password file without ever handing you a permanent shell as `banditN+1` unless you earn the password.

To cross from one UID to the next, each level placed a single controlled "gate" between accounts:

```text
┌───────────┐      controlled gate (1 flaw / mechanism)      ┌─────────────┐
│  banditN  │ ─────────────────────────────────────────────▶ │  banditN+1  │
│  (UID N)  │   SUID binary / cron job / local TCP socket /  │  (UID N+1)  │
└───────────┘   git-receive-pack / shell escape / key perms  └─────────────┘
```

Because `bandit33` is the final account in that chain, there is no `bandit34` user and no next gate to break through—only a **README** in `/home/bandit33` wrapping up the wargame and pointing toward the next tracks. Even so, inspecting your own environment as `bandit33` lets you verify the exact permissions and `/etc/passwd` layout that kept 33 levels cleanly separated on a single shared server.

**Further reading:**

* <a href="https://overthewire.org/wargames/natas/" target="_blank" rel="noopener">Natas (web security) </a>
* <a href="https://overthewire.org/wargames/krypton/" target="_blank" rel="noopener">Krypton (cryptography) </a>
* <a href="https://overthewire.org/wargames/narnia/" target="_blank" rel="noopener">Narnia (binary exploitation) </a>
* <a href="https://overthewire.org/wargames/leviathan/" target="_blank" rel="noopener">Leviathan (basic Linux privesc) </a>

## Solution

1. **List the home directory and verify your identity**

   ```bash
   id
   ls -la
   ```

   *Why?* Checking `id` confirms your UID/GID is `bandit33`, and `ls -la` shows what files live in `/home/bandit33` (including `README` and standard shell dotfiles).

2. **Read the final note**

   ```bash
   cat README
   # alt: less README
   ```

   *Why?* This prints the **congratulations/farewell** message from OverTheWire, asks players not to spoil level passwords publicly, and suggests where to head next. You can also inspect `ls -l /etc/bandit_pass/bandit33` while logged in as `bandit33` to see the exact file ownership and permissions that protected this final password on disk.

## What Bandit actually trained

Bandit is labeled a beginner wargame, yet the mechanics you practiced across all 34 steps map directly to real incident response, penetration testing, and Linux administration:

* **Levels 0–13 (Filesystem & data decoding):** Handling hostile filenames (`-`, spaces, hidden dotfiles), inspecting file magic rather than trusting extensions, unwinding nested compression (`gzip`/`bzip2`/`tar`), and decoding hex dumps and ROT13.
* **Levels 14–20 (Sockets, TLS & SSH hardening):** Talking raw TCP with `nc` and TLS with `openssl s_client`, port scanning local services (`nmap`), understanding why SSH private keys fail when permissions are looser than `0600`, and escaping restricted pagers/shells (`more`, `vim`, `git` pagers).
* **Levels 21–26 (Privilege boundaries & persistence):** Auditing `/etc/cron.d/` jobs, abusing SUID binaries that execute commands or drop privileges carelessly, and recognizing how world-writable `/tmp` scripts or wildcards break UID isolation.
* **Levels 27–32 (Git forensics & parser bypasses):** Recovering deleted secrets from `.git/objects/`, inspecting branches and annotated tag objects, bypassing `.gitignore` with `git add -f`, triggering server-side `pre-receive` hooks, and slipping `$0` past an `uppershell` filter.

If you want to keep momentum going, pick your next OverTheWire wargame based on the skill you want to sharpen:

* **Leviathan** — The natural Linux follow-up: no level instructions at all, forcing you to enumerate home directories, SUID binaries, `ltrace`/`strace`, and environment flaws on your own.
* **Natas** — Server-side web security: HTTP headers, cookies, PHP type juggling, command injection, and SQL injection.
* **Krypton** — Applied cryptography: frequency analysis, Vigenère ciphers, ECB block leaks, and PRNG weaknesses.
* **Narnia** — Introductory ELF binary exploitation: C memory layout, stack buffer overflows, format strings, and shellcode.

## Password

There is **no password** for a next level; **Bandit ends here**. 🎉

---

## Troubleshooting

* **`Permission denied` on login** → Double-check you’re using the **bandit33** password from Level 32 → 33 (`tQdtbs5D5i2vJwkO8mEyYEyTL8izoeJ0`) on port `2220`.
* **No `README`?** → Run `pwd` to confirm you are inside **`/home/bandit33`**, and check `ls -la` in case hidden files or aliases threw off your view.

---

## Security lesson from the whole wargame

Multi-tenant Linux servers rely on one core promise: **a regular user UID cannot read another user's private files or escalate privileges**. In Bandit, Linux's kernel-level UID isolation never broke once—every single compromise happened because a human configured a weak boundary on top of it: a world-readable file, an unguarded SUID wrapper, a cron script trusting writable input, a leaked SSH key, a `.git` object store holding old commits, or a wrapper shell passing filtered text into `/bin/sh`.

Two practical habits carry straight over to real systems and pentests:

1. **Always check the trust boundary before writing code or configs.** Whether it is a `0600` SSH key, a wildcard in a cron script, or a `pre-receive` hook reading branch names, ask which UID runs the code and which UID controls the input.
2. **Keep shared hosts clean.** On real assessments and wargames alike, temporary directories in `/tmp` (`mktemp -d`), bash history, and stray keys can leak work to other local users if left behind with loose permissions.

Lock down those application-level gates—least-privilege service accounts, strict `0600`/`0700` file modes, zero secrets in Git history, and no shell interpolation on untrusted input—and UNIX isolation holds firm.

---

**Congrats 🎉** You finished **all Bandit levels**! If you enjoyed this series, keep the momentum going with the games above.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/protections/sui.gif)

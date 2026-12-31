---
title: "OverTheWire Bandit — Level 0"
description: "A step by step tutorial for OverTheWire Bandit Level 0."
pubDate: "2023-03-04"
slug: "overTheWire-Bandit-Level-0"
category: "Linux"
series: "bandit"
seriesOrder: 0
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "ssh", "permissions", "networking"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit0.html"
comments: true
readingTime: 4
---

## Login

![Ssh](/assets/images/bandit/level-0/ssh.jpg)

This is the Bandit server login info from the official page — it gives you the **Host** (`bandit.labs.overthewire.org`) and the non-standard **Port** (`2220`) you need:

```bash
ssh bandit0@bandit.labs.overthewire.org -p 2220
# password: bandit0
```

## Task

Log into the game using SSH.

![Task](/assets/images/bandit/level-0/task.jpg)

The goal for Level 0 is straightforward: establish an authenticated shell session on the remote wargame server.

## A little bit of Theory

**SSH (Secure Shell)** opens an encrypted remote shell over TCP. The client syntax looks like:

```bash
ssh <username>@<server> -p <port>
```

Here, `bandit0` is the remote UNIX account, `bandit.labs.overthewire.org` is the target host, and `-p 2220` overrides the default SSH port (`22`).

Under the hood, connecting isn't just "sending a password over the wire." A few distinct steps happen before you ever see a shell prompt:

```
Local Terminal                                 bandit.labs.overthewire.org:2220
     |                                                         |
     |--- 1. TCP 3-way handshake ----------------------------->|
     |<-- 2. Banner + Diffie-Hellman key exchange ------------>|  (encrypted tunnel ready)
     |<-- 3. Server host key -> checked against known_hosts ---|  (TOFU: Trust On First Use)
     |--- 4. Password auth ("bandit0", terminal ECHO off) ---->|
     |<-- 5. Remote PTY + shell (/home/bandit0) ---------------|
```

1. **Encrypted channel first:** Diffie-Hellman key exchange derives session keys *before* your credentials leave your keyboard, so a passive listener on the network cannot sniff `bandit0`.
2. **TOFU (Trust On First Use):** On your first visit, SSH shows the server's public-key fingerprint and asks whether to save it in `~/.ssh/known_hosts`. On every later connection, SSH checks that the server presents the same key — catching man-in-the-middle (MitM) interception if something changes unexpectedly.
3. **Silent password prompt:** The remote/local pseudo-terminal (`PTY`) disables the `ECHO` flag via `termios` while reading your password. Nothing prints on screen (not even `*`), which keeps shoulder-surfers from guessing password length.
4. **Home directory landing:** Once authenticated, `sshd` spawns your login shell inside your account's home directory (`/home/bandit0`, abbreviated `~`).

On Windows you can use **WSL**, **PowerShell** (OpenSSH is built into Windows 10/11), or **PuTTY**; on Linux and macOS the native Terminal works out of the box.

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Secure_Shell" target="_blank" rel="noopener">What is SSH? (Wikipedia) </a>
* <a href="https://www.wikihow.com/Use-SSH" target="_blank" rel="noopener">How to use SSH (wikiHow) </a>

## Solution

1. **Open a terminal**
   Launch Terminal (macOS/Linux) or PowerShell / WSL / PuTTY on Windows.

2. **Initiate the SSH connection:**

   ```bash
   ssh bandit0@bandit.labs.overthewire.org -p 2220
   ```

   *Why?* Tells the OpenSSH client to connect to port `2220` instead of `22` and request authentication as `bandit0`.

3. **Accept the host key on first connect**
   You will see a fingerprint prompt:

   ```text
   The authenticity of host '[bandit.labs.overthewire.org]:2220 (...)' can't be established.
   Are you sure you want to continue connecting (yes/no/[fingerprint])?
   ```

   Type `yes` and press **Enter** to write the host's public key to `~/.ssh/known_hosts`.

4. **Enter the password (blind input):**

   ```text
   bandit0
   ```

   *Why?* Characters stay invisible because terminal echo is disabled — type it cleanly and hit **Enter**.

5. **Confirm your user context and working directory:**

   ```text
   bandit0@bandit:~$
   ```

   Verify your identity and starting location inside the filesystem:

   ```bash
   whoami   # should print: bandit0
   pwd      # should print: /home/bandit0 (or similar)
   ```

6. **Disconnect cleanly when finished:**

   ```bash
   exit
   ```

   *Why?* Sends EOF / closes the remote shell cleanly instead of leaving a stale session hanging until timeout.

### Handy shortcut & troubleshooting

Instead of typing `-p 2220` on every single level, you can add a block to `~/.ssh/config` and connect with `ssh bandit0` (or pass `-l bandit0` later):

```sshconfig
Host bandit*
  HostName bandit.labs.overthewire.org
  Port 2220
```

If something breaks along the way:

* `ssh: connect to host ... port 2220: Connection timed out` → Outbound port `2220` may be blocked by a campus/corporate firewall, or `-p 2220` was omitted. Run `ssh -v bandit0@bandit.labs.overthewire.org -p 2220` to see exactly where the handshake stalls.
* `Permission denied` → Check for a typo in `bandit0` or an unintended trailing space when pasting.
* `REMOTE HOST IDENTIFICATION HAS CHANGED` / `Host key verification failed` → If the server rotated keys or DNS changed, inspect the line mentioned in `~/.ssh/known_hosts` and clear the stale entry with `ssh-keygen -R "[bandit.labs.overthewire.org]:2220"`.

> **Hardening note:** Moving SSH off port `22` (like Bandit's `2220`) cuts down automated scanner noise, not determined attackers. In production, real SSH hardening disables `PasswordAuthentication` in favor of Ed25519 keys, keeps `StrictHostKeyChecking` enabled (never set it to `no` in automation scripts — `accept-new` is safer), and enforces least-privilege shell permissions per user.

---

**Congrats 🎉** You’re now logged in as **bandit0** and ready for the next level.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

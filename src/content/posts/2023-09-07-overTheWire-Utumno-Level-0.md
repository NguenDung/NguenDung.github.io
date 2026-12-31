---
title: "OverTheWire Utumno — Level 0"
description: "A step by step tutorial for OverTheWire Utumno Level 0."
pubDate: "2024-12-02"
slug: "overTheWire-Utumno-Level-0"
category: "Reverse Engineering"
series: "utumno"
seriesOrder: 0
difficulty: "Advanced"
tags: ["overthewire", "reverse-engineering", "linux", "ssh"]
officialUrl: "https://overthewire.org/wargames/utumno/utumno0.html"
comments: true
readingTime: 4
---

## Login

- This is the Utumno server login info (from the official page).  
- You get the **host**, **port**, **username**, and **password**.  

```bash
ssh utumno0@utumno.labs.overthewire.org -p 2227
# password: utumno0
```

## Task

Log into the Utumno game using SSH.
Your goal for this first level is simply to connect successfully to the remote machine.

## A little bit of Theory

Utumno is OverTheWire's step up from Narnia and Behemoth into **low-level Linux ELF internals and binary analysis**—where binaries are often execute-only (`--x`), stripped, or packed with subtle dynamic-linker and memory-layout quirks. Level 0 gets your remote shell workspace set up cleanly over SSH before diving into `/utumno/`.

```text
  Local Terminal                             utumno.labs.overthewire.org:2227
  ┌─────────────────────────┐                ┌──────────────────────────────┐
  │ ssh utumno0@host -p2227 │══ TCP + TLS ══▶│ sshd (custom port 2227)      │
  │  1. Verify host pubkey  │◀══ Ed25519 ════│  → ~/.ssh/known_hosts check  │
  │  2. Password auth       │══ utumno0 ════▶│  → spawns login shell (uid)  │
  └─────────────────────────┘                └──────────────────────────────┘
```

* **SSH (Secure Shell Protocol):** Encrypts both authentication and interactive terminal I/O so credentials and command output aren't exposed in plaintext over the network.
* **Custom ports (`-p 2227`):** OverTheWire hosts each wargame on a dedicated TCP port (`Bandit=2220`, `Behemoth=2221`, `Narnia=2226`, `Utumno=2227`) behind a shared lab infrastructure. Omitting `-p 2227` defaults to port `22`, which either times out or hits the wrong service.
* **TOFU (Trust On First Use) & `known_hosts`:** On your first connection, OpenSSH prints the server's public key fingerprint and asks you to confirm `yes`. Saving it in `~/.ssh/known_hosts` lets SSH warn you loudly later if a man-in-the-middle server ever presents a different host key.
* **Fast workflow tip (`~/.ssh/config`):** Since you'll reconnect repeatedly across Utumno levels (`utumno0` through `utumno8`), you can save a reusable alias or keep a writable scratch directory under `/tmp/` once logged in (note that `/tmp/` on OTW hosts is typically non-listable `1733`, so pick a unique subdirectory name like `/tmp/u0-notes`).
* **Platform notes:** On Windows, **WSL**, **Windows Terminal + OpenSSH**, or **PowerShell** work natively without extra installs; on Linux and macOS, the built-in OpenSSH client is ready out of the box.

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Secure_Shell" target="_blank" rel="noopener">What is SSH? (Wikipedia)</a>
* <a href="https://www.wikihow.com/Use-SSH" target="_blank" rel="noopener">How to use SSH (wikiHow)</a>

## Solution

1. **Open a terminal.**

2. **Run the SSH command:**

   ```bash
   ssh utumno0@utumno.labs.overthewire.org -p 2227
   ```

   *Why?* This starts a secure session as user **utumno0** on port **2227**.

3. **Accept the host key** (first-time prompt):

   ```
   The authenticity of host ... can't be established.
   Are you sure you want to continue connecting (yes/no/[fingerprint])?
   ```

   Type `yes`.
   *Why?* SSH stores the server’s fingerprint in `~/.ssh/known_hosts` for future verification.

4. **Enter the password (hidden input):**

   ```
   utumno0
   ```

   *Why?* SSH doesn’t echo characters for security.

   ![Ssh](/assets/images/utumno/level-0/ssh.jpg)


5. **Verify you’re logged in as utumno0** — the shell prompt should look like:

   ```bash
   utumno0@utumno:~$
   ```

   Optionally confirm:

   ```bash
   whoami   # should print: utumno0
   pwd      # should print: /home/utumno0 (or similar)
   ```

6. **Disconnect when done:**

   ```bash
   exit
   ```

   *Why?* Cleanly closes the session.

**Troubleshooting & First-Look Lab Recon**

* `ssh: connect to host ... port 2227: Connection timed out` → Check your internet/firewall (some campus Wi-Fi networks block outbound non-standard TCP ports); don’t forget `-p 2227`.
* `Permission denied` → Double-check username (`utumno0`) and password (`utumno0`), and ensure no trailing whitespace was pasted.
* `Host key verification failed` → OverTheWire occasionally refreshes lab containers; remove the stale key cleanly with `ssh-keygen -R "[utumno.labs.overthewire.org]:2227"` and reconnect.
* **Quick orientation once inside:** Run `ls -la /utumno` and `id` to see the exact file permissions on `/utumno/utumno0`—you'll immediately notice why Utumno starts with execute-only binaries (`---x--x---`) that block static reading.

## Hardening Note: SSH Access Hygiene

In real production environments, interactive password authentication like `utumno0/utumno0` is only acceptable for disposable public training boxes. Production `sshd_config` deployments disable `PasswordAuthentication` and `PermitRootLogin`, require hardware-backed or Ed25519 SSH keys (or short-lived SSH certificates), and restrict login exposure behind a bastion or WireGuard VPN rather than relying on a non-standard port alone ("security through obscurity" only cuts down automated scan noise).

---

**Congrats 🎉** You’re now logged in as **utumno0** and ready for the next level.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)


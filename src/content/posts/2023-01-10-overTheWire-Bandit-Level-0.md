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
readingTime: 2
---

## Login

![Ssh](/assets/images/bandit/level-0/ssh.jpg)

- This is the Bandit server login info (top-left on the official page): it shows the **Host** and **Port** you need.

```bash
ssh bandit0@bandit.labs.overthewire.org -p 2220
# password: bandit0
````

## Task

Log into the game using SSH.

![Task](/assets/images/bandit/level-0/task.jpg)

Your goal for this first level is simply to connect to the remote machine successfully.

## A little bit of Theory

* **SSH (Secure Shell Protocol)** lets you connect securely to a remote machine over an encrypted channel.
* The typical syntax is:

  ```bash
  ssh <username>@<server> -p <port>
  ```

  Here, `bandit0` is the username, `bandit.labs.overthewire.org` is the host, and `-p 2220` uses the custom port 2220 instead of the default 22.
* On Windows you can use **WSL** or **PuTTY**; on Linux/macOS just use the built-in Terminal.
* After a successful login, you land in the user’s **home directory** (shown by `~` in the prompt).

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Secure_Shell" target="_blank" rel="noopener">What is SSH? (Wikipedia) </a>
* <a href="https://www.wikihow.com/Use-SSH" target="_blank" rel="noopener">How to use SSH (wikiHow) </a>

## Solution 

1. **Open a terminal**
   Use Terminal (macOS/Linux) or WSL/PowerShell/PuTTY on Windows.

2. **Run the SSH command:**

   ```bash
   ssh bandit0@bandit.labs.overthewire.org -p 2220
   ```

   *Why?* `ssh` starts a secure session as user **bandit0** to the host on port **2220** (Bandit’s custom port).

3. **First-time prompt: accept the host key**
   You may see:

   ```
   The authenticity of host ... can't be established.
   Are you sure you want to continue connecting (yes/no/[fingerprint])?
   ```

   Type `yes`.
   *Why?* SSH stores the server’s fingerprint in `~/.ssh/known_hosts` so future connections can detect tampering (prevents man-in-the-middle).

4. **Enter the password (hidden input):**

   ```
   bandit0
   ```

   *Why?* SSH does not echo characters for security; just type and press **Enter**.

5. **Verify you’re in as bandit0** You should see a prompt like:

   ```
   bandit0@bandit:~$
   ```

   Optionally confirm:

   ```bash
   whoami   # should print: bandit0
   pwd      # should print: /home/bandit0 (or similar)
   ```

6. **Disconnect when done:**

   ```bash
   exit
   ```

   *Why?* Cleanly closes the SSH session.

**Troubleshooting quick tips**

* `ssh: connect to host ... port 2220: Connection timed out` → Check your internet/firewall; make sure `-p 2220` is present.
* `Permission denied` → Re-check the username (`bandit0`) and password (`bandit0`).
* `Host key verification failed` → If you changed DNS/IP recently, remove the old entry in `~/.ssh/known_hosts` and reconnect.

---

**Congrats 🎉** You’re now logged in as **bandit0** and ready for the next level.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)


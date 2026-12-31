---
title: "OverTheWire Bandit — Level 21 → 22"
description: "A step by step tutorial for OverTheWire Bandit Level 21 → 22."
pubDate: "2023-05-20"
slug: "overTheWire-Bandit-Level-21-to-22"
category: "Linux"
series: "bandit"
seriesOrder: 22
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "cron", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit22.html"
comments: true
readingTime: 6
---

## Login

Log in as **bandit21** using the password you obtained from Level 20 → 21.

```bash
ssh bandit21@bandit.labs.overthewire.org -p 2220
# password: EeoULMCra2q0dSkYj561DX7s1CpBuOBt
```

> Why? Each Bandit level is a separate UNIX user. To solve 21 → 22, you must be the `bandit21` user.

## Task

![Task placeholder](/assets/images/bandit/level-21-to-22/task.jpg)

A **cron job** is set up for the next user. Find what it does and use it to obtain the **password for `bandit22`**.

## A little bit of Theory: How `crond` and `/etc/cron.d` Work

On Linux, **`cron`** (`crond`) is a background daemon that wakes up once per minute, checks scheduled job definitions, and runs matching commands. Unlike a user's personal crontab edited via `crontab -e`, system-wide drop-in files placed inside **`/etc/cron.d/`** include an extra **`<user>`** column telling `crond` which account to switch into before executing the command:

```text
  *   *   *   *   *   bandit22   /usr/bin/cronjob_bandit22.sh &> /dev/null
  ┬   ┬   ┬   ┬   ┬      ┬                     ┬
  │   │   │   │   │      │                     └─ command (stdout & stderr discarded)
  │   │   │   │   │      └─ user account `crond` switches to (UID/EUID = bandit22)
  │   │   │   │   └─ day of week (0–7)
  │   │   │   └─ month (1–12)
  │   │   └─ day of month (1–31)
  │   └─ hour (0–23)
  └─ minute (0–59)
```

Notice the **`@reboot`** line alongside `* * * * *`: `@reboot` triggers once when the server boots, while `* * * * *` re-runs the script every minute so the output file stays refreshed.

Under the hood, a few subtle Linux behaviors explain why this cron setup is written the way it is:

* **Why `chmod 644` runs *before* the redirection:** When `>` writes to an existing file, Linux truncates the file's contents in place and keeps its existing inode permissions. If the file doesn't exist yet on the very first run, `chmod 644` prints a brief error to stderr (which `&> /dev/null` discards), `>` creates the file using the process `umask`, and on the next minute tick `chmod 644` locks the mode to `-rw-r--r--` so `bandit21` can always read it.
* **Why `&> /dev/null` works here (and can break elsewhere):** In `crontab` files, `crond` invokes `/bin/sh` by default unless `SHELL=/bin/bash` is set in the crontab header. On Debian/Ubuntu, `/bin/sh` is `dash`, where `&>` is *not* POSIX-compliant—in `dash`, `&> /dev/null` actually backgrounds the command! Always check whether a crontab uses `SHELL=/bin/bash` or standard POSIX `>/dev/null 2>&1` when auditing real systems.
* **Why you shouldn't guess inside `/tmp`:** On multi-user systems and wargame servers, `/tmp` is commonly either crowded with noisy artifacts or hardened with restricted directory permissions (like `1773`, `drwx-wx-wt`, where users can access a known filename inside `/tmp` without being able to list directory contents). Reading the cron configuration and the script itself gives you the exact path deterministically—no guessing required.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man5/crontab.5.html" target="_blank" rel="noopener">`crontab(5)` format</a>
* <a href="https://man7.org/linux/man-pages/man8/cron.8.html" target="_blank" rel="noopener">`cron(8)` format</a>

## Solution

1. **List cron definitions**

   ```bash
   ls -l /etc/cron.d
   ```

   *Why?* Identify the job file for this level, e.g. **`cronjob_bandit22`**. Notice that `/etc/cron.d/` files are typically owned by `root` and world-readable (`644`) so unprivileged users can inspect what's scheduled, even though only `root` can modify them.

   ![cron dir placeholder](/assets/images/bandit/level-21-to-22/cron-dir.jpg)

2. **Read the cron entry**

   ```bash
   cat /etc/cron.d/cronjob_bandit22
   ```

   Example (from my run):

   ```
   @reboot bandit22 /usr/bin/cronjob_bandit22.sh &> /dev/null
   * * * * * bandit22 /usr/bin/cronjob_bandit22.sh &> /dev/null
   ```

   *Why?* This confirms two things: the job runs **as `bandit22`** every minute, and it executes **`/usr/bin/cronjob_bandit22.sh`**. Check `ls -l /usr/bin/cronjob_bandit22.sh` too—you'll see it is readable by `bandit21` even though `/etc/bandit_pass/bandit22` is not.

   ![cron file placeholder](/assets/images/bandit/level-21-to-22/cron-file.jpg)

3. **Open the referenced script and extract the output path**

   ```bash
   cat /usr/bin/cronjob_bandit22.sh
   # Quick way to capture the exact /tmp path:
   P=$(grep -o '/tmp/[^ >]*' /usr/bin/cronjob_bandit22.sh | head -n1)
   echo "Output path: $P"
   ```

   In my run the script is:

   ```bash
   #!/bin/bash
   chmod 644 /tmp/t706lds9S0RqQh9aMcz6ShpAoZKF7fgv
   cat /etc/bandit_pass/bandit22 > /tmp/t706lds9S0RqQh9aMcz6ShpAoZKF7fgv
   ```

   *Why?* Every minute, `bandit22` runs `chmod 644` (making the file world-readable regardless of `umask`) and redirects the contents of `/etc/bandit_pass/bandit22` into that specific file in `/tmp`. Because `grep -o` pulls the exact token automatically, it works even if OverTheWire rotates the random filename between resets.

   ![script placeholder](/assets/images/bandit/level-21-to-22/script.jpg)

4. **Read the file produced by the cron job**

   ```bash
   cat "$P"
   # or, using the concrete path from my run:
   # cat /tmp/t706lds9S0RqQh9aMcz6ShpAoZKF7fgv
   ```

   *Why?* That file contains the **password for `bandit22`**. Since `@reboot` and the minute-by-minute schedule already ran, the file is almost always ready immediately—if it's missing after a fresh container boot, wait up to 60 seconds for the next minute tick.

   ![read tmp placeholder](/assets/images/bandit/level-21-to-22/read-tmp.jpg)

   *Alternative inspection & broader cron enumeration:* If you want to verify permissions and freshness before reading, run `stat "$P"` or `ls -l "$P"` to confirm `-rw-r--r--` ownership (`bandit22`) and the most recent modification timestamp. In a real engagement or CTF, don't stop at `/etc/cron.d`—also check `/etc/crontab`, `/etc/cron.{hourly,daily,weekly,monthly}`, user crontabs in `/var/spool/cron/crontabs`, and systemd timers via `systemctl list-timers --all` (or `pgrep -a cron` to confirm the daemon is running).

5. **Copy the password** (no trailing spaces/newlines).

6. **Log into the next level (bandit22)**

   ```bash
   exit
   ssh bandit22@bandit.labs.overthewire.org -p 2220
   # paste the password you just retrieved
   ```

## Password

> This is the password from my run; if yours differs, use the one your terminal printed.

```
tRae0UfB9v0UzbCdn9cY0gQnds9GF58Q
```

**Troubleshooting**

* **Got “Please use "cd \$(mktemp -d)"”** → You looked at an old placeholder file (`/tmp/bandit22`) instead of the path inside `/usr/bin/cronjob_bandit22.sh`. Always read the **actual** path from the script.
* **File not found / empty** → Cron runs on the `:00` second of each minute. Wait up to 60 seconds and retry.
* **Different path** → Trust your `/usr/bin/cronjob_bandit22.sh`. Extract the path dynamically via:

  ```bash
  grep -o '/tmp/[^ >]*' /usr/bin/cronjob_bandit22.sh | head -n1
  ```
* **Permission denied** → The output is explicitly set to `chmod 644`, so it is world-readable. If permissions look wrong right at the minute rollover, wait a couple of seconds for the job to finish.

---

## Copy-paste quick run (one shot)

```bash
# Find the script and its /tmp output path, then read the password
cat /etc/cron.d/cronjob_bandit22
P=$(grep -o '/tmp/[^ >]*' /usr/bin/cronjob_bandit22.sh | head -n1)
echo "Output path: $P"
cat "$P"

# Then log in:
# ssh bandit22@bandit.labs.overthewire.org -p 2220
# (paste the line above)
```

---

## Defender's View: Why Cron Scripts Leak Secrets

This level highlights two classic operational mistakes that show up constantly in Linux privilege-escalation audits (tools like `linpeas` and `pspy` look for them immediately):

* **World-readable scripts referencing sensitive paths or tokens:** Even though `/etc/bandit_pass/bandit22` is locked down, `/etc/cron.d/cronjob_bandit22` and `/usr/bin/cronjob_bandit22.sh` are readable by everyone. In real environments, admins routinely embed API keys, database passwords, or predictable staging paths inside `0755` cron scripts. Sensitive helper scripts should be `0700` (or `0750` for a dedicated service group) and pull secrets from protected credential files or systemd `LoadCredential=`.
* **Writing privileged data into shared `/tmp`:** `/tmp` is world-writable by design. Writing to a static `/tmp/<name>` path as a privileged user not only exposes data via `chmod 644` or permissive `umask`, it also risks **symlink attacks** (if an attacker pre-creates `/tmp/<name>` as a symlink to a target file) unless kernel `fs.protected_symlinks=1` is enabled. Always use `mktemp` inside a private `0700` directory (or `/run/<service>/`) rather than hardcoded `/tmp` paths.

---

**Congrats 🎉** You traced a cron job and used it to retrieve the next password — welcome to **bandit22**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

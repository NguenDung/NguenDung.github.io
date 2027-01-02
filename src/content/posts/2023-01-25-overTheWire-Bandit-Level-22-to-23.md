---
title: "OverTheWire Bandit — Level 22 → 23"
description: "A step by step tutorial for OverTheWire Bandit Level 22 → 23."
pubDate: "2023-05-24"
slug: "overTheWire-Bandit-Level-22-to-23"
category: "Linux"
series: "bandit"
seriesOrder: 23
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "cron", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit23.html"
comments: true
readingTime: 5
---

## Login

Log in as **bandit22** using the password you obtained from Level 21 → 22.

```bash
ssh bandit22@bandit.labs.overthewire.org -p 2220
# password: tRae0UfB9v0UzbCdn9cY0gQnds9GF58Q
```

> Why? Each Bandit level is a separate UNIX user. To solve 22 → 23, you must be the `bandit22` user.

## Task

![Task placeholder](/assets/images/bandit/level-22-to-23/task.jpg)

A **cron job** runs as user **`bandit23`**. Inspect what it does and use it to obtain the **password for `bandit23`**.

## Static Analysis First: Decoding the Cron Pipeline

Level 22 → 23 builds directly on Level 21 → 22. Once again, the job definition lives in **`/etc/cron.d/`** and invokes a script every minute as `bandit23`. The twist is that the output filename in `/tmp` is no longer hardcoded—it is computed dynamically using **`whoami`** and **`md5sum`**.

Here is what happens at runtime when `crond` fires the job as `bandit23`:

```text
  whoami  ──▶  "bandit23"
                  │
                  ▼
  echo I am user $myname  ──▶  "I am user bandit23\n"   (note the trailing '\n'!)
                  │
                  ▼
  md5sum  ──▶  "<32-char hex digest>  -\n"
                  │
                  ▼
  cut -d ' ' -f 1  ──▶  "<32-char hex digest>"  ──▶  /tmp/<32-char hex digest>
```

Two small shell details—plus one filesystem detail—trip people up here:

1. **Runtime identity (`whoami`) vs. your shell:** If you copy-paste `myname=$(whoami)` in your own terminal, `whoami` returns `bandit22`, so you compute *your* hash instead of `bandit23`'s! Because `crond` forks and switches UID/EUID to `bandit23` before launching the script, `whoami` inside the cron job prints `bandit23`. You must substitute the string `bandit23` explicitly when reproducing the hash locally.
2. **The trailing newline in `echo`:** By default, `echo` appends a newline (`0x0a`, `\n`) before piping to `md5sum`. If you switch to `echo -n`, `printf "I am user bandit23"`, or paste `"I am user bandit23"` into a web MD5 calculator that omits `\n`, MD5's avalanche effect flips roughly half the bits and produces a completely different 128-bit digest—so `cat /tmp/...` fails with `No such file or directory`.
3. **Unquoted word splitting in `echo I am user $myname`:** Notice there are no double quotes around `I am user $myname`. In `bash`, unquoted arguments undergo word splitting and get passed to `echo` as four separate tokens (`I`, `am`, `user`, `bandit23`), which `echo` joins with single spaces followed by `\n`. If you accidentally type two spaces in your own command (`echo I am  user bandit23`), unquoted `echo` still collapses them to one space—whereas quoting `"I am  user bandit23"` would preserve the extra space and break the hash.
4. **Why `cut -d ' ' -f 1` is needed:** Reading from stdin makes GNU `md5sum` output `<hash>  -` (the 32-character hex digest, two spaces, and a dash representing stdin). `cut -d ' ' -f 1` splits on the first space and extracts just the hex filename.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man5/crontab.5.html" target="_blank" rel="noopener">`crontab(5)` format</a>
* <a href="https://man7.org/linux/man-pages/man8/cron.8.html" target="_blank" rel="noopener">`cron(8)` format</a>

## Solution

1. **List cron definitions**

   ```bash
   ls -l /etc/cron.d
   ```

   *Why?* Locate the job for this level (e.g., `cronjob_bandit23`). Reading `/etc/cron.d` is always your first move whenever a level mentions scheduled tasks.

   ![cron dir placeholder](/assets/images/bandit/level-22-to-23/cron-dir.jpg)

2. **Read the cron entry**

   ```bash
   cat /etc/cron.d/cronjob_bandit23
   ```

   *Why?* Confirm **which script** runs, **as which user** (`bandit23`), and the schedule (every minute).

   ![cron file placeholder](/assets/images/bandit/level-22-to-23/cron-file.jpg)

3. **Open the referenced script and understand it**

   ```bash
   cat /usr/bin/cronjob_bandit23.sh
   ```

   On Bandit it looks like:

   ```bash
   #!/bin/bash
   myname=$(whoami)
   mytarget=$(echo I am user $myname | md5sum | cut -d ' ' -f 1)
   echo "Copying passwordfile /etc/bandit_pass/$myname to /tmp/$mytarget"
   cat /etc/bandit_pass/$myname > /tmp/$mytarget
   ```

   *Why?* When `bandit23` executes this script, `myname` resolves to `bandit23`, so the script copies `/etc/bandit_pass/bandit23` to **`/tmp/<md5("I am user bandit23\n")>`**.

   ![script placeholder](/assets/images/bandit/level-22-to-23/script.jpg)

4. **Compute the exact target and read it**

   ```bash
   T=$(echo I am user bandit23 | md5sum | cut -d' ' -f1)
   echo "Target: /tmp/$T"
   cat "/tmp/$T"
   ```

   *Why?* Reproducing the exact `echo ... | md5sum | cut` pipeline with `bandit23` plugged in yields the exact `/tmp/$T` path, and `cat` prints the **bandit23** password.

   ![read tmp placeholder](/assets/images/bandit/level-22-to-23/read-tmp.jpg)

   *Alternative ways to compute and verify:* If you prefer Python or want to make every byte explicit, `python3 -c 'import hashlib; print(hashlib.md5(b"I am user bandit23\n").hexdigest())'` produces the exact same 32-character digest (making the `\n` impossible to miss). Whenever a hash pipeline behaves unexpectedly in a CTF, run `echo I am user bandit23 | od -c` (or `xxd`) first to inspect the exact trailing `0a` (`\n`) byte before piping into `md5sum`. You can also check `stat "/tmp/$T"` to confirm the output file's modification timestamp lines up with the most recent minute rollover.

5. **Copy the password** (no trailing spaces/newlines).

6. **Log into the next level (bandit23)**

   ```bash
   exit
   ssh bandit23@bandit.labs.overthewire.org -p 2220
   # paste the password you just retrieved
   ```

## Password

> This is the password from my run; if yours differs, use the one your terminal printed.

```
0Zf11ioIjMVN551jX3CmStKLYqjk54Ga
```

**Troubleshooting**

* **File not found yet** → Cron runs every minute on the `:00` boundary; wait ≤60s and try again.
* **Wrong hash / `No such file or directory`** → Make sure you used `echo I am user bandit23` (no `-n` flag, no quotes changing spaces, and `bandit23` instead of `$(whoami)`). Also double-check there are no extra trailing spaces after `bandit23`.
* **Different path** → Your `/usr/bin/cronjob_bandit23.sh` is always the source of truth. Verify the exact format string in that file before hashing.
* **Permission denied** → Rare here; the file is plain text created by the script under default `umask`. If it is momentarily missing during a reset, wait for the next minute cycle.

---

## Copy-paste quick run (one shot)

```bash
cat /etc/cron.d/cronjob_bandit23
cat /usr/bin/cronjob_bandit23.sh
T=$(echo I am user bandit23 | md5sum | cut -d' ' -f1)
cat "/tmp/$T"
```

---

## Real-World Takeaway: Hashing Is Not Access Control

Even without `/usr/bin/cronjob_bandit23.sh` using a random salt, this level cleanly demonstrates why **"security through obscurity" fails**:

* **Deterministic hashes of predictable strings aren't secret:** Hashing `"I am user bandit23\n"` with MD5 (or even SHA-256) hides the filename from a casual `ls`, but anyone who can read the logic—or guess the pattern—can recompute the exact path in milliseconds. When temporary files genuinely need unpredictability, use kernel-backed CSPRNGs via `mktemp` (`mkstemp(3)`) inside a private `0700` directory, never a deterministic hash of a username.
* **Unquoted variables in shell scripts:** Look closely at `echo I am user $myname` and `cat /etc/bandit_pass/$myname > /tmp/$mytarget`. While Linux usernames rarely contain spaces or glob characters (`*`, `?`), leaving variables unquoted in privileged bash scripts is a widespread anti-pattern (word-splitting and pathname expansion bugs). Always quote variable expansions (`"$myname"`, `"$mytarget"`) and validate inputs in production scripts.

---

**Congrats 🎉** You followed another cron job and harvested the next password — welcome to **bandit23**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/protections/sui.gif)

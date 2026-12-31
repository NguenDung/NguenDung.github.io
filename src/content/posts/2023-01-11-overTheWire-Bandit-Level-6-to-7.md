---
title: "OverTheWire Bandit — Level 6 → 7"
description: "A step by step tutorial for OverTheWire Bandit Level 6 → 7."
pubDate: "2023-03-29"
slug: "overTheWire-Bandit-Level-6-to-7"
category: "Linux"
series: "bandit"
seriesOrder: 7
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit7.html"
comments: true
readingTime: 3
---

## Login

Log in as **bandit6** using the password you just obtained from Level 5 → 6.

```bash
ssh bandit6@bandit.labs.overthewire.org -p 2220
# password: HWasnPhtq9AVKe0dmk45nxy20cvUa6EG
```

> Why? Each Bandit level is a separate UNIX user. To solve 6 → 7, you must be the `bandit6` user.

## Task

![Task](/assets/images/bandit/level-6-to-7/task.jpg)

The password for the next level is stored **somewhere on the server** and the file has **all** of these properties:

* **owned by user** `bandit7`
* **owned by group** `bandit6`
* **33 bytes** in size

## A little bit of Theory

Searching the entire filesystem from `/` touches two core UNIX mechanisms: **inode ownership** and **standard file descriptors**.

Every inode on disk stores a numeric `uid` and `gid`. When `find` starts, it resolves `-user bandit7` and `-group bandit6` against `/etc/passwd` and `/etc/group` once, then compares those numbers against each `stat()` result—so even if `bandit7` owns the target file, **`bandit6` group membership** can still grant read access (`-rw-r-----`).

At the same time, walking `/` will inevitably hit directories your user cannot traverse (`/root`, `/etc/ssl/private`, `/proc/<other-pid>/fd`). When `openat()` fails with `EACCES`, `find` prints `"Permission denied"` to **file descriptor 2 (`stderr`)**, while genuine matches go to **file descriptor 1 (`stdout`)**:

```text
find / ...
  ├── fd 1 (stdout) ──► terminal (real hits only)
  └── fd 2 (stderr) ──► 2>/dev/null ──► kernel null sink (Permission denied noise dropped)
```

Redirection `2>/dev/null` keeps `stdout` spotless—essential both for readability and if you ever pipe matches into `xargs`.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/find.1.html" target="_blank" rel="noopener">`find` command manual</a>
* <a href="https://www.google.com/search?q=2%3E%2Fdev%2Fnull+meaning" target="_blank" rel="noopener">What does `2>/dev/null` mean?</a>

## Solution

1. **Run `find` from the root with all constraints**

   ```bash
   find / -type f -user bandit7 -group bandit6 -size 33c 2>/dev/null
   ```

   *Why?* Walks the whole filesystem, filtering by regular file (`-type f`), owner UID, group GID, and exact 33-byte size while silencing `EACCES` errors on fd 2.

![find result](/assets/images/bandit/level-6-to-7/file.jpg)

   *Example output (from my run):*

   ```
   /var/lib/dpkg/info/bandit7.password
   ```

2. **Print the password**

   ```bash
   cat /var/lib/dpkg/info/bandit7.password
   # use the actual path you found in Step 1
   ```

   *Why?* Even though `bandit7` owns the file, its group is `bandit6` with read permission enabled, so your shell can open and read it.

![cat target](/assets/images/bandit/level-6-to-7/succes.jpg)

3. **Copy the password** (no extra spaces/newlines).

4. **Log into the next level (bandit7)**

   ```bash
   exit
   ssh bandit7@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

### Alternative: pruning virtual filesystems & inspecting mode bits

On busy multi-user servers, sweeping `/proc`, `/sys`, and `/dev` wastes time and churns kernel virtual directories. Adding `-xdev` (stay on the root filesystem) or `-ls` lets you verify permissions right in the output:

```bash
find / -xdev -type f -user bandit7 -group bandit6 -size 33c -ls 2>/dev/null
```

That `-ls` column immediately confirms why `cat` works: you'll see group read (`r`) set for `bandit6` while world (`other`) has `---`.

## Real-world takeaway: stray group ownership & "hiding" secrets

Tucking a credential inside `/var/lib/dpkg/info/` illustrates a classic anti-pattern: **security through obscurity fails instantly against local enumeration**. Anyone with a low-privilege shell can query filesystem metadata across `/` in a couple of seconds.

In production, this exact mistake happens when backup jobs, deployment tarballs, or `chgrp` commands leave an unprivileged service group (like `www-data` or `docker`) attached to sensitive config or key files owned by a higher-privilege account. Periodically auditing unexpected group-readable files (`find / -group <service-group> -perm -g=r`) catches cross-user leaks before an attacker does.

## Password

> This is the password shown in my run; if yours differs, copy the one from your own terminal output.

```
morbNTDkSW6jIlUc0ymOdMaLnOlFVAaj
```

**Troubleshooting**

* Tons of "Permission denied"? → Keep `2>/dev/null` to silence stderr; the valid result will still print. Make sure there is **no space** between `2` and `>`.
* No result? → Double-check predicates (`-user bandit7 -group bandit6 -size 33c -type f`) and ensure the `c` suffix is present.
* Multiple hits? → Very unlikely; if it happens, `ls -l <path>` to confirm owner/group/size = 33 bytes.

---

**Congrats 🎉** You hunted across the filesystem and can now play as **bandit7**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

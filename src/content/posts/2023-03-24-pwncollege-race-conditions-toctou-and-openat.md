---
title: "pwn.college — Filesystem TOCTOU Races: Replacing `access()` with `openat()`"
description: "Why checking permissions with `access()`/`stat()` before `open()` invites symlink swap races, and how file descriptors (`fstat`, `O_NOFOLLOW`) fix it."
pubDate: "2023-03-24"
slug: "pwncollege-race-conditions-toctou-and-openat"
category: "Pwn"
series: "pwncollege"
seriesOrder: 22
difficulty: "Intermediate"
tags: ["pwncollege","pwn","race-condition","linux","permissions"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **pwn.college — Filesystem TOCTOU Races: Replacing `access()` with `openat()`**, focusing on **Eliminating Time-of-Check-to-Time-of-Use filesystem races with descriptor-based syscalls** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## 1. Overview & Security Context

Why checking permissions with `access()`/`stat()` before `open()` invites symlink swap races, and how file descriptors (`fstat`, `O_NOFOLLOW`) fix it.

### Root Cause & Core Principle
Between `stat(path)` and `open(path)`, another process can swap a symlink at `path` to redirect a privileged process toward `/etc/shadow`.

| Field | Detail |
|---|---|
| **Core Focus** | Eliminating Time-of-Check-to-Time-of-Use filesystem races with descriptor-based syscalls |
| **Difficulty** | Intermediate |
| **Category** | Pwn |
| **Tags** | `#pwncollege` · `#pwn` · `#race-condition` · `#linux` · `#permissions` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```c
// Open safely first with O_NOFOLLOW, then inspect the opened file descriptor via fstat()
int fd = open(path, O_RDONLY | O_NOFOLLOW | O_CLOEXEC);
struct stat st;
if (fd < 0 || fstat(fd, &st) != 0 || !S_ISREG(st.st_mode)) {
    if (fd >= 0) close(fd);
    return -1;
}
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Open files once with `O_NOFOLLOW | O_CLOEXEC` and validate ownership/type on the resulting `fd` via `fstat()`.
- **Action:** Enable kernel symlink/hardlink protections (`fs.protected_symlinks=1`, `fs.protected_hardlinks=1`).
- **Action:** Drop privileges (`seteuid`) to the requesting user before opening user-supplied paths.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

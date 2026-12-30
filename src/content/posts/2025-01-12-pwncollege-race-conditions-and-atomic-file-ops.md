---
title: "pwn.college — Concurrency Bugs, TOCTOU Races & Atomic File Operations"
description: "Why check-then-use filesystem logic (access followed by open) fails under concurrency and how openat, O_NOFOLLOW, and fstat eliminate TOCTOU."
pubDate: "2025-01-12"
slug: "pwncollege-race-conditions-and-atomic-file-ops"
category: "Pwn"
series: "pwncollege"
seriesOrder: 12
difficulty: "Intermediate"
tags: ["pwncollege", "race-condition", "linux", "permissions", "pwn", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **pwn.college — Concurrency Bugs, TOCTOU Races & Atomic File Operations**, focusing on **Time-of-check to time-of-use (TOCTOU) races and descriptor-based syscalls** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## 1. Core Concept & Architecture

Why check-then-use filesystem logic (access followed by open) fails under concurrency and how openat, O_NOFOLLOW, and fstat eliminate TOCTOU.

### Why This Matters in Practice
Checking a pathname with stat/access and later opening that same path leaves a window where symlinks or directories can be swapped.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | Time-of-check to time-of-use (TOCTOU) races and descriptor-based syscalls |
| **Difficulty** | Intermediate |
| **Key Tags** | `#pwncollege` · `#race-condition` · `#linux` · `#permissions` · `#pwn` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```c
// Operate on the opened file descriptor, never re-resolve the pathname
int fd = openat(dirfd, name, O_RDONLY | O_NOFOLLOW | O_CLOEXEC);
if (fd < 0) return -1;
struct stat st;
if (fstat(fd, &st) != 0 || !S_ISREG(st.st_mode)) { close(fd); return -1; }
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Replace stat+open with open(O_NOFOLLOW) followed by fstat on the open descriptor.
- **Check:** Create temporary files securely with mkstemp or O_CREAT | O_EXCL.
- **Check:** Enable fs.protected_symlinks=1 and fs.protected_hardlinks=1 in sysctl.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

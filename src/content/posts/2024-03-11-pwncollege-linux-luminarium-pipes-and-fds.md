---
title: "pwn.college — Linux Luminarium: File Descriptors, Pipes & Process Trees"
description: "Mastering POSIX file descriptors (0/1/2), shell redirection order, named pipes, environment inheritance, and process lifecycle fundamentals."
pubDate: "2024-03-11"
slug: "pwncollege-linux-luminarium-pipes-and-fds"
category: "Linux"
series: "pwncollege"
seriesOrder: 1
difficulty: "Beginner"
tags: ["pwncollege", "linux", "bash-cli", "permissions", "elf-internals", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **pwn.college — Linux Luminarium: File Descriptors, Pipes & Process Trees**, focusing on **POSIX file descriptor tables, dup2 redirection, and process inheritance** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## 1. Core Concept & Architecture

Mastering POSIX file descriptors (0/1/2), shell redirection order, named pipes, environment inheritance, and process lifecycle fundamentals.

### Why This Matters in Practice
Misunderstanding file descriptor inheritance and shell quoting leads to accidental data leaks, broken pipelines, and unintended privilege exposure.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | POSIX file descriptor tables, dup2 redirection, and process inheritance |
| **Difficulty** | Beginner |
| **Key Tags** | `#pwncollege` · `#linux` · `#bash-cli` · `#permissions` · `#elf-internals` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```bash
# Inspect open file descriptors of the current shell process
ls -la /proc/$$/fd
# Redirect stderr into stdout and tee cleanly into an audit log
./service_check 2>&1 | tee /tmp/audit.log
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Remember redirections are evaluated left-to-right (2>&1 must follow > file).
- **Check:** Close unneeded file descriptors with O_CLOEXEC before execve in C programs.
- **Check:** Verify environment variables and umask in privileged wrapper scripts.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/ringo.gif)

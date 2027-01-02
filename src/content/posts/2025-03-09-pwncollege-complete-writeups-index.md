---
title: "pwn.college — Complete Write-ups Index"
description: "Complete master index of all 20 pwn.college write-ups — organized with difficulty badges, categories, and direct links."
pubDate: "2026-12-17"
slug: "pwncollege-complete-writeups-index"
category: "Pwn"
series: "pwncollege"
seriesOrder: -1
isSeriesIndex: true
difficulty: "Advanced"
tags: ["pwncollege", "pwn", "mitigations", "sql-injection", "linux", "x86-64", "elf-internals"]
officialUrl: "https://pwn.college/"
comments: true
readingTime: 3
---

Welcome to the master index for **pwn.college** — Deep Linux binary & system security dojos: x86-64 assembly, GDB, shellcode, ROP, format strings, heap tcache, seccomp, and kernel basics.

![Suisei Index](/assets/images/picoctf/suisei-3.gif)

---

## Track Overview

- **Platform / Track:** pwn.college ([Browse interactive track view →](/series/pwncollege/))
- **Total Deep Write-ups:** **20**
- **Difficulty Spread:** 5 Beginner · 8 Intermediate · 7 Advanced
- **Domains Covered:** Pwn (13), Linux (3), Reverse Engineering (3), Web (1)
- **Official Portal:** [https://pwn.college/](https://pwn.college/)

---

## Complete Challenge Directory (20 Write-ups)

| # | Challenge / Topic | Category | Difficulty |
|---:|---|---|---|
| 01 | [pwn.college — Linux Luminarium: File Descriptors, Pipes & Process Trees](/posts/pwncollege-linux-luminarium-pipes-and-fds/) | Linux | Beginner |
| 02 | [pwn.college — Debugging Refresher: GDB, Breakpoints & Stack Inspection](/posts/pwncollege-gdb-pwndbg-debugging-workflow/) | Reverse Engineering | Beginner |
| 03 | [pwn.college — Memory Errors, Stack Layouts & Compiler Canaries](/posts/pwncollege-memory-safety-and-stack-canaries/) | Pwn | Intermediate |
| 04 | [pwn.college — Code Reuse Concepts, ASLR Entropy & Control-Flow Integrity](/posts/pwncollege-rop-aslr-and-cfi-mitigations/) | Pwn | Advanced |
| 05 | [pwn.college — Linux Kernel Modules, copy_from_user & ioctl Security](/posts/pwncollege-linux-kernel-modules-and-ioctl-auditing/) | Pwn | Advanced |
| 06 | [pwn.college — Concurrency Bugs, TOCTOU Races & Atomic File Operations](/posts/pwncollege-race-conditions-and-atomic-file-ops/) | Pwn | Intermediate |
| 07 | [pwn.college — x86-64 Calling Conventions, Stack Frames & Syscall ABI](/posts/pwncollege-assembly-crash-course-calling-conventions/) | Reverse Engineering | Beginner |
| 08 | [pwn.college — Memory Errors: Signedness Bugs, Integer Wrap & OOB Reads](/posts/pwncollege-memory-errors-integer-overflow-and-oob/) | Pwn | Intermediate |
| 09 | [pwn.college — Auditing Seccomp-BPF Filters for Architecture & Syscall Gaps](/posts/pwncollege-seccomp-sandbox-escape-auditing/) | Pwn | Advanced |
| 10 | [pwn.college — Linux Kernel Security: `ioctl`, `copy_from_user`, SMEP & SMAP](/posts/pwncollege-kernel-module-ioctl-and-smep-smap/) | Pwn | Advanced |
| 11 | [pwn.college — Automating Dynamic Analysis with GDB Python & Pwntools](/posts/pwncollege-gdb-scripting-and-pwntools-debugging/) | Reverse Engineering | Intermediate |
| 12 | [pwn.college — Assembly Crash Course: Stack Prologue, Epilogue & Syscall ABI](/posts/pwncollege-asm-stack-frames-and-linux-syscalls/) | Pwn | Beginner |
| 13 | [pwn.college — Memory Errors: Off-by-One Loop Bounds & Null-Byte Hygiene](/posts/pwncollege-memory-errors-off-by-one-frame-bugs/) | Pwn | Intermediate |
| 14 | [pwn.college — Shellcode Labs: Why W^X Memory Policies & NX Are Mandatory](/posts/pwncollege-shellcode-nx-and-w-xor-x-enforced/) | Pwn | Intermediate |
| 15 | [pwn.college — SROP Concepts: Signal Frames & Kernel Return Verification](/posts/pwncollege-srop-sigreturn-frame-understanding/) | Pwn | Advanced |
| 16 | [pwn.college — Dynamic Allocator Misuse: glibc Chunk Headers & Bin Lifecycle](/posts/pwncollege-heap-tcache-and-fastbin-internals/) | Pwn | Advanced |
| 17 | [pwn.college — Sandboxing: Why chroot Alone Is Not a Security Boundary](/posts/pwncollege-sandboxing-chroot-vs-pivot-root/) | Linux | Intermediate |
| 18 | [pwn.college — Race Conditions: Eliminating Filesystem TOCTOU with openat2()](/posts/pwncollege-race-conditions-toctou-and-openat2/) | Linux | Intermediate |
| 19 | [pwn.college — Kernel Mitigations: SMEP, SMAP, KPTI, KASLR & CFI Overview](/posts/pwncollege-kernel-smep-smap-kpti-and-kaslr/) | Pwn | Advanced |
| 20 | [pwn.college — Web Security Dojo: HTTP Framing, Cookies & Access Control](/posts/pwncollege-web-dojo-http-and-session-hygiene/) | Web | Beginner |

---

## Suggested Study Flow

1. Start with the **Beginner** write-ups to lock in protocol, CLI, and triage habits before tackling **Intermediate** and **Advanced** challenges.
2. Click **✓ Mark Solved** (or open **📖 Focus** mode for distraction-free reading) at the top of any article — your progress updates the live **Skill Radar** and **Profile Card** on [/stats/](/stats/) and syncs across devices via Cloudflare D1.
3. Pair these walkthroughs with the deep defensive architecture guides in [/playbooks/](/playbooks/), or hit `Ctrl + K` anytime to jump straight to any challenge, tag, or track.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)

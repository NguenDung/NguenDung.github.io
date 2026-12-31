---
title: "pwn.college — Complete Binary & System Security Index"
description: "Complete master index of all 23 pwn.college walkthroughs — organized cleanly with difficulty badges, categories, and direct links."
pubDate: "2025-03-09"
slug: "pwncollege-complete-writeups-index"
category: "Pwn"
series: "pwncollege"
seriesOrder: -1
isSeriesIndex: true
difficulty: "Advanced"
tags: ["pwncollege","pwn","reverse-engineering","x86-64","mitigations","gdb","sql-injection"]
officialUrl: "https://pwn.college/"
comments: true
readingTime: 3
---

Hello again — **SuiiKawaii** here! 👋✨ Welcome to the complete, up-to-date directory for all **23** pwn.college write-ups. Every entry below is linked directly and grouped cleanly for fast study and review.

![Suisei Hub](/assets/images/picoctf/suisei-1.gif)

---

- **Total entries indexed:** **23** write-ups
- **Track archive page:** [Browse in Series View](/series/pwncollege/)
- **Updated:** Synced across the full **500-post** 2023–2026 blog archive

## Linux (2)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [pwn.college — Linux Luminarium: File Descriptors, Pipes & Process Trees](/posts/pwncollege-linux-luminarium-pipes-and-fds/) | Beginner | `#pwncollege` `#linux` `#bash-cli` `#permissions` |
| 2 | [pwn.college — Sandboxing Linux Processes with seccomp-bpf Allow-Lists](/posts/pwncollege-seccomp-bpf-sandboxing-design/) | Advanced | `#pwncollege` `#seccomp` `#linux` `#docker` |

## Reverse Engineering (5)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [pwn.college — x86-64 Assembly Crash Course: Registers, Flags & System V ABI](/posts/pwncollege-x86-64-assembly-registers-and-abi/) | Beginner | `#pwncollege` `#x86-64` `#reverse-engineering` `#elf-internals` |
| 2 | [pwn.college — Debugging Refresher: GDB, Breakpoints & Stack Inspection](/posts/pwncollege-gdb-pwndbg-debugging-workflow/) | Beginner | `#pwncollege` `#gdb` `#reverse-engineering` `#x86-64` |
| 3 | [pwn.college — Reverse Engineering Basics: ELF Sections & Control Flow Graphs](/posts/pwncollege-reverse-engineering-elf-control-flow/) | Intermediate | `#pwncollege` `#reverse-engineering` `#ghidra` `#elf-internals` |
| 4 | [pwn.college — x86-64 Calling Conventions, Stack Frames & Syscall ABI](/posts/pwncollege-assembly-crash-course-calling-conventions/) | Beginner | `#pwncollege` `#x86-64` `#reverse-engineering` `#elf-internals` |
| 5 | [pwn.college — Automating Dynamic Analysis with GDB Python & Pwntools](/posts/pwncollege-gdb-scripting-and-pwntools-debugging/) | Intermediate | `#pwncollege` `#gdb` `#pwntools` `#reverse-engineering` |

## Pwn (16)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [pwn.college — Memory Errors, Stack Layouts & Compiler Canaries](/posts/pwncollege-memory-safety-and-stack-canaries/) | Intermediate | `#pwncollege` `#pwn` `#buffer-overflow` `#memory-corruption` |
| 2 | [pwn.college — NX/DEP, W^X Memory Policies & Code-Data Separation](/posts/pwncollege-nx-bit-and-code-data-separation/) | Intermediate | `#pwncollege` `#pwn` `#shellcode` `#mitigations` |
| 3 | [pwn.college — Code Reuse Concepts, ASLR Entropy & Control-Flow Integrity](/posts/pwncollege-rop-aslr-and-cfi-mitigations/) | Advanced | `#pwncollege` `#pwn` `#rop` `#mitigations` |
| 4 | [pwn.college — Format String Safety, Specifier Audits & Compiler Warnings](/posts/pwncollege-format-string-safety-and-auditing/) | Intermediate | `#pwncollege` `#pwn` `#format-string` `#memory-corruption` |
| 5 | [pwn.college — Heap Allocator Internals, Tcache & Preventing UAF Bugs](/posts/pwncollege-heap-allocator-and-lifetime-safety/) | Advanced | `#pwncollege` `#pwn` `#heap` `#memory-corruption` |
| 6 | [pwn.college — Linux Kernel Modules, copy_from_user & ioctl Security](/posts/pwncollege-linux-kernel-modules-and-ioctl-auditing/) | Advanced | `#pwncollege` `#kernel` `#linux` `#pwn` |
| 7 | [pwn.college — Concurrency Bugs, TOCTOU Races & Atomic File Operations](/posts/pwncollege-race-conditions-and-atomic-file-ops/) | Intermediate | `#pwncollege` `#race-condition` `#linux` `#permissions` |
| 8 | [pwn.college — Clean Binary Protocol Testing with Python & Pwntools](/posts/pwncollege-pwntools-and-automated-protocol-testing/) | Intermediate | `#pwncollege` `#pwntools` `#automation` `#pwn` |
| 9 | [pwn.college — Shellcoding Constraints & Why NX (W^X) Changes Everything](/posts/pwncollege-shellcoding-constraints-and-nx-defense/) | Intermediate | `#pwncollege` `#pwn` `#shellcode` `#x86-64` |
| 10 | [pwn.college — Memory Errors: Signedness Bugs, Integer Wrap & OOB Reads](/posts/pwncollege-memory-errors-integer-overflow-and-oob/) | Intermediate | `#pwncollege` `#pwn` `#memory-corruption` `#buffer-overflow` |
| 11 | [pwn.college — Return-Oriented Programming & Intel CET Shadow Stack Defense](/posts/pwncollege-rop-chain-anatomy-and-cet-cfi/) | Advanced | `#pwncollege` `#pwn` `#rop` `#mitigations` |
| 12 | [pwn.college — Glibc Heap Internals: Tcache, Fastbins & Safe-Linking](/posts/pwncollege-heap-tcache-and-safe-linking-internals/) | Advanced | `#pwncollege` `#pwn` `#heap` `#memory-corruption` |
| 13 | [pwn.college — Auditing Seccomp-BPF Filters for Architecture & Syscall Gaps](/posts/pwncollege-seccomp-sandbox-escape-auditing/) | Advanced | `#pwncollege` `#pwn` `#seccomp` `#kernel` |
| 14 | [pwn.college — FILE Stream Internals (`_IO_FILE`) & Glibc Vtable Verification](/posts/pwncollege-file-struct-fsop-and-vtable-hardening/) | Advanced | `#pwncollege` `#pwn` `#heap` `#elf-internals` |
| 15 | [pwn.college — Linux Kernel Security: `ioctl`, `copy_from_user`, SMEP & SMAP](/posts/pwncollege-kernel-module-ioctl-and-smep-smap/) | Advanced | `#pwncollege` `#pwn` `#kernel` `#linux` |
| 16 | [pwn.college — Filesystem TOCTOU Races: Replacing `access()` with `openat()`](/posts/pwncollege-race-conditions-toctou-and-openat/) | Intermediate | `#pwncollege` `#pwn` `#race-condition` `#linux` |

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

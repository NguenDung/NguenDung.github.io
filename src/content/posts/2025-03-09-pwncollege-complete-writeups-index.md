---
title: "pwn.college — Complete Write-ups Index"
description: "Complete master index of all 45 pwn.college walkthroughs — organized cleanly with difficulty badges, categories, and direct links."
pubDate: "2025-03-09"
slug: "pwncollege-complete-writeups-index"
category: "Pwn"
series: "pwncollege"
seriesOrder: -1
isSeriesIndex: true
difficulty: "Advanced"
tags: ["pwncollege", "pwn", "mitigations", "sql-injection", "linux", "x86-64", "elf-internals"]
officialUrl: "https://pwn.college/"
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Welcome to the complete, up-to-date directory for all **45** pwn.college write-ups. Every entry below is linked directly and grouped cleanly for fast study and review.

![Suisei Hub](/assets/images/binary/sui.gif)

---

- **Total entries indexed:** **45** write-ups
- **Track archive page:** [Browse in Series View](/series/pwncollege/)
- **Updated:** Synced across the full **1,000-post** 2023–2026 blog archive

## Linux (6)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [pwn.college — Linux Luminarium: File Descriptors, Pipes & Process Trees](/posts/pwncollege-linux-luminarium-pipes-and-fds/) | Beginner | `#pwncollege` `#linux` `#bash-cli` `#permissions` |
| 2 | [pwn.college — Sandboxing Linux Processes with seccomp-bpf Allow-Lists](/posts/pwncollege-seccomp-bpf-sandboxing-design/) | Advanced | `#pwncollege` `#seccomp` `#linux` `#docker` |
| 3 | [pwn.college — Sandboxing: Why chroot Alone Is Not a Security Boundary](/posts/pwncollege-sandboxing-chroot-vs-pivot-root/) | Intermediate | `#pwncollege` `#linux` `#seccomp` `#docker` |
| 4 | [pwn.college — Sandboxing: Auditing Seccomp-BPF Filters & Path Syscalls](/posts/pwncollege-sandboxing-seccomp-notify-and-bpf/) | Advanced | `#pwncollege` `#linux` `#seccomp` `#kernel` |
| 5 | [pwn.college — Race Conditions: Eliminating Filesystem TOCTOU with openat2()](/posts/pwncollege-race-conditions-toctou-and-openat2/) | Intermediate | `#pwncollege` `#linux` `#race-condition` `#priv-esc` |
| 6 | [pwn.college — Linux Luminarium: Processes, Signals, Pipes & Permissions](/posts/pwncollege-linux-luminarium-pipes-and-signals/) | Beginner | `#pwncollege` `#linux` `#bash-cli` `#permissions` |

## Reverse Engineering (6)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [pwn.college — x86-64 Assembly Crash Course: Registers, Flags & System V ABI](/posts/pwncollege-x86-64-assembly-registers-and-abi/) | Beginner | `#pwncollege` `#x86-64` `#reverse-engineering` `#elf-internals` |
| 2 | [pwn.college — Debugging Refresher: GDB, Breakpoints & Stack Inspection](/posts/pwncollege-gdb-pwndbg-debugging-workflow/) | Beginner | `#pwncollege` `#gdb` `#reverse-engineering` `#x86-64` |
| 3 | [pwn.college — Reverse Engineering Basics: ELF Sections & Control Flow Graphs](/posts/pwncollege-reverse-engineering-elf-control-flow/) | Intermediate | `#pwncollege` `#reverse-engineering` `#ghidra` `#elf-internals` |
| 4 | [pwn.college — x86-64 Calling Conventions, Stack Frames & Syscall ABI](/posts/pwncollege-assembly-crash-course-calling-conventions/) | Beginner | `#pwncollege` `#x86-64` `#reverse-engineering` `#elf-internals` |
| 5 | [pwn.college — Automating Dynamic Analysis with GDB Python & Pwntools](/posts/pwncollege-gdb-scripting-and-pwntools-debugging/) | Intermediate | `#pwncollege` `#gdb` `#pwntools` `#reverse-engineering` |
| 6 | [pwn.college — Debugging Refresher: GDB Breakpoints, x/gx & Register Diffs](/posts/pwncollege-gdb-disassembly-and-memory-examine/) | Beginner | `#pwncollege` `#reverse-engineering` `#gdb` `#x86-64` |

## Pwn (32)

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
| 17 | [pwn.college — Assembly Crash Course: x86-64 Registers, RFLAGS & Memory Modes](/posts/pwncollege-asm-registers-flags-and-addressing/) | Beginner | `#pwncollege` `#pwn` `#x86-64` `#reverse-engineering` |
| 18 | [pwn.college — Assembly Crash Course: Stack Prologue, Epilogue & Syscall ABI](/posts/pwncollege-asm-stack-frames-and-linux-syscalls/) | Beginner | `#pwncollege` `#pwn` `#x86-64` `#elf-internals` |
| 19 | [pwn.college — Memory Errors: Signed vs Unsigned Size Comparisons in C](/posts/pwncollege-memory-errors-integer-signedness/) | Intermediate | `#pwncollege` `#pwn` `#memory-corruption` `#mitigations` |
| 20 | [pwn.college — Memory Errors: Off-by-One Loop Bounds & Null-Byte Hygiene](/posts/pwncollege-memory-errors-off-by-one-frame-bugs/) | Intermediate | `#pwncollege` `#pwn` `#buffer-overflow` `#mitigations` |
| 21 | [pwn.college — Memory Errors: Stack Canary Design & Preventing Info Leaks](/posts/pwncollege-memory-errors-canary-leaks-and-tls/) | Intermediate | `#pwncollege` `#pwn` `#mitigations` `#x86-64` |
| 22 | [pwn.college — Shellcode Labs: Why W^X Memory Policies & NX Are Mandatory](/posts/pwncollege-shellcode-nx-and-w-xor-x-enforced/) | Intermediate | `#pwncollege` `#pwn` `#shellcode` `#mitigations` |
| 23 | [pwn.college — ROP Dojo: Return-Oriented Programming vs Hardware Shadow Stacks](/posts/pwncollege-rop-gadget-hygiene-and-intel-cet/) | Advanced | `#pwncollege` `#pwn` `#rop` `#mitigations` |
| 24 | [pwn.college — SROP Concepts: Signal Frames & Kernel Return Verification](/posts/pwncollege-srop-sigreturn-frame-understanding/) | Advanced | `#pwncollege` `#pwn` `#rop` `#kernel` |
| 25 | [pwn.college — Format Strings: How _FORTIFY_SOURCE=3 Blocks Writable %n](/posts/pwncollege-format-strings-fortify-source-3/) | Intermediate | `#pwncollege` `#pwn` `#format-string` `#mitigations` |
| 26 | [pwn.college — Dynamic Allocator Misuse: glibc Chunk Headers & Bin Lifecycle](/posts/pwncollege-heap-tcache-and-fastbin-internals/) | Advanced | `#pwncollege` `#pwn` `#heap` `#memory-corruption` |
| 27 | [pwn.college — Heap Hardening: glibc Safe-Linking, Scudo & mimalloc](/posts/pwncollege-heap-safe-linking-and-hardened-malloc/) | Advanced | `#pwncollege` `#pwn` `#heap` `#mitigations` |
| 28 | [pwn.college — File Struct Internals: _IO_FILE Flags & vtable Verification](/posts/pwncollege-heap-fsop-and-io-vtable-integrity/) | Advanced | `#pwncollege` `#pwn` `#heap` `#elf-internals` |
| 29 | [pwn.college — Kernel Security: Validating copy_from_user() & ioctl Bounds](/posts/pwncollege-kernel-module-ioctl-input-validation/) | Advanced | `#pwncollege` `#pwn` `#kernel` `#memory-corruption` |
| 30 | [pwn.college — Kernel Mitigations: SMEP, SMAP, KPTI, KASLR & CFI Overview](/posts/pwncollege-kernel-smep-smap-kpti-and-kaslr/) | Advanced | `#pwncollege` `#pwn` `#kernel` `#mitigations` |
| 31 | [pwn.college — Microarchitectural Security: Spectre, Retpoline & Constant-Time](/posts/pwncollege-microarch-spectre-and-retpoline/) | Advanced | `#pwncollege` `#pwn` `#kernel` `#mitigations` |
| 32 | [pwn.college — Automated Bug Discovery: Writing Fast AFL++ & LibFuzzer Harnesses](/posts/pwncollege-fuzzing-aflpp-and-asan-harnessing/) | Intermediate | `#pwncollege` `#pwn` `#automation` `#memory-corruption` |

## Web (1)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [pwn.college — Web Security Dojo: HTTP Framing, Cookies & Access Control](/posts/pwncollege-web-dojo-http-and-session-hygiene/) | Beginner | `#pwncollege` `#web` `#http` `#cookies-sessions` |

---

## Thanks for reading!

Bookmark this index and check off challenges with **✓ Solved** as you work through the track — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

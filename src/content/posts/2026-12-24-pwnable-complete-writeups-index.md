---
title: "pwnable.kr & .tw — Complete Write-ups Index"
description: "Complete master index of all 38 pwnable.kr & .tw walkthroughs — organized cleanly with difficulty badges, categories, and direct links."
pubDate: "2026-12-24"
slug: "pwnable-complete-writeups-index"
category: "Pwn"
series: "pwnable"
seriesOrder: -1
isSeriesIndex: true
difficulty: "Advanced"
tags: ["pwnable", "pwn", "mitigations", "elf-internals", "linux", "x86-64", "memory-corruption"]
officialUrl: "https://pwnable.kr/"
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Welcome to the complete, up-to-date directory for all **38** pwnable.kr & .tw write-ups. Every entry below is linked directly and grouped cleanly for fast study and review.

![Suisei Hub](/assets/images/binary/sui.gif)

---

- **Total entries indexed:** **38** write-ups
- **Track archive page:** [Browse in Series View](/series/pwnable/)
- **Updated:** Synced across the full **1,000-post** 2023–2026 blog archive

## Pwn (28)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [pwnable.kr — fd: POSIX File Descriptors & Standard Input Internals](/posts/pwnable-fd-file-descriptors-and-posix-io/) | Beginner | `#pwnable` `#pwn` `#elf-internals` `#linux` |
| 2 | [pwnable.kr — collision: 32-Bit Word Summing vs Cryptographic Hashes](/posts/pwnable-collision-md5-and-32bit-checksums/) | Beginner | `#pwnable` `#pwn` `#prng-hashing` `#x86-64` |
| 3 | [pwnable.kr — bof: Stack Frame Adjacent Variables & gets() Removal](/posts/pwnable-bof-stack-canary-and-bounds-checks/) | Beginner | `#pwnable` `#pwn` `#buffer-overflow` `#mitigations` |
| 4 | [pwnable.kr — passcode: Uninitialized Stack Slots & Compiler Warnings](/posts/pwnable-passcode-uninitialized-stack-variables/) | Intermediate | `#pwnable` `#pwn` `#got-overwrite` `#mitigations` |
| 5 | [pwnable.kr — mistake: C Operator Precedence (= vs <) in Security Code](/posts/pwnable-mistake-c-operator-precedence-pitfalls/) | Beginner | `#pwnable` `#pwn` `#elf-internals` `#xor` |
| 6 | [pwnable.kr — blackjack: Negative Value Checks & Game-State Integrity](/posts/pwnable-blackjack-integer-validation-and-state/) | Beginner | `#pwnable` `#pwn` `#memory-corruption` `#automation` |
| 7 | [pwnable.kr — lotto: Set-Membership Logic Bugs in Nested C Loops](/posts/pwnable-lotto-nested-loop-comparison-logic/) | Beginner | `#pwnable` `#pwn` `#prng-hashing` `#elf-internals` |
| 8 | [pwnable.kr — uaf: C++ Object Lifetimes, Smart Pointers & Use-After-Free](/posts/pwnable-uaf-cpp-vtable-and-lifetime-hygiene/) | Intermediate | `#pwnable` `#pwn` `#heap` `#memory-corruption` |
| 9 | [pwnable.kr — memcpy: SSE movdqa 16-Byte Alignment & ABI Contracts](/posts/pwnable-memcpy-sse-16byte-stack-alignment/) | Intermediate | `#pwnable` `#pwn` `#x86-64` `#elf-internals` |
| 10 | [pwnable.kr — asm: Seccomp-BPF Syscall Allowlists & Sandboxing](/posts/pwnable-asm-seccomp-bpf-syscall-sandboxing/) | Intermediate | `#pwnable` `#pwn` `#seccomp` `#x86-64` |
| 11 | [pwnable.kr — unlink: Safe Unlinking Checks in Modern glibc malloc](/posts/pwnable-unlink-doubly-linked-list-hardening/) | Advanced | `#pwnable` `#pwn` `#heap` `#mitigations` |
| 12 | [pwnable.kr — horcruxes: Control-Flow Guardrails & Function Entry Checks](/posts/pwnable-horcruxes-ret-sled-and-cfi-lessons/) | Intermediate | `#pwnable` `#pwn` `#rop` `#mitigations` |
| 13 | [pwnable.kr — brainfuck: Tape Bounds Checking in Custom VMs & Interpreters](/posts/pwnable-brainfuck-bounds-checking-interpreters/) | Advanced | `#pwnable` `#pwn` `#got-overwrite` `#memory-corruption` |
| 14 | [pwnable.kr — md5 calculator: Separating PRNG State from Stack Canaries](/posts/pwnable-md5-calculator-prng-and-canary-entropy/) | Advanced | `#pwnable` `#pwn` `#prng-hashing` `#mitigations` |
| 15 | [pwnable.kr — simple login: Base64 Output Sizing & Frame Pointer Safety](/posts/pwnable-simple-login-base64-decode-sizing/) | Intermediate | `#pwnable` `#pwn` `#buffer-overflow` `#encoding` |
| 16 | [pwnable.kr — ascii_easy: Input Character Filters vs Non-Executable Memory](/posts/pwnable-ascii-easy-alphanumeric-constraints/) | Intermediate | `#pwnable` `#pwn` `#mitigations` `#rop` |
| 17 | [pwnable.kr — tiny_easy: Minimal ELF Headers & Full ASLR Entropy](/posts/pwnable-tiny-easy-elf-headers-and-aslr/) | Advanced | `#pwnable` `#pwn` `#elf-internals` `#mitigations` |
| 18 | [pwnable.kr — fsb: Format String Auditing Without Direct Stack Buffers](/posts/pwnable-fsb-format-specifier-stack-auditing/) | Advanced | `#pwnable` `#pwn` `#format-string` `#gdb` |
| 19 | [pwnable.kr — dragon: Signed char Wraparound & Checked Arithmetic](/posts/pwnable-dragon-signed-byte-integer-overflow/) | Intermediate | `#pwnable` `#pwn` `#memory-corruption` `#elf-internals` |
| 20 | [pwnable.kr — syscall: Read-Only sys_call_table & Kernel SMEP/SMAP](/posts/pwnable-syscall-linux-kernel-table-protections/) | Advanced | `#pwnable` `#pwn` `#kernel` `#mitigations` |
| 21 | [pwnable.tw — start: Minimal Assembly Programs & NX Enforcement](/posts/pwnable-tw-start-stack-layout-and-nx-defense/) | Intermediate | `#pwnable` `#pwn` `#x86-64` `#mitigations` |
| 22 | [pwnable.tw — orw: Inspecting Seccomp Filters with seccomp-tools](/posts/pwnable-tw-orw-seccomp-filter-analysis/) | Intermediate | `#pwnable` `#pwn` `#seccomp` `#x86-64` |
| 23 | [pwnable.tw — calc: Expression Parser Bounds & LibFuzzer Testing](/posts/pwnable-tw-calc-parser-bounds-and-fuzzing/) | Advanced | `#pwnable` `#pwn` `#memory-corruption` `#gdb` |
| 24 | [pwnable.tw — dubblesort: Handling scanf() Failures & Array Initialization](/posts/pwnable-tw-dubblesort-uninitialized-array-slots/) | Advanced | `#pwnable` `#pwn` `#buffer-overflow` `#mitigations` |
| 25 | [pwnable.tw — hacknote: Nullifying Freed Pointers & Heap Sanitizers](/posts/pwnable-tw-hacknote-heap-lifetimes-and-nulling/) | Advanced | `#pwnable` `#pwn` `#heap` `#memory-corruption` |
| 26 | [pwnable.tw — silver_bullet: Off-by-One Null Terminators in strncat()](/posts/pwnable-tw-silver-bullet-strncat-null-byte-bug/) | Advanced | `#pwnable` `#pwn` `#buffer-overflow` `#rop` |
| 27 | [pwnable.tw — tcache_tear: Modern glibc Tcache Key & Safe-Linking](/posts/pwnable-tw-tcache-tear-glibc-double-free-checks/) | Advanced | `#pwnable` `#pwn` `#heap` `#mitigations` |
| 28 | [pwnable.tw — seethefile: glibc FILE* vtable Verification & FSOP Defense](/posts/pwnable-tw-seethefile-file-struct-vtable-verify/) | Advanced | `#pwnable` `#pwn` `#heap` `#mitigations` |

## Reverse Engineering (3)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [pwnable.kr — flag: UPX Binary Packing & Static Unpacking Workflow](/posts/pwnable-flag-upx-packing-and-static-triage/) | Beginner | `#pwnable` `#reverse-engineering` `#upx-unpacking` `#elf-internals` |
| 2 | [pwnable.kr — leg: ARM Pipeline PC Offsets & Thumb Mode Reading](/posts/pwnable-leg-arm-pc-pipeline-and-thumb-mode/) | Intermediate | `#pwnable` `#reverse-engineering` `#elf-internals` `#gdb` |
| 3 | [pwnable.kr — fix: Single-Byte Instruction Impact & GDB Stepping](/posts/pwnable-fix-stack-alignment-and-gdb-tracing/) | Intermediate | `#pwnable` `#reverse-engineering` `#gdb` `#x86-64` |

## Crypto (1)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [pwnable.kr — random: Unseeded rand() Determinism vs getrandom()](/posts/pwnable-random-unseeded-prng-and-csprng/) | Beginner | `#pwnable` `#crypto` `#prng-hashing` `#pwn` |

## Linux (6)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [pwnable.kr — input: Mastering Process argv, envp, Pipes & Sockets](/posts/pwnable-input-argv-env-pipes-and-sockets/) | Intermediate | `#pwnable` `#linux` `#elf-internals` `#sockets` |
| 2 | [pwnable.kr — shellshock: Environment Variable Parsing & Patch History](/posts/pwnable-shellshock-bash-env-parsing-lesson/) | Beginner | `#pwnable` `#linux` `#bash-cli` `#mitigations` |
| 3 | [pwnable.kr — coin1: Interactive TCP Protocols & Binary Search Solvers](/posts/pwnable-coin1-binary-search-and-socket-automation/) | Beginner | `#pwnable` `#linux` `#sockets` `#automation` |
| 4 | [pwnable.kr — cmd1 & cmd2: Why Shell Blocklists Always Fail](/posts/pwnable-cmd1-and-cmd2-command-blocklist-limits/) | Intermediate | `#pwnable` `#linux` `#bash-cli` `#command-injection` |
| 5 | [pwnable.kr — blukat: Linux Group Ownership & Minimal File ACLs](/posts/pwnable-blukat-group-permissions-and-setgid/) | Beginner | `#pwnable` `#linux` `#permissions` `#suid` |
| 6 | [pwnable.kr — otp: POSIX Signals, RLIMIT_FSIZE & Checked Return Values](/posts/pwnable-otp-signal-handling-and-rlimit-fsize/) | Intermediate | `#pwnable` `#linux` `#elf-internals` `#priv-esc` |

---

## Thanks for reading!

Bookmark this index and check off challenges with **✓ Solved** as you work through the track — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

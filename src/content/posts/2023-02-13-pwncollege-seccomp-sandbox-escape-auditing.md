---
title: "pwn.college — Auditing Seccomp-BPF Filters for Architecture & Syscall Gaps"
description: "Checking BPF filters for missing `AUDIT_ARCH_X86_64` checks, `openat`/`openat2` equivalents, and `io_uring` bypasses."
pubDate: "2023-02-13"
slug: "pwncollege-seccomp-sandbox-escape-auditing"
category: "Pwn"
series: "pwncollege"
seriesOrder: 19
difficulty: "Advanced"
tags: ["pwncollege","pwn","seccomp","kernel","linux"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 8
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **pwn.college — Auditing Seccomp-BPF Filters for Architecture & Syscall Gaps**, focusing on **Seccomp allowlist design, architecture validation, and blocking equivalent syscalls** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## 1. Overview & Security Context

Checking BPF filters for missing `AUDIT_ARCH_X86_64` checks, `openat`/`openat2` equivalents, and `io_uring` bypasses.

### Root Cause & Core Principle
Denylist seccomp filters miss alternate syscall numbers (`openat` vs `open`, `execveat` vs `execve`) or 32-bit compatibility ABI syscalls.

| Field | Detail |
|---|---|
| **Core Focus** | Seccomp allowlist design, architecture validation, and blocking equivalent syscalls |
| **Difficulty** | Advanced |
| **Category** | Pwn |
| **Tags** | `#pwncollege` · `#pwn` · `#seccomp` · `#kernel` · `#linux` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Dump and inspect a binary's active seccomp BPF filter rules with seccomp-tools
seccomp-tools dump ./sandboxed_binary
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Always build Seccomp policies as strict allowlists (`SCMP_ACT_KILL_PROCESS` default) instead of denylists.
- **Action:** Validate `seccomp_data.arch == AUDIT_ARCH_X86_64` as the very first BPF instruction.
- **Action:** Inspect `openat2`, `execveat`, `process_vm_writev`, and `io_uring` when reviewing syscall sets.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

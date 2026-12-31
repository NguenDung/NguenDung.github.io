---
title: "Linux Process Sandboxing: Capabilities, Namespaces, Landlock & Seccomp-BPF"
description: "Reducing kernel attack surface in Linux services and CTF challenges by dropping root capabilities, confining filesystem access with Landlock, and filtering syscalls."
pubDate: "2026-09-02"
slug: "linux-capabilities-seccomp-bpf-sandboxing"
category: "Playbooks"
difficulty: "Advanced"
tags: ["playbook","linux","seccomp","kernel","pwn"]
featured: false
comments: true
readingTime: 9
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Linux Process Sandboxing: Capabilities, Namespaces, Landlock & Seccomp-BPF**, focusing on **Defense-in-depth process isolation with Seccomp-BPF, Landlock LSM, and systemd hardening** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Overview & Security Context

Reducing kernel attack surface in Linux services and CTF challenges by dropping root capabilities, confining filesystem access with Landlock, and filtering syscalls.

### Root Cause & Core Principle
Services running with full UID 0 or unrestricted syscalls turn minor memory bugs into full host takeover via `execve`, `ptrace`, or `io_uring` abuse.

| Field | Detail |
|---|---|
| **Core Focus** | Defense-in-depth process isolation with Seccomp-BPF, Landlock LSM, and systemd hardening |
| **Difficulty** | Advanced |
| **Category** | Playbooks |
| **Tags** | `#playbook` · `#linux` · `#seccomp` · `#kernel` · `#pwn` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```ini
# Minimal hardened systemd unit profile for network-facing Linux daemons
[Service]
DynamicUser=yes
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
CapabilityBoundingSet=
SystemCallFilter=@system-service ~@privileged ~@resources
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Set `NoNewPrivileges=yes` and drop all Linux capabilities unless explicitly required (e.g. `CAP_NET_BIND_SERVICE`).
- **Action:** Audit Seccomp filters for 32-bit `int 0x80` / x32 ABI bypasses by verifying `AUDIT_ARCH_X86_64` first.
- **Action:** Combine Landlock filesystem sandboxing with read-only root filesystems for untrusted parser workers.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

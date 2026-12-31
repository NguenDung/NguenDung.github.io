---
title: "pwn.college — Linux Kernel Security: `ioctl`, `copy_from_user`, SMEP & SMAP"
description: "Auditing custom Linux kernel drivers for unchecked user-space pointers, missing `copy_from_user`, and hardware SMEP/SMAP/KASLR mitigations."
pubDate: "2023-03-13"
slug: "pwncollege-kernel-module-ioctl-and-smep-smap"
category: "Pwn"
series: "pwncollege"
seriesOrder: 21
difficulty: "Advanced"
tags: ["pwncollege","pwn","kernel","linux","mitigations"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 9
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **pwn.college — Linux Kernel Security: `ioctl`, `copy_from_user`, SMEP & SMAP**, focusing on **Safe user/kernel boundary copies (`copy_from_user`/`copy_to_user`) and SMEP/SMAP/KASLR** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## 1. Overview & Security Context

Auditing custom Linux kernel drivers for unchecked user-space pointers, missing `copy_from_user`, and hardware SMEP/SMAP/KASLR mitigations.

### Root Cause & Core Principle
Dereferencing user pointers directly in ring 0 or missing bounds checks on `ioctl` structs causes kernel memory corruption and local privilege escalation.

| Field | Detail |
|---|---|
| **Core Focus** | Safe user/kernel boundary copies (`copy_from_user`/`copy_to_user`) and SMEP/SMAP/KASLR |
| **Difficulty** | Advanced |
| **Category** | Pwn |
| **Tags** | `#pwncollege` · `#pwn` · `#kernel` · `#linux` · `#mitigations` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```c
// Always copy untrusted user buffers safely with explicit size caps in kernel drivers
if (len > sizeof(kbuf) || copy_from_user(kbuf, user_ptr, len)) {
    return -EFAULT;
}
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Never dereference user-space pointers directly in kernel mode—use `copy_from_user` / `copy_to_user`.
- **Action:** Ensure KASLR, SMEP, SMAP, `kptr_restrict=2`, and `dmesg_restrict=1` are enabled on production kernels.
- **Action:** Restrict `/dev/*` custom driver nodes to root/specific groups and fuzz `ioctl` interfaces with syzkaller.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

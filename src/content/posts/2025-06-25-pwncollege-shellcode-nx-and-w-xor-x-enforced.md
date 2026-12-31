---
title: "pwn.college — Shellcode Labs: Why W^X Memory Policies & NX Are Mandatory"
description: "Auditing mmap/mprotect calls so memory pages are never both writable and executable — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-06-25"
slug: "pwncollege-shellcode-nx-and-w-xor-x-enforced"
category: "Pwn"
series: "pwncollege"
seriesOrder: 30
difficulty: "Intermediate"
tags: ["pwncollege", "pwn", "shellcode", "mitigations"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **pwn.college — Shellcode Labs: Why W^X Memory Policies & NX Are Mandatory**, focusing on **Auditing mmap/mprotect calls so memory pages are never both writable and executable** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/narnia/sui.gif)

---

## 1. Overview & Security Context

Auditing mmap/mprotect calls so memory pages are never both writable and executable — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Pwn** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Auditing mmap/mprotect calls so memory pages are never both writable and executable |
| **Difficulty** | Intermediate |
| **Category** | Pwn |
| **Tags** | `#pwncollege` · `#pwn` · `#shellcode` · `#mitigations` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Verify ELF binary hardening mitigations & compile with modern protections
checksec --file=./target_bin
gcc -O2 -Wall -Wextra -Werror=format-security \
    -fstack-protector-strong -D_FORTIFY_SOURCE=3 \
    -fPIE -pie -Wl,-z,relro,-z,now -o hardened_bin main.c
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, binaries, or cloud events cross into privileged logic.
2. **Verify reproducibly:** Script deterministic verification checks so fixes remain testable in CI and post-patch audits.
3. **Harden structurally:** Replace brittle blocklists with architecture-level guarantees (strict schemas, AEAD, least privilege, and modern compiler mitigations).

---

## 3. Defensive Checklist

- **Action:** Enable `-fstack-protector-strong`, `-D_FORTIFY_SOURCE=3`, Full RELRO (`-z,relro,-z,now`), and PIE.
- **Action:** Validate unsigned lengths before every buffer copy and zero pointers immediately after `free()`.
- **Action:** Run AddressSanitizer (ASan) + UBSan + LibFuzzer continuously in CI before shipping C/C++ builds.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)

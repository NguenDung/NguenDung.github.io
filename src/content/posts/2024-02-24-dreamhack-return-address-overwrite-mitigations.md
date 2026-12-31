---
title: "Dreamhack — Return Address Overwrite: Stack Canaries & Bounded Reads"
description: "Comparing unbounded scanf(\"%s\") against width-bounded inputs with -fstack-protector-strong — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-02-24"
slug: "dreamhack-return-address-overwrite-mitigations"
category: "Pwn"
series: "dreamhack"
seriesOrder: 19
difficulty: "Beginner"
tags: ["dreamhack", "pwn", "buffer-overflow", "mitigations"]
officialUrl: "https://dreamhack.io/"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Dreamhack — Return Address Overwrite: Stack Canaries & Bounded Reads**, focusing on **Comparing unbounded scanf("%s") against width-bounded inputs with -fstack-protector-strong** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/behemoth/sui.gif)

---

## 1. Overview & Security Context

Comparing unbounded scanf("%s") against width-bounded inputs with -fstack-protector-strong — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Pwn** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Comparing unbounded scanf("%s") against width-bounded inputs with -fstack-protector-strong |
| **Difficulty** | Beginner |
| **Category** | Pwn |
| **Tags** | `#dreamhack` · `#pwn` · `#buffer-overflow` · `#mitigations` |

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

![Otsumachi](/assets/images/advice/cinema.gif)

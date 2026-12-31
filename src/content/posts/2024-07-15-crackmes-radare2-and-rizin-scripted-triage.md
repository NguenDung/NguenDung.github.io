---
title: "Crackmes RE — Fast CLI Binary Triage with Rizin & Cutter"
description: "Cross-referencing strings, call graphs, and patching test checks in Rizin — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-07-15"
slug: "crackmes-radare2-and-rizin-scripted-triage"
category: "Reverse Engineering"
series: "crackmes"
seriesOrder: 30
difficulty: "Beginner"
tags: ["crackmes", "reverse-engineering", "elf-internals", "automation"]
officialUrl: "https://crackmes.one/"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Crackmes RE — Fast CLI Binary Triage with Rizin & Cutter**, focusing on **Cross-referencing strings, call graphs, and patching test checks in Rizin** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## 1. Overview & Security Context

Cross-referencing strings, call graphs, and patching test checks in Rizin — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Reverse Engineering** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Cross-referencing strings, call graphs, and patching test checks in Rizin |
| **Difficulty** | Beginner |
| **Category** | Reverse Engineering |
| **Tags** | `#crackmes` · `#reverse-engineering` · `#elf-internals` · `#automation` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Clean static & dynamic ELF triage checklist in an isolated sandbox
file ./sample.bin
readelf -hS ./sample.bin | head -n 35
strings -n 6 ./sample.bin | head -n 30
nm -C --defined-only ./sample.bin 2>/dev/null | head -n 20
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, binaries, or cloud events cross into privileged logic.
2. **Verify reproducibly:** Script deterministic verification checks so fixes remain testable in CI and post-patch audits.
3. **Harden structurally:** Replace brittle blocklists with architecture-level guarantees (strict schemas, AEAD, least privilege, and modern compiler mitigations).

---

## 3. Defensive Checklist

- **Action:** Analyze untrusted binaries strictly inside ephemeral, network-isolated sandboxes or containers.
- **Action:** Document recovered structs, constants, and control-flow invariants reproducibly in Ghidra/Python.
- **Action:** Translate confirmed malware/binary indicators into narrow, low-false-positive YARA rules.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

---
title: "picoCTF — ARMssembly 0–2: Reading AArch64 Registers, Branches & Loops"
description: "Translating 64-bit ARM assembly (x0-x7, w0-w7, cmp, b.gt, ldr/str, add) into clean C pseudocode to trace arithmetic puzzles confidently."
pubDate: "2023-05-08"
slug: "picoctf-2021-armssembly-basics"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 83
difficulty: "Intermediate"
tags: ["picoctf", "reverse-engineering", "elf-internals", "ctf", "automation"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we walk through **picoCTF — ARMssembly 0–2: Reading AArch64 Registers, Branches & Loops**, breaking down **AArch64 (ARM64) calling convention, 32-bit w-registers, and loop tracing** with clean commands, code patterns, and defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Overview & Technical Context

Translating 64-bit ARM assembly (x0-x7, w0-w7, cmp, b.gt, ldr/str, add) into clean C pseudocode to trace arithmetic puzzles confidently.

### Root Cause & Security Principle
ARM64 uses load-store instructions and condition-flag branches that look unfamiliar at first to x86 readers, yet follow very clean fixed-width patterns.

| Field | Detail |
|---|---|
| **Core Focus** | AArch64 (ARM64) calling convention, 32-bit w-registers, and loop tracing |
| **Difficulty** | Intermediate |
| **Tags** | `#picoctf` · `#reverse-engineering` · `#elf-internals` · `#ctf` · `#automation` |

---

## 2. Practical Reference & Verification

Here is the clean command or reference pattern used to analyze, verify, or harden this topic:

```asm
; AArch64 comparison pattern: return max(w0, w1)
cmp w0, w1
b.le .L_second
ret
.L_second:
mov w0, w1
ret
```

### Analysis Notes
1. **Map the input & boundary first:** Confirm which bytes, headers, identities, or files cross from untrusted space into privileged logic.
2. **Automate repeatable checks:** Script parsing and verification in Python or Bash so results stay deterministic across labs and real audits.
3. **Pair every finding with a durable fix:** Prefer architectural controls (parameterization, AEAD, allow-lists, least privilege) over fragile patchwork filters.

---

## 3. Defensive Checklist

- **Action:** Remember w0..w7 are the lower 32 bits of x0..x7 and x0 holds the return value.
- **Action:** Track loop counters in stack slots ([sp, #offset]) carefully across branch targets.
- **Action:** Cross-check hand translations by assembling with aarch64-linux-gnu-gcc and qemu-aarch64.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/ringo.gif)

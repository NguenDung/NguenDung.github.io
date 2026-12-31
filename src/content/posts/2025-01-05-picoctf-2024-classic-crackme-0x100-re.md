---
title: "picoCTF 2024 — Classic Crackme 0x100: Inverting Modular Character Loops"
description: "Decompiling multi-round byte-shifting transformations in Ghidra and writing a clean Python inverse solver to recover the target credential."
pubDate: "2025-01-05"
slug: "picoctf-2024-classic-crackme-0x100-re"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 94
difficulty: "Intermediate"
tags: ["picoctf","reverse-engineering","ghidra","gdb","x86-64"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **picoCTF 2024 — Classic Crackme 0x100: Inverting Modular Character Loops**, focusing on **Decompiling bitwise/modular byte loops and inverting forward transforms cleanly in Python** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Overview & Security Context

Decompiling multi-round byte-shifting transformations in Ghidra and writing a clean Python inverse solver to recover the target credential.

### Root Cause & Core Principle
Reversible client-side character transformations obfuscate expected inputs briefly but offer zero cryptographic secrecy against static decompilation.

| Field | Detail |
|---|---|
| **Core Focus** | Decompiling bitwise/modular byte loops and inverting forward transforms cleanly in Python |
| **Difficulty** | Intermediate |
| **Category** | Reverse Engineering |
| **Tags** | `#picoctf` · `#reverse-engineering` · `#ghidra` · `#gdb` · `#x86-64` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Invert a multi-round Caesar/modular alphabet transform over printable lowercase ASCII
def invert_round(ch: int, shift: int) -> int:
    return ((ch - ord('a') - shift) % 26) + ord('a')
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Never validate sensitive secrets or licenses solely on client-controlled binaries.
- **Action:** Use one-way salted password hashes (Argon2id) on the server instead of reversible transforms.
- **Action:** Strip debug symbols for release hygiene, while assuming determined analysts will still use Ghidra.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

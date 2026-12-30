---
title: "picoCTF — Java Bytecode & Decompilation Notes (javap & CFR)"
description: "Inspecting compiled JVM .class files with javap -c and clean decompilers to read character-by-character validation logic without executing untrusted jars."
pubDate: "2023-05-22"
slug: "picoctf-2022-fresh-java-bytecode"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 84
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "ghidra", "ctf", "automation"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we walk through **picoCTF — Java Bytecode & Decompilation Notes (javap & CFR)**, breaking down **JVM .class constant pool inspection and static Java decompilation** with clean commands, code patterns, and defensive takeaways.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## 1. Overview & Technical Context

Inspecting compiled JVM .class files with javap -c and clean decompilers to read character-by-character validation logic without executing untrusted jars.

### Root Cause & Security Principle
Java bytecode retains rich type, method, and constant-pool metadata, making static decompilation nearly identical to original source.

| Field | Detail |
|---|---|
| **Core Focus** | JVM .class constant pool inspection and static Java decompilation |
| **Difficulty** | Beginner |
| **Tags** | `#picoctf` · `#reverse-engineering` · `#ghidra` · `#ctf` · `#automation` |

---

## 2. Practical Reference & Verification

Here is the clean command or reference pattern used to analyze, verify, or harden this topic:

```bash
# Inspect JVM bytecode instructions and constant pool cleanly
javap -c -p KeygenMe.class | head -n 50
```

### Analysis Notes
1. **Map the input & boundary first:** Confirm which bytes, headers, identities, or files cross from untrusted space into privileged logic.
2. **Automate repeatable checks:** Script parsing and verification in Python or Bash so results stay deterministic across labs and real audits.
3. **Pair every finding with a durable fix:** Prefer architectural controls (parameterization, AEAD, allow-lists, least privilege) over fragile patchwork filters.

---

## 3. Defensive Checklist

- **Action:** Inspect suspicious .jar files with jar tf and javap before running them.
- **Action:** Never rely on client-side Java obfuscation alone to protect licensing or secrets.
- **Action:** Reconstruct reverse-ordered charAt() checks cleanly with a small Python script.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)

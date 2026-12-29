---
title: "picoCTF 2022 — Safe Opener & Fresh Java"
description: "Java bytecode & source reversing walkthrough for Safe Opener (Base64 key) and Fresh Java (decompiling KeygenMe.class with CFR/Jadx/Ghidra)."
pubDate: "2026-09-04"
slug: "picoctf-2022-safe-opener-and-fresh-java"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 50
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "encoding", "ghidra"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2022 — Safe Opener & Fresh Java

Halloo **SuiiKawaii** dessu!! Compiled `.class` Java bytecode decompiles almost back to original source! Let us solve **Safe Opener** and **Fresh Java**.

![Suisei](/assets/images/protections/sui.gif)

## Task

1. **Safe Opener:** Inspect `SafeOpener.java` and decode the hardcoded Base64 `encodedkey`.
2. **Fresh Java:** Decompile `KeygenMe.class` to recover the checked characters.

---

## A little bit of Theory

- Java `.class` files retain method names, control flow, and constants.
- Tools like `javap -c`, `cfr`, `jadx`, or Ghidra turn `.class` bytecode into clean readable Java in one step.

---

## Solution

### 1. Safe Opener
```bash
echo "cGwzYXMzX2wzdF9tM18xbnQwX3RoM19zYWYz" | base64 -d
echo ""
```

### 2. Fresh Java
```bash
# Decompile with jadx / cfr or inspect constants with javap -c KeygenMe.class
javap -c KeygenMe.class | grep -E "bipush|if_icmpne"
```
Read each `charAt(i) != 'x'` comparison in reverse order (from index 33 down to 0) to assemble `picoCTF{...}`!

---

## Troubleshooting & Defense

- `cfr` (`java -jar cfr.jar KeygenMe.class`) produces super clean Java source right in your terminal.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

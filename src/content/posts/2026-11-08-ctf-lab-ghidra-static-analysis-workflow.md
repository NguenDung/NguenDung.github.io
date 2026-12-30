---
title: "CTF Field Lab — Ghidra Static Analysis & Decompiler Workflow"
description: "Practical reverse engineering workflow in Ghidra: renaming variables, retyping structs, tracing cross-references (XREFs), and fixing decompiled arrays."
pubDate: "2026-03-14"
slug: "ctf-lab-ghidra-static-analysis-workflow"
category: "Reverse Engineering"
series: "ctf-labs"
seriesOrder: 8
difficulty: "Beginner"
tags: ["ctf-labs", "reverse-engineering", "ghidra", "elf-internals", "gdb"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 4
---

# CTF Field Lab — Ghidra Static Analysis & Decompiler Workflow

Halloo **SuiiKawaii** dessu!! Ghidra's free decompiler turns scary x86/ARM assembly into clean C pseudocode — here is how to read it twice as fast!

![Suisei](/assets/images/advice/suihi.gif)

## Task

Navigate stripped and unstripped ELF binaries cleanly in Ghidra.

---

## A little bit of Theory

- In a **stripped** binary (`main` symbol removed), open `entry` (`_start`) and click the first pointer passed to `__libc_start_main(main, ...)` — that is `main()`!
- Using **`L`** (rename variable/function) and **`Ctrl + L`** (retype variable, e.g., `undefined8` → `char *`) cleans up pseudocode dramatically.

---

## Solution

### 5-Step Ghidra Speedrun Checklist
1. Press **`Shift + E`** (*Defined Strings*) → search for prompts like `"Correct!"`, `"Flag"`, `"Password"`.
2. Click the string and check **XREFs** (`Ctrl + Shift + F`) to jump directly to the validating function.
3. Rename confusing `local_28` / `FUN_00101240` names with **`L`** as you understand them.
4. Retype arrays/buffers with **`Ctrl + L`** so Ghidra renders clean `buf[i]` indexing instead of ugly pointer math.
5. Export clean math/check loops into Python to invert them cleanly!

---

## Troubleshooting & Defense

- Use Ghidra for **understanding logic** and **GDB** for verifying runtime values — combining static + dynamic analysis beats either one alone!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

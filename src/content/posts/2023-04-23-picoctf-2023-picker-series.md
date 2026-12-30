---
title: "picoCTF — Picker I–IV: Python Dynamic Dispatch & Safe Function Tables"
description: "Why eval() and unchecked getattr() dispatch in Python CLI services create unintended behavior, and how explicit dictionary dispatch tables keep code safe."
pubDate: "2023-04-23"
slug: "picoctf-2023-picker-series"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 82
difficulty: "Intermediate"
tags: ["picoctf", "reverse-engineering", "automation", "ctf", "linux"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we walk through **picoCTF — Picker I–IV: Python Dynamic Dispatch & Safe Function Tables**, breaking down **Python eval() risks vs explicit allow-listed function dispatch maps** with clean commands, code patterns, and defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## 1. Overview & Technical Context

Why eval() and unchecked getattr() dispatch in Python CLI services create unintended behavior, and how explicit dictionary dispatch tables keep code safe.

### Root Cause & Security Principle
Passing user strings into eval() or dynamic symbol lookup exposes internal helper functions and arbitrary expression evaluation.

| Field | Detail |
|---|---|
| **Core Focus** | Python eval() risks vs explicit allow-listed function dispatch maps |
| **Difficulty** | Intermediate |
| **Tags** | `#picoctf` · `#reverse-engineering` · `#automation` · `#ctf` · `#linux` |

---

## 2. Practical Reference & Verification

Here is the clean command or reference pattern used to analyze, verify, or harden this topic:

```python
# Safe Python command dispatcher using an explicit allow-list map
COMMANDS = {
    "status": lambda: "OK",
    "version": lambda: "2.0",
}

def dispatch(name: str) -> str:
    fn = COMMANDS.get(name.strip())
    if fn is None:
        raise ValueError("Unsupported command")
    return fn()
```

### Analysis Notes
1. **Map the input & boundary first:** Confirm which bytes, headers, identities, or files cross from untrusted space into privileged logic.
2. **Automate repeatable checks:** Script parsing and verification in Python or Bash so results stay deterministic across labs and real audits.
3. **Pair every finding with a durable fix:** Prefer architectural controls (parameterization, AEAD, allow-lists, least privilege) over fragile patchwork filters.

---

## 3. Defensive Checklist

- **Action:** Replace eval() and exec() with ast.literal_eval() or explicit handler dictionaries.
- **Action:** Never expose internal module globals or reflection helpers to interactive input.
- **Action:** Write unit tests confirming unknown command names are cleanly rejected.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

---
title: "PortSwigger Academy — Avoiding OS Command Injection in Backend Services"
description: "Why invoking a shell interpreter with user arguments is dangerous and how argument-array APIs and native language libraries eliminate command injection."
pubDate: "2023-06-04"
slug: "portswigger-os-command-handling-without-shells"
category: "Web"
series: "portswigger"
seriesOrder: 9
difficulty: "Beginner"
tags: ["portswigger", "web", "command-injection", "linux", "bash-cli", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **PortSwigger Academy — Avoiding OS Command Injection in Backend Services**, focusing on **Process spawning vs shell evaluation boundaries** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## 1. Core Concept & Architecture

Why invoking a shell interpreter with user arguments is dangerous and how argument-array APIs and native language libraries eliminate command injection.

### Why This Matters in Practice
Passing interpolated user values to /bin/sh or cmd.exe lets metacharacters break out of argument boundaries and run unintended commands.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | Process spawning vs shell evaluation boundaries |
| **Difficulty** | Beginner |
| **Key Tags** | `#portswigger` · `#web` · `#command-injection` · `#linux` · `#bash-cli` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```python
import subprocess, re

# Never pass shell=True with user-influenced strings
def check_dns_label(host: str) -> str:
    if not re.fullmatch(r"[a-zA-Z0-9.-]{1,120}", host):
        raise ValueError("Invalid hostname")
    res = subprocess.run(
        ["dig", "+short", "--", host],
        shell=False, capture_output=True, text=True, timeout=5
    )
    return res.stdout
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Replace shell utilities with native standard-library APIs whenever available.
- **Check:** Use execFile / subprocess.run(..., shell=False) with strict argument arrays and `--` separators.
- **Check:** Validate user input against tight allow-list regexes before passing to any subprocess.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/ringo.gif)

---
title: "picoCTF 2024 — Format String 0 → 3: Stack Leaks & GOT Hardening"
description: "Inspecting uncontrolled `printf(user_input)` format specifiers (`%p`, `%s`, `%n`), PIE/RELRO protections, and why Full RELRO shuts down GOT hijacks."
pubDate: "2026-12-07"
slug: "picoctf-2024-format-string-0-to-3"
category: "Pwn"
series: "picoctf"
seriesOrder: 93
difficulty: "Intermediate"
tags: ["picoctf","pwn","format-string","got-overwrite","pwntools"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 8
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **picoCTF 2024 — Format String 0 → 3: Stack Leaks & GOT Hardening**, focusing on **Format string stack inspection, `%n` arbitrary write mechanics, and Full RELRO defense** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## 1. Overview & Security Context

Inspecting uncontrolled `printf(user_input)` format specifiers (`%p`, `%s`, `%n`), PIE/RELRO protections, and why Full RELRO shuts down GOT hijacks.

### Root Cause & Core Principle
Passing user input directly as the format string argument to `printf` exposes stack memory and permits arbitrary memory writes via `%n` when Partial RELRO leaves the GOT writable.

| Field | Detail |
|---|---|
| **Core Focus** | Format string stack inspection, `%n` arbitrary write mechanics, and Full RELRO defense |
| **Difficulty** | Intermediate |
| **Category** | Pwn |
| **Tags** | `#picoctf` · `#pwn` · `#format-string` · `#got-overwrite` · `#pwntools` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Verify compiler format hardening and Full RELRO on ELF binaries
checksec --file=./vuln
gcc -O2 -Wall -Werror=format-security -fPIE -pie -Wl,-z,relro,-z,now app.c -o app
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Always pass a constant format literal: `printf("%s", user_input)` or `fputs(user_input, stdout)`.
- **Action:** Compile with `-Wformat -Werror=format-security` and `-Wl,-z,relro,-z,now` (Full RELRO).
- **Action:** Enable `_FORTIFY_SOURCE=3` so glibc rejects `%n` in writable format strings.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

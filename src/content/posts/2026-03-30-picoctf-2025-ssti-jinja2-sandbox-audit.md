---
title: "picoCTF 2025 — SSTI1 & SSTI2: Jinja2 Template Rendering Boundaries"
description: "Understanding why `render_template_string(user_input)` causes server-side code execution and how static templates eliminate SSTI completely."
pubDate: "2026-03-30"
slug: "picoctf-2025-ssti-jinja2-sandbox-audit"
category: "Web"
series: "picoctf"
seriesOrder: 102
difficulty: "Intermediate"
tags: ["picoctf","web","ssti","python-flask","auth-bypass"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **picoCTF 2025 — SSTI1 & SSTI2: Jinja2 Template Rendering Boundaries**, focusing on **Jinja2 expression evaluation boundaries and filter-bypass futility vs static templates** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## 1. Overview & Security Context

Understanding why `render_template_string(user_input)` causes server-side code execution and how static templates eliminate SSTI completely.

### Root Cause & Core Principle
Concatenating untrusted input into a template string lets attackers traverse Python object hierarchies (`__class__`, `__mro__`, `config`) even when underscores or dots are filtered.

| Field | Detail |
|---|---|
| **Core Focus** | Jinja2 expression evaluation boundaries and filter-bypass futility vs static templates |
| **Difficulty** | Intermediate |
| **Category** | Web |
| **Tags** | `#picoctf` · `#web` · `#ssti` · `#python-flask` · `#auth-bypass` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Safe: pass untrusted data strictly as a template context variable, never as template source
from flask import render_template
return render_template("announce.html", message=user_message)
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Never pass user-controlled strings to `render_template_string` or dynamic template compilers.
- **Action:** Use logic-less templates or strict auto-escaping when user-customizable formatting is required.
- **Action:** Run static analysis (Semgrep/Bandit) to block unsafe template calls in pull requests.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

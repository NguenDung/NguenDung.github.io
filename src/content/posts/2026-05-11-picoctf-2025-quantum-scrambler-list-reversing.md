---
title: "picoCTF 2025 — Quantum Scrambler: Unwinding Nested List Mutations"
description: "Tracing in-place Python nested list splicing operations and reconstructing the original hex-encoded bytes cleanly."
pubDate: "2026-05-11"
slug: "picoctf-2025-quantum-scrambler-list-reversing"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 105
difficulty: "Intermediate"
tags: ["picoctf","reverse-engineering","encoding","automation","ctf"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **picoCTF 2025 — Quantum Scrambler: Unwinding Nested List Mutations**, focusing on **Tracing nested data-structure transforms and writing minimal inverse extractors** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## 1. Overview & Security Context

Tracing in-place Python nested list splicing operations and reconstructing the original hex-encoded bytes cleanly.

### Root Cause & Core Principle
Complex-looking nested array appends preserve original elements verbatim at predictable outer indices, allowing rapid recovery by inspecting the transformation invariants.

| Field | Detail |
|---|---|
| **Core Focus** | Tracing nested data-structure transforms and writing minimal inverse extractors |
| **Difficulty** | Intermediate |
| **Category** | Reverse Engineering |
| **Tags** | `#picoctf` · `#reverse-engineering` · `#encoding` · `#automation` · `#ctf` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Extract preserved hex tokens from nested scrambled list output
import ast
nested = ast.literal_eval(raw_output)
recovered_hex = "".join(item[0].replace("0x", "") for item in nested if isinstance(item, list))
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Never use `eval()` on untrusted data—use `ast.literal_eval()` or `json.loads()`.
- **Action:** Treat data-structure scrambling as encoding, never as encryption.
- **Action:** Document data invariants clearly when debugging complex recursive algorithms.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

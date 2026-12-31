---
title: "picoCTF 2025 — 3v@l: Why Dynamic Code Evaluation Breaks Input Filters"
description: "Replacing dynamic eval() expressions with safe arithmetic AST parsers — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-04-17"
slug: "picoctf-2025-3v-l-regex-and-eval-elimination"
category: "Web"
series: "picoctf"
seriesOrder: 112
difficulty: "Intermediate"
tags: ["picoctf", "web", "regex-bypass", "python-flask"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **picoCTF 2025 — 3v@l: Why Dynamic Code Evaluation Breaks Input Filters**, focusing on **Replacing dynamic eval() expressions with safe arithmetic AST parsers** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/natas/suipad.gif)

---

## 1. Overview & Security Context

Replacing dynamic eval() expressions with safe arithmetic AST parsers — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Web** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Replacing dynamic eval() expressions with safe arithmetic AST parsers |
| **Difficulty** | Intermediate |
| **Category** | Web |
| **Tags** | `#picoctf` · `#web` · `#regex-bypass` · `#python-flask` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Parameterized query & strict authorization check pattern
def fetch_user_document(db, user_id: str, doc_id: str):
    row = db.execute(
        "SELECT id, title, content FROM documents WHERE id = ? AND owner_id = ?",
        (doc_id, user_id),
    ).fetchone()
    if row is None:
        raise PermissionError("Document not found or unauthorized")
    return dict(row)
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, binaries, or cloud events cross into privileged logic.
2. **Verify reproducibly:** Script deterministic verification checks so fixes remain testable in CI and post-patch audits.
3. **Harden structurally:** Replace brittle blocklists with architecture-level guarantees (strict schemas, AEAD, least privilege, and modern compiler mitigations).

---

## 3. Defensive Checklist

- **Action:** Enforce server-side authentication and object-level ownership checks on every route.
- **Action:** Use parameterized queries, strict DTO schema validation, and context-aware output encoding.
- **Action:** Deploy strict `Content-Security-Policy`, `SameSite` cookies, and pinned origin allowlists.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)

---
title: "Dreamhack — File Download 1: Safe Attachment Serving with send_from_directory"
description: "Using Flask send_from_directory and UUID filenames instead of raw paths — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-01-26"
slug: "dreamhack-file-download-1-safe-static-serving"
category: "Web"
series: "dreamhack"
seriesOrder: 9
difficulty: "Beginner"
tags: ["dreamhack", "web", "lfi-rfi", "python-flask"]
officialUrl: "https://dreamhack.io/"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Dreamhack — File Download 1: Safe Attachment Serving with send_from_directory**, focusing on **Using Flask send_from_directory and UUID filenames instead of raw paths** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Overview & Security Context

Using Flask send_from_directory and UUID filenames instead of raw paths — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Web** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Using Flask send_from_directory and UUID filenames instead of raw paths |
| **Difficulty** | Beginner |
| **Category** | Web |
| **Tags** | `#dreamhack` · `#web` · `#lfi-rfi` · `#python-flask` |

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

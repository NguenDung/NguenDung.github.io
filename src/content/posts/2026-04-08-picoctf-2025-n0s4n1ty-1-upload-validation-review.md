---
title: "picoCTF 2025 — n0s4n1ty 1: File Upload Extension & Storage Isolation"
description: "Serving user uploads from non-executable storage and verifying server-side MIME types — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-04-08"
slug: "picoctf-2025-n0s4n1ty-1-upload-validation-review"
category: "Web"
series: "picoctf"
seriesOrder: 109
difficulty: "Beginner"
tags: ["picoctf", "web", "file-upload", "php"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **picoCTF 2025 — n0s4n1ty 1: File Upload Extension & Storage Isolation**, focusing on **Serving user uploads from non-executable storage and verifying server-side MIME types** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## 1. Overview & Security Context

Serving user uploads from non-executable storage and verifying server-side MIME types — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Web** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Serving user uploads from non-executable storage and verifying server-side MIME types |
| **Difficulty** | Beginner |
| **Category** | Web |
| **Tags** | `#picoctf` · `#web` · `#file-upload` · `#php` |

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

![Otsumachi](/assets/images/advice/cinema.gif)

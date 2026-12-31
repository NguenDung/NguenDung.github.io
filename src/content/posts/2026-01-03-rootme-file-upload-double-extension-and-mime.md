---
title: "Root-Me — File Upload Validation: MIME, Extension & Storage Isolation"
description: "Re-encoding uploaded media and serving user files from non-executable object storage — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-01-03"
slug: "rootme-file-upload-double-extension-and-mime"
category: "Web"
series: "rootme"
seriesOrder: 12
difficulty: "Intermediate"
tags: ["rootme", "web", "file-upload", "polyglot"]
officialUrl: "https://www.root-me.org/"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Root-Me — File Upload Validation: MIME, Extension & Storage Isolation**, focusing on **Re-encoding uploaded media and serving user files from non-executable object storage** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## 1. Overview & Security Context

Re-encoding uploaded media and serving user files from non-executable object storage — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Web** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Re-encoding uploaded media and serving user files from non-executable object storage |
| **Difficulty** | Intermediate |
| **Category** | Web |
| **Tags** | `#rootme` · `#web` · `#file-upload` · `#polyglot` |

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

![Otsumachi](/assets/wah.gif)

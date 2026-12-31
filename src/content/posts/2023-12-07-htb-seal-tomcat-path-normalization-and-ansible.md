---
title: "HTB — Seal: Fixing NGINX-to-Tomcat Path Traversal & Ansible Symlink Safety"
description: "Blocking ..; path-parameter discrepancies between reverse proxies and Java servlets — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-12-07"
slug: "htb-seal-tomcat-path-normalization-and-ansible"
category: "Web"
series: "hackthebox"
seriesOrder: 63
difficulty: "Intermediate"
tags: ["hackthebox", "web", "lfi-rfi", "cicd-security"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **HTB — Seal: Fixing NGINX-to-Tomcat Path Traversal & Ansible Symlink Safety**, focusing on **Blocking ..; path-parameter discrepancies between reverse proxies and Java servlets** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Overview & Security Context

Blocking ..; path-parameter discrepancies between reverse proxies and Java servlets — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Web** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Blocking ..; path-parameter discrepancies between reverse proxies and Java servlets |
| **Difficulty** | Intermediate |
| **Category** | Web |
| **Tags** | `#hackthebox` · `#web` · `#lfi-rfi` · `#cicd-security` |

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

---
title: "Dreamhack — Path Traversal: Canonical Resolution & Root Containment"
description: "Using os.path.realpath() and pathlib.is_relative_to() for safe file serving — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-01-23"
slug: "dreamhack-path-traversal-and-chroot-isolation"
category: "Web"
series: "dreamhack"
seriesOrder: 8
difficulty: "Beginner"
tags: ["dreamhack", "web", "lfi-rfi", "python-flask"]
officialUrl: "https://dreamhack.io/"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Dreamhack — Path Traversal: Canonical Resolution & Root Containment**, focusing on **Using os.path.realpath() and pathlib.is_relative_to() for safe file serving** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## 1. Overview & Security Context

Using os.path.realpath() and pathlib.is_relative_to() for safe file serving — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Web** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Using os.path.realpath() and pathlib.is_relative_to() for safe file serving |
| **Difficulty** | Beginner |
| **Category** | Web |
| **Tags** | `#dreamhack` · `#web` · `#lfi-rfi` · `#python-flask` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Modern authenticated encryption (AES-256-GCM) with CSPRNG nonce & AAD binding
import os
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

key = AESGCM.generate_key(bit_length=256)
nonce = os.urandom(12)  # Never reuse a (key, nonce) pair
aad = b"context=v1;tenant=starlight"
ct = AESGCM(key).encrypt(nonce, b"integrity-protected payload", aad)
pt = AESGCM(key).decrypt(nonce, ct, aad)
assert pt == b"integrity-protected payload"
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

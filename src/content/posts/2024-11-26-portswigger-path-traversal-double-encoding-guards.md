---
title: "PortSwigger — Path Traversal: Canonicalizing After Single Decoding Pass"
description: "Resolving realpath() once and asserting containment within the base directory — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-11-26"
slug: "portswigger-path-traversal-double-encoding-guards"
category: "Web"
series: "portswigger"
seriesOrder: 59
difficulty: "Beginner"
tags: ["portswigger", "web", "lfi-rfi", "http"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **PortSwigger — Path Traversal: Canonicalizing After Single Decoding Pass**, focusing on **Resolving realpath() once and asserting containment within the base directory** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/natas/suipad.gif)

---

## 1. Overview & Security Context

Resolving realpath() once and asserting containment within the base directory — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Web** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Resolving realpath() once and asserting containment within the base directory |
| **Difficulty** | Beginner |
| **Category** | Web |
| **Tags** | `#portswigger` · `#web` · `#lfi-rfi` · `#http` |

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

![Otsumachi](/assets/wink.gif)

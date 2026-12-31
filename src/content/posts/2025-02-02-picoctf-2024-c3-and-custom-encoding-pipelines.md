---
title: "picoCTF 2024 — Custom Lookup-Table Ciphers & Stateful Decoders"
description: "Reversing cumulative lookup-table encoders where each ciphertext index depends on the previous plaintext character."
pubDate: "2025-02-02"
slug: "picoctf-2024-c3-and-custom-encoding-pipelines"
category: "Crypto"
series: "picoctf"
seriesOrder: 96
difficulty: "Intermediate"
tags: ["picoctf","crypto","encoding","classical-cipher","automation"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **picoCTF 2024 — Custom Lookup-Table Ciphers & Stateful Decoders**, focusing on **Stateful differential lookup tables and deterministic modular inversion in Python** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## 1. Overview & Security Context

Reversing cumulative lookup-table encoders where each ciphertext index depends on the previous plaintext character.

### Root Cause & Core Principle
Rolling character-difference encodings look noisy at a glance, yet knowing the initial state (`prev = 0`) makes full plaintext recovery linear and exact.

| Field | Detail |
|---|---|
| **Core Focus** | Stateful differential lookup tables and deterministic modular inversion in Python |
| **Difficulty** | Intermediate |
| **Category** | Crypto |
| **Tags** | `#picoctf` · `#crypto` · `#encoding` · `#classical-cipher` · `#automation` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
lookup1 = "\n \"#()*+/1:=[]abcdefghijklmnopqrstuvwxyz"
lookup2 = "ABCDEFGHIJKLMNOPQRSTabcdefghijklmnopqrst"
def decode_stateful(ct: str) -> str:
    prev, out = 0, []
    for ch in ct:
        cur = (lookup2.index(ch) + prev) % len(lookup1)
        out.append(lookup1[cur])
        prev = cur
    return "".join(out)
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Never invent custom character-mapping ciphers for production confidentiality.
- **Action:** Always use standardized authenticated encryption (AES-GCM or ChaCha20-Poly1305).
- **Action:** Unit-test encoder/decoder round trips when implementing legitimate data serialization formats.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

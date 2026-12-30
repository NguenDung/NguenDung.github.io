---
title: "CTF Field Lab — JSON Web Token (JWT) Structure & Auditing Notes"
description: "AppSec guide explaining JWT header/payload/signature Base64URL anatomy, decoding tokens safely in Python, and common verification pitfalls to check."
pubDate: "2026-05-06"
slug: "ctf-lab-jwt-anatomy-and-auditing"
category: "Web"
series: "ctf-labs"
seriesOrder: 11
difficulty: "Intermediate"
tags: ["ctf-labs", "web", "cookies-sessions", "encoding", "auth-bypass", "jwt", "rsa"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 4
---

# CTF Field Lab — JSON Web Token (JWT) Structure & Auditing Notes

Halloo **SuiiKawaii** dessu!! Seeing a cookie starting with **`eyJ...`**? That is almost certainly a **JWT (JSON Web Token)**! Let us dissect how JWTs work and how to audit them cleanly.

![Suisei](/assets/images/picoctf/suisei-2.gif)

## Task

Decode any JWT offline in Python/CLI and review the key security properties every AppSec engineer audits.

---

## A little bit of Theory

- A JWT has 3 dot-separated Base64URL segments: **`header.payload.signature`**.
- **Important:** Header & payload are **Base64URL-encoded, NOT encrypted** — anyone holding the token can decode and read every claim (`sub`, `role`, `exp`).
- Security depends strictly on the server verifying the cryptographic signature (`HS256` HMAC or `RS256` asymmetric RSA) against a pinned algorithm allow-list!

---

## Solution

```python
import base64, json

def decode_jwt_parts(token: str):
    for name, part in zip(["Header", "Payload"], token.split(".")[:2]):
        padded = part + "=" * (-len(part) % 4)
        data = json.loads(base64.urlsafe_b64decode(padded))
        print(f"=== {name} ===\n{json.dumps(data, indent=2)}")

sample = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJzdWlpIiwicm9sZSI6Imd1ZXN0In0.sig"
decode_jwt_parts(sample)
```

---

## Troubleshooting & Defense

- **Defensive JWT checklist:** Always enforce an explicit algorithm allow-list (`algorithms=["RS256"]`), reject `alg: "none"`, use strong 256-bit HMAC secrets, and enforce short `exp` lifetimes!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

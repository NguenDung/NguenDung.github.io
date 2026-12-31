---
title: "Passkeys, WebAuthn & FIDO2: Phishing-Resistant Auth Internals"
description: "Understanding RP ID origin binding, attestation vs assertion verification, signCount cloning checks, and safe account recovery design for WebAuthn."
pubDate: "2026-02-16"
slug: "passkeys-webauthn-fido2-security-internals"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook","web","oauth2","auth-bypass","crypto"]
featured: false
comments: true
readingTime: 8
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Passkeys, WebAuthn & FIDO2: Phishing-Resistant Auth Internals**, focusing on **Cryptographic origin-bound authentication and WebAuthn server verification checks** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## 1. Overview & Security Context

Understanding RP ID origin binding, attestation vs assertion verification, signCount cloning checks, and safe account recovery design for WebAuthn.

### Root Cause & Core Principle
Password and OTP-based MFA remain vulnerable to real-time reverse-proxy phishing, whereas WebAuthn binds every ECDSA signature directly to the browser TLS origin.

| Field | Detail |
|---|---|
| **Core Focus** | Cryptographic origin-bound authentication and WebAuthn server verification checks |
| **Difficulty** | Intermediate |
| **Category** | Playbooks |
| **Tags** | `#playbook` · `#web` · `#oauth2` · `#auth-bypass` · `#crypto` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Server-side WebAuthn assertion verification checklist
def verify_assertion(client_data, auth_data, stored_pub_key, expected_challenge, expected_origin):
    assert client_data["type"] == "webauthn.get"
    assert constant_time_eq(client_data["challenge"], expected_challenge)
    assert client_data["origin"] == expected_origin
    assert auth_data.rp_id_hash == sha256(b"nguendung.github.io").digest()
    assert auth_data.flags.user_present and auth_data.flags.user_verified
    verify_signature(stored_pub_key, auth_data.raw + sha256(client_data.raw).digest())
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Verify challenge freshness (single-use, short TTL), exact origin, RP ID hash, and User Verified (UV) flag on the server.
- **Action:** Eliminate weak SMS/email fallback paths that allow attackers to downgrade passkey-protected accounts.
- **Action:** Monitor signCount regressions on non-synced hardware keys to flag potential credential cloning.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

---
title: "Root-Me — HTTP Cookies Integrity, HttpOnly & HMAC Signing"
description: "Protecting session attributes with server-side state or signed tokens — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-01-14"
slug: "rootme-http-cookies-integrity-and-signing"
category: "Web"
series: "rootme"
seriesOrder: 2
difficulty: "Beginner"
tags: ["rootme", "web", "cookies-sessions", "auth-bypass"]
officialUrl: "https://www.root-me.org/"
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ In this second Root-Me Web note we're dissecting **Root-Me — HTTP Cookies Integrity, HttpOnly & HMAC Signing**. Cookies look deceptively private inside a browser address bar, yet anything stored unauthenticated on the client side belongs entirely to the user—and can be edited at will.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## Session State Without Integrity Guarantees

HTTP is stateless by design, so applications rely on cookies to remember who made a request across page loads. In classic beginner CTF challenges—and still far too often in legacy web apps—developers serialize authorization attributes directly into a cookie such as `role=guest`, `isAdmin=0`, or a plain Base64-encoded JSON blob like `eyJ1c2VyIjoiZ3Vlc3QiLCJhZG1pbiI6ZmFsc2V9`.

Encoding is not encryption, and serialization is not authentication. Because the browser echoes the `Cookie` header back to the server verbatim, any application that trusts raw cookie claims without cryptographic verification lets the client choose its own privilege level.

---

## Auditing Set-Cookie Flags & Serialization

A thorough cookie audit examines two distinct layers: **transport/DOM exposure attributes** and **payload integrity**. Comparing a vulnerable `Set-Cookie` header against a hardened one immediately highlights the gaps:

```http
# Vulnerable: mutable role claim, readable by JS, sent over cleartext HTTP
Set-Cookie: session=eyJ1c2VyIjoiYWxpY2UiLCJyb2xlIjoidXNlciJ9; Path=/

# Hardened: opaque random ID, host-locked, JS-inaccessible, HTTPS-only, CSRF-resistant
Set-Cookie: __Host-sid=9f3c7e2b61a408d5e19f...; Path=/; Secure; HttpOnly; SameSite=Lax
```

Each attribute mitigates a specific attack surface:
- **`HttpOnly`**: Blocks `document.cookie` access, stopping reflected or stored XSS from exfiltrating the session identifier directly.
- **`Secure`**: Prevents the browser from transmitting the cookie over unencrypted `http://` connections.
- **`SameSite=Lax` (or `Strict`)**: Suppresses cross-site cookie attachment on state-changing subrequests, cutting off classic CSRF vectors.
- **`__Host-` prefix**: Enforces `Secure`, `Path=/`, and omits `Domain`, preventing compromised sibling subdomains from overwriting the cookie (cookie tossing).

---

## Breaking & Fixing Tamperable Cookie Payloads

When a lab target stores state directly inside a Base64-encoded cookie, inspecting and testing integrity takes only a couple of shell commands:

```bash
# Capture the cookie jar from an unauthenticated lab login
curl -i -s -c /tmp/jar.txt http://lab.local:8080/login -d "user=guest"

# Decode the Base64 cookie value to check whether it is signed
echo "eyJ1c2VyIjoiZ3Vlc3QiLCJyb2xlIjoidXNlciJ9" | base64 -d
# Output: {"user":"guest","role":"user"}
```

If changing `role` from `"user"` to `"admin"` and re-encoding produces an accepted session, the server lacks both an integrity tag and server-side state lookup. Note that even adding a naive hash like `MD5(payload)` fails because an attacker can recompute an unkeyed digest!

---

## Implementing HMAC-Signed Cookies & Server-Side Sessions

When stateless signed cookies are genuinely required (for example, edge routing hints or lightweight signed state), every payload must be bound with a server-side secret using **HMAC-SHA256**, an explicit expiration timestamp, and constant-time signature comparison (`hmac.compare_digest`).

```python
import base64
import hashlib
import hmac
import json
import time

SECRET_KEY = b"replace-with-32-byte-csprng-secret-from-env"

def issue_signed_cookie(user_id: str, role: str, ttl_seconds: int = 3600) -> str:
    payload = {
        "sub": user_id,
        "role": role,
        "exp": int(time.time()) + ttl_seconds,
    }
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode()
    body = base64.urlsafe_b64encode(raw).decode().rstrip("=")
    sig = hmac.new(SECRET_KEY, body.encode(), hashlib.sha256).hexdigest()
    return f"{body}.{sig}"

def verify_signed_cookie(token: str) -> dict:
    try:
        body, provided_sig = token.split(".", 1)
    except ValueError as exc:
        raise PermissionError("Malformed cookie format") from exc

    expected_sig = hmac.new(SECRET_KEY, body.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(provided_sig, expected_sig):
        raise PermissionError("Invalid cookie signature")

    padded = body + "=" * (-len(body) % 4)
    data = json.loads(base64.urlsafe_b64decode(padded))
    if data.get("exp", 0) < int(time.time()):
        raise PermissionError("Cookie expired")
    return data
```

Keep one critical caveat in mind: **HMAC guarantees integrity, not confidentiality or instant revocation**. Anyone holding their own cookie can still Base64-decode its JSON body (so never store secrets inside), and a stolen signed cookie stays valid until `exp`. For authentication sessions that require immediate logout, password-change invalidation, or role demotion, issue an opaque 256-bit random session ID backed by Redis or a database table:

```javascript
// Express response cookie configuration for an opaque server-side session ID
res.cookie("__Host-sid", opaqueSessionId, {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  path: "/",
  maxAge: 60 * 60 * 1000, // 1 hour
});
```

---

## Defense-in-Depth Checklist

- **Prefer opaque server-side session IDs** (`256` bits from a CSPRNG) whenever immediate session revocation or role updates matter.
- **Sign stateless cookies with HMAC-SHA256** and verify using constant-time comparison (`hmac.compare_digest` in Python, `hash_equals` in PHP, `crypto.timingSafeEqual` in Node.js).
- **Rotate sessions on privilege changes:** Always regenerate the session identifier after login or privilege elevation to defeat session fixation.
- **Lock down cookie scope:** Set `HttpOnly`, `Secure`, `SameSite=Lax`, and use the `__Host-` prefix in production HTTPS environments.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/behemoth/sui.gif)

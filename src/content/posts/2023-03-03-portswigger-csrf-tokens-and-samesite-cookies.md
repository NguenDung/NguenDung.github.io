---
title: "PortSwigger Academy — CSRF Defense with Synchronizer Tokens & SameSite"
description: "Why browsers attach ambient session cookies on cross-site requests and how SameSite cookies, Origin validation, and cryptographic CSRF tokens prevent forged state changes."
pubDate: "2023-03-09"
slug: "portswigger-csrf-tokens-and-samesite-cookies"
category: "Web"
series: "portswigger"
seriesOrder: 2
difficulty: "Beginner"
tags: ["portswigger", "web", "csrf", "cookies-sessions", "http", "sql-injection"]
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're breaking down **PortSwigger Academy — CSRF Defense with Synchronizer Tokens & SameSite**, looking closely at why browsers send session cookies across origins and how layered server-side checks stop forged state changes.

![Suisei Intro](/assets/images/advice/book.gif)

---

## Why Ambient Cookies Enable Cross-Site Request Forgery

HTTP is stateless, so browsers maintain logged-in sessions by automatically attaching matching `Cookie` headers to every outbound request targeting a given domain—regardless of which website initiated that request.

If an authenticated user visits `https://untrusted-forum.example`, an embedded `<form action="https://app.example/account/email" method="POST">` or hidden navigation triggers the browser to send the user's `session=...` cookie along with the forged parameters. Because the server sees a valid session cookie, it processes the state change unless it verifies **intent** and **origin**.

---

## `SameSite` Cookie Semantics & Subtle Gaps

Setting `SameSite` on session cookies tells the browser when to withhold ambient credentials on cross-site requests:

```http
Set-Cookie: session=opaque_random_id; Path=/; Secure; HttpOnly; SameSite=Lax
```

However, relying *solely* on `SameSite` leaves subtle gaps that appear repeatedly in PortSwigger's CSRF labs:

- **`SameSite=Lax` allows top-level `GET` navigations:** If an endpoint mutates state over `GET` (or supports method overrides like `?_method=POST`), a cross-site link or `window.location` redirect still carries the cookie.
- **Default `Lax+POST` grace window:** In Chromium-based browsers, cookies issued *without* an explicit `SameSite` attribute still attach to cross-site `POST` forms for the first **120 seconds** after login to avoid breaking legacy SSO redirects.
- **Same-site sibling risks:** `SameSite` operates at the *registrable site* boundary (`eTLD+1`), not the strict *origin* boundary—meaning a compromised subdomain (`legacy.example.com`) is considered `same-site` to `app.example.com`.

---

## Synchronizer Tokens & Common Implementation Pitfalls

To eliminate ambient-authority confusion, state-changing endpoints require an unpredictable **synchronizer CSRF token** tied to the active session. Because browsers prevent cross-origin scripts from reading HTML responses or custom headers under the Same-Origin Policy (SOP), an external site cannot retrieve the token.

A clean implementation binds an HMAC-SHA256 signature to the session identifier and verifies it in constant time:

```python
import hmac
import hashlib
import secrets

def issue_csrf_token(server_secret: bytes, session_id: str) -> str:
    nonce = secrets.token_urlsafe(16)
    msg = f"{session_id}:{nonce}".encode("utf-8")
    sig = hmac.new(server_secret, msg, hashlib.sha256).hexdigest()
    return f"{nonce}.{sig}"

def verify_csrf_token(server_secret: bytes, session_id: str, token: str | None) -> bool:
    if not token or "." not in token:
        return False
    nonce, provided_sig = token.split(".", 1)
    msg = f"{session_id}:{nonce}".encode("utf-8")
    expected_sig = hmac.new(server_secret, msg, hashlib.sha256).hexdigest()
    return hmac.compare_digest(provided_sig, expected_sig)
```

During audits, watch out for four classic bugs that invalidate CSRF token checks:

1. **Skipping validation when the token parameter is omitted entirely.**
2. **Checking only that a token is valid globally** rather than bound to *this user's* current session.
3. **Validating tokens on `POST` while still accepting `GET` requests** on the same handler.
4. **Permissive CORS (`Access-Control-Allow-Origin: *` or reflected `Origin` with `Allow-Credentials: true`)** leaking the token across origins.

---

## Defense-in-Depth: Fetch Metadata & `Origin` Checks

Modern browsers automatically attach **Fetch Metadata** headers (`Sec-Fetch-Site`, `Sec-Fetch-Mode`) that JavaScript cannot forge. Checking them at the reverse proxy or middleware layer blocks cross-site state changes even before application handlers run:

```python
from fastapi import HTTPException, Request

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}

def enforce_same_origin(request: Request) -> None:
    if request.method in SAFE_METHODS:
        return

    fetch_site = request.headers.get("sec-fetch-site")
    if fetch_site and fetch_site not in {"same-origin", "none"}:
        raise HTTPException(status_code=403, detail="Cross-site state mutation blocked")

    origin = request.headers.get("origin")
    expected_origin = f"{request.url.scheme}://{request.url.netloc}"
    if origin and origin != expected_origin:
        raise HTTPException(status_code=403, detail="Origin mismatch")
```

---

## Verification in Burp Repeater & `curl`

Test every mutating endpoint by replaying a valid session cookie with either a missing CSRF token or a mismatched `Sec-Fetch-Site: cross-site` header to confirm a strict `403 Forbidden`:

```bash
$ curl -i -s -X POST https://app.example.local/account/email \
  -H "Cookie: session=opaque_random_id" \
  -H "Sec-Fetch-Site: cross-site" \
  -d "email=new@example.local"
HTTP/1.1 403 Forbidden
Content-Type: application/json

{"detail":"Cross-site state mutation blocked"}
```

---

## Production Checklist

- **Explicitly set `SameSite=Lax` (or `Strict`) + `Secure` + `HttpOnly`** on all session cookies.
- **Require session-bound synchronizer tokens** on every `POST`, `PUT`, `PATCH`, and `DELETE` route.
- **Reject state changes over `GET`** and disable HTTP method-override query parameters.
- **Enforce `Sec-Fetch-Site` and `Origin` validation** as an early middleware gate.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)

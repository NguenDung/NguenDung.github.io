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
readingTime: 5
---

Browsers were built to remember who you are across page loads, not to ask whether the page submitting a form actually belongs to the site receiving it. Whenever an authenticated user visits a third-party site containing an auto-submitting `<form>`, the browser automatically attaches matching `Cookie` headers to the cross-origin request—giving the attacker full use of the victim's session unless the server verifies intent and origin.

![Suisei Intro](/assets/images/wsl/hi.gif)

---

## Ambient Authority Across the Request Pipeline

HTTP is stateless, so session cookies act as **ambient credentials**: the browser looks up cookies matching the destination host and path, regardless of which origin triggered the navigation or form submission. Without explicit server-side controls, a forged `POST https://app.example/account/email` looks identical to a legitimate click inside the application.

Defending state-changing routes relies on three independent gates working together:

```text
Cross-Site <form> POST ──▶ Browser checks SameSite cookie policy
                             │ (attaches cookie if Lax+POST grace / GET / same-site)
                             ▼
                       Edge / Middleware checks Sec-Fetch-Site & Origin
                             │ (blocks cross-site non-safe methods early)
                             ▼
                       App Handler verifies session-bound CSRF token
                             │ (constant-time HMAC check against user session)
                             ▼
                       State mutation permitted
```

---

## `SameSite` Cookie Nuances & Hidden Bypass Windows

Adding `SameSite` constrains when the browser sends ambient cookies on cross-site requests:

```http
Set-Cookie: session=opaque_random_id; Path=/; Secure; HttpOnly; SameSite=Lax
```

In PortSwigger's CSRF labs—and real production audits—relying *only* on `SameSite=Lax` breaks down in four subtle ways:

- **Top-level `GET` navigations still carry `Lax` cookies:** Any endpoint that mutates state on `GET`, or honors framework method-override parameters like `?_method=POST` or `X-HTTP-Method-Override`, can be triggered by a simple `window.location` redirect or `<a>` link.
- **Chromium's 120-second `Lax+POST` grace period:** When a server issues a cookie *without* an explicit `SameSite` attribute, Chromium defaults it to `Lax` **except** during the first two minutes after creation, when cross-site top-level `POST` forms still attach the cookie so legacy SSO flows do not break.
- **Same-site (`eTLD+1`) is wider than same-origin:** `SameSite` groups hosts by registrable domain (`example.com`), not full origin (`scheme + host + port`). If a forgotten marketing subdomain (`promo.example.com`) suffers an XSS flaw or subdomain takeover, requests from `promo.example.com` to `app.example.com` count as `same-site` and receive `SameSite=Strict` cookies too.
- **Cross-scheme confusion on older stacks:** Ensure cookies also carry `Secure` so a plaintext `http://` sibling host cannot tamper with or trigger cookie transmission over unencrypted paths.

---

## Binding Synchronizer Tokens to the Session

Because the Same-Origin Policy (SOP) prevents `untrusted.example` from reading HTML responses or custom headers returned by `app.example`, an unpredictable **synchronizer CSRF token** proves the request originated from a page the user legitimately loaded.

Binding the token cryptographically to the active session ID avoids storing extra per-form state in Redis while guaranteeing tokens cannot be swapped across accounts:

```python
import hashlib
import hmac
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

Code reviews routinely uncover five implementation mistakes that render token checks useless:

1. **Optional validation:** The handler checks the token only when `csrf_token` is present in the body, letting an attacker delete the field altogether.
2. **Global token pool:** Tokens are validated against a shared server table rather than bound to *this specific user's* session, allowing an attacker to paste their own valid CSRF token into the forged form.
3. **Method mismatch:** The route checks CSRF tokens on `POST`, yet the framework still routes `GET /account/email?email=...` to the same controller.
4. **Permissive CORS:** Returning `Access-Control-Allow-Origin` dynamically from the request `Origin` alongside `Access-Control-Allow-Credentials: true` lets an external script fetch `/account` and read the victim's CSRF token straight out of the DOM.
5. **Unprotected JSON endpoints without `Content-Type` enforcement:** Many teams assume JSON APIs are immune to HTML `<form>` CSRF because forms cannot emit `application/json`. However, if the backend reads raw request bytes with `json.loads(request.body)` without rejecting `Content-Type: text/plain`, an HTML form with `enctype="text/plain"` can still submit valid JSON payloads (using a crafted input name and trailing padding) across origins. Always enforce `Content-Type: application/json` strictly on JSON routes.

Also consider **signed double-submit cookies** versus server-side synchronizer tokens: an *unsigned* double-submit cookie (comparing `Cookie: csrf=X` against form field `csrf=X`) can be defeated if an attacker controls a sibling subdomain and sets a crafted `csrf` cookie for `Domain=.example.com`, or injects one over plaintext HTTP. Binding the HMAC signature to `session_id` on the server eliminates cookie-tossing entirely.

---

## Fetch Metadata & `Origin` Middleware

Modern browsers send **Fetch Metadata** headers (`Sec-Fetch-Site`, `Sec-Fetch-Mode`, `Sec-Fetch-Dest`) that JavaScript cannot forge. Validating them alongside `Origin` at the middleware layer rejects cross-site state changes before business logic even runs:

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
    # Note: sandboxed iframes and data: URLs send literal "Origin: null"
    if origin is not None and origin != expected_origin:
        raise HTTPException(status_code=403, detail="Origin mismatch")
```

Notice the check on `origin is not None`: sandboxed iframes (`<iframe sandbox>`) emit `Origin: null`, so treating `Origin: null` as missing or allowing `"null"` in an allow-list creates an immediate bypass.

---

## Verification with `curl` & Production Hardening

Replay every state-changing endpoint with a valid session cookie while tampering with `Sec-Fetch-Site`, `Origin: null`, or omitting the CSRF field to confirm a strict `403`:

```bash
$ curl -i -s -X POST https://app.example.local/account/email \
  -H "Cookie: session=opaque_random_id" \
  -H "Sec-Fetch-Site: cross-site" \
  -H "Origin: null" \
  -d "email=new@example.local"
HTTP/1.1 403 Forbidden
Content-Type: application/json

{"detail":"Cross-site state mutation blocked"}
```

Before deploying to production, lock down the full perimeter:

- **Set `SameSite=Lax` (or `Strict`), `Secure`, and `HttpOnly` explicitly** on every session and auth cookie—never rely on browser defaults.
- **Require session-bound synchronizer tokens** on all `POST`, `PUT`, `PATCH`, and `DELETE` endpoints (or enforce `application/json` with custom non-simple headers like `X-Requested-With` plus strict CORS).
- **Reject state mutations over `GET`** and disable HTTP method-override query parameters (`_method`).
- **Log and alert on `403` bursts** triggered by `Sec-Fetch-Site: cross-site` or `Origin` mismatches as early indicators of active CSRF probing.

---

See you in the next lab write-up — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/protections/sui.gif)

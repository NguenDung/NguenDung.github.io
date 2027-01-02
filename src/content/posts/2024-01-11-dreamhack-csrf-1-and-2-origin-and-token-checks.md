---
title: "Dreamhack — CSRF-1 & CSRF-2: Origin Verification & State-Changing POSTs"
description: "Never performing state mutations over GET and validating CSRF tokens — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-02-14"
slug: "dreamhack-csrf-1-and-2-origin-and-token-checks"
category: "Web"
series: "dreamhack"
seriesOrder: 2
difficulty: "Beginner"
tags: ["dreamhack", "web", "csrf", "http"]
officialUrl: "https://dreamhack.io/"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ Today we are looking at **Dreamhack's `csrf-1` and `csrf-2`**, two foundational challenges that demonstrate why ambient browser cookies make state-changing requests dangerous whenever HTTP semantics or request origin checks are missing. Even when XSS filters strip `<script>` tags, the browser will happily send authenticated requests on your behalf unless the server proves intentionality.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## Challenge Context: How `csrf-1` and `csrf-2` Fail

Both challenges simulate a victim administrator running a headless browser on `127.0.0.1:8000` with an active `sessionid` cookie. A user-facing `/flag` submission endpoint instructs the bot to visit a supplied path, while `/vuln` renders sanitized HTML.

The architectural difference between the two levels highlights a classic real-world misconception:

1. **`csrf-1` (State Mutation via `GET`):** An administrative action such as `/admin/notice_flag?userid=admin` modifies application state during an HTTP `GET` request. Because HTML elements like `<img src="/admin/notice_flag?userid=admin">` trigger `GET` requests automatically without JavaScript, XSS sanitization does nothing to prevent the state change.
2. **`csrf-2` (Unprotected `POST` Mutation):** The challenge moves sensitive actions like `/change_password` to HTTP `POST`. However, an HTTP `POST` without an unpredictable anti-CSRF token or origin check is still trivial for a cross-site page to forge using a hidden `<form method="POST">` or an `<iframe>` auto-submission.

| Challenge | HTTP Method | Filter / Mitigation | Missing Control |
|---|---|---|---|
| `csrf-1` | `GET` | Blocks `<script>`, `on*=` attributes | Safe-method semantics (`GET` must be read-only) |
| `csrf-2` | `POST` | Rejects `GET` on `/change_password` | Anti-CSRF token, `Origin` check, `SameSite` cookie |

---

## Root Cause: Ambient Credentials & Cross-Site Forms

Whenever a browser issues a request to `http://127.0.0.1:8000`, it automatically attaches matching cookies unless restricted by `SameSite` attributes. Consider a raw cross-site `POST` triggered from an external origin (`http://attacker.example:9000`) targeting a legacy Flask endpoint:

```http
POST /change_password HTTP/1.1
Host: 127.0.0.1:8000
Origin: http://attacker.example:9000
Referer: http://attacker.example:9000/page.html
Sec-Fetch-Site: cross-site
Sec-Fetch-Mode: navigate
Content-Type: application/x-www-form-urlencoded
Cookie: sessionid=eyJhZG1pbiI6dHJ1ZX0...

pw=new_password_value
```

Look closely at the metadata headers the browser already supplies:
- **`Origin`** explicitly names `http://attacker.example:9000`, which does not match the server's own origin (`http://127.0.0.1:8000`).
- **`Sec-Fetch-Site`** is `cross-site`, a browser-enforced Fetch Metadata header that client-side JavaScript cannot spoof.
- **`Cookie`** is still attached because the cookie lacked `SameSite=Lax` or `SameSite=Strict` (or used an older browser default).

If the backend handler only reads `request.form["pw"]` and `session["userid"]`, it has zero cryptographic or origin-level proof that the user intended to submit that form from the application's own UI.

---

## Engineering Fix: Synchronizer Tokens + Fetch Metadata

Fixing CSRF properly requires two complementary layers: ensuring **state changes never happen over `GET`**, and binding every state-changing `POST`/`PUT`/`DELETE` request to both a **constant-time validated per-session token** and **Fetch Metadata / Origin verification**.

```python
import hmac
import secrets
from functools import wraps
from flask import Flask, abort, request, session

app = Flask(__name__)
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=True,
)

ALLOWED_ORIGINS = {"https://app.example.internal"}


def get_csrf_token() -> str:
    if "_csrf_token" not in session:
        session["_csrf_token"] = secrets.token_urlsafe(32)
    return session["_csrf_token"]


def require_csrf(view_fn):
    @wraps(view_fn)
    def wrapper(*args, **kwargs):
        if request.method in ("GET", "HEAD", "OPTIONS"):
            abort(405)

        fetch_site = request.headers.get("Sec-Fetch-Site")
        if fetch_site and fetch_site not in ("same-origin", "same-site", "none"):
            abort(403, description="Cross-site request blocked by Fetch Metadata")

        origin = request.headers.get("Origin")
        if origin and origin not in ALLOWED_ORIGINS:
            abort(403, description="Untrusted Origin header")

        submitted = request.form.get("csrf_token") or request.headers.get("X-CSRF-Token", "")
        expected = session.get("_csrf_token", "")
        if not expected or not hmac.compare_digest(submitted, expected):
            abort(403, description="Invalid or missing CSRF token")

        return view_fn(*args, **kwargs)

    return wrapper
```

### Why Combining All Three Controls Matters

- **Synchronizer Token (`_csrf_token`):** Protects even if a user's legacy client omits `Sec-Fetch-Site`, and uses `hmac.compare_digest()` to avoid timing leaks.
- **Fetch Metadata (`Sec-Fetch-Site`) & `Origin`:** Rejects cross-site requests at middleware level before business logic or database queries ever run.
- **`SameSite=Lax` + `HttpOnly`:** Prevents third-party subresources and cross-site `POST` forms from carrying the session cookie in modern browsers. Note that `SameSite=Lax` still allows cookies on top-level `GET` navigations—which is exactly why `GET` routes must remain strictly idempotent and read-only (`csrf-1`).

---

## Reproducible Lab Verification

After applying the decorator to a state-changing route, verify every failure mode deterministically in your local lab using `curl`:

```bash
# 1. GET must be rejected on state-changing routes (csrf-1 regression check)
curl -i -s http://127.0.0.1:8000/change_password | head -n 1
# HTTP/1.1 405 METHOD NOT ALLOWED

# 2. Cross-site POST with valid cookie but forged Origin must return 403
curl -i -s -X POST http://127.0.0.1:8000/change_password \
  -H "Origin: http://attacker.example:9000" \
  -H "Sec-Fetch-Site: cross-site" \
  -H "Cookie: sessionid=lab_session" \
  -d "pw=test1234" | head -n 1
# HTTP/1.1 403 FORBIDDEN

# 3. Same-origin POST missing csrf_token must return 403
curl -i -s -X POST http://127.0.0.1:8000/change_password \
  -H "Origin: https://app.example.internal" \
  -H "Sec-Fetch-Site: same-origin" \
  -H "Cookie: sessionid=lab_session" \
  -d "pw=test1234" | head -n 1
# HTTP/1.1 403 FORBIDDEN
```

---

## Hardening Takeaways

- **Audit all `GET` handlers:** Never update passwords, permissions, billing state, or admin notices inside a `GET` route.
- **Avoid HTML-tag blocklists:** Stripping `<script>` does not stop `<img>`, `<form>`, `<object>`, or CSS `url()` requests from hitting authenticated endpoints.
- **Prefer framework-native protection:** Enable `WTF_CSRF_ENABLED = True` (Flask-WTF) or Django's `CsrfViewMiddleware` globally, and verify `SameSite=Lax` (or `Strict` for admin panels) in automated integration tests.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/protections/sui.gif)

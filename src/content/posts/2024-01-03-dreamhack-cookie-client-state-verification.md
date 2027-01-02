---
title: "Dreamhack — Cookie: Server-Side Session Authority vs Client Cookies"
description: "Keeping role and privilege claims strictly on the server session store — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-02-09"
slug: "dreamhack-cookie-client-state-verification"
category: "Web"
series: "dreamhack"
seriesOrder: 1
difficulty: "Beginner"
tags: ["dreamhack", "web", "cookies-sessions", "auth-bypass"]
officialUrl: "https://dreamhack.io/"
featured: false
comments: true
readingTime: 4
---

Konmachi — **SuiiKawaii** here! 👋✨ Today we are looking at **Dreamhack — Cookie**, a beginner-friendly web challenge that demonstrates one of the most frequent authentication mistakes in real web backends: treating an unsigned HTTP `Cookie` header as authoritative identity state instead of an untrusted client input. Let's trace the request flow and build a clean server-side session fix!

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Inspecting the Trust Boundary

In the Dreamhack `Cookie` challenge, a Flask service provides a `/login` endpoint with a low-privilege `guest` account. Upon login, the server responds with a plaintext `Set-Cookie` header carrying the username directly, and the home route (`/`) reads that cookie back without verifying any signature or server-side session record:

```http
POST /login HTTP/1.1
Host: lab.local:8000
Content-Type: application/x-www-form-urlencoded

username=guest&password=guest

HTTP/1.1 302 FOUND
Location: /
Set-Cookie: username=guest; Path=/
```

On the next request, the server checks `if username == "admin":` using `request.cookies.get("username")`:

```http
GET / HTTP/1.1
Host: lab.local:8000
Cookie: username=admin
```

Because HTTP cookies live entirely in the user's browser jar, any HTTP client (`curl`, browser DevTools Application tab, or an intercepting proxy) can overwrite `username=guest` with `username=admin` in seconds. The server has no way to distinguish a cookie it issued from one typed manually by the client.

---

## Why `HttpOnly`, `Secure`, and `SameSite` Are Not Integrity Controls

A common misconception among junior developers is that adding security attributes to `Set-Cookie` prevents tampering. Each flag solves a **different** threat, and none of them stop a user from editing their own cookies:

| Cookie Attribute | What It Protects Against | Does It Prevent User Tampering? |
|---|---|---|
| `HttpOnly` | Client-side JavaScript (`document.cookie`) reading/stealing cookies during XSS | **No** — browser DevTools and HTTP clients ignore `HttpOnly` for the user's own requests |
| `Secure` | Plaintext interception over unencrypted `http://` networks | **No** — only restricts transmission to HTTPS |
| `SameSite=Lax/Strict` | Cross-Site Request Forgery (CSRF) from third-party origins | **No** — first-party requests still carry whatever value the client sends |

To make session state trustworthy, the server must either keep **all identity and role claims strictly on the server** behind an unguessable opaque session ID, or cryptographically authenticate the token with server-side secrets (while still accounting for revocation).

---

## Reference Fix: Opaque Server-Side Sessions

The cleanest architecture for web authentication stores `user_id` and `role` inside a server-side store (Redis, PostgreSQL, or memory-backed session store) keyed by a 256-bit cryptographically random token from `secrets.token_urlsafe(32)`:

```python
import secrets
from flask import Flask, make_response, redirect, request

app = Flask(__name__)
# In production, store in Redis with TTL and hash the session_id before indexing
SESSION_STORE: dict[str, dict[str, str]] = {}

def current_session():
    sid = request.cookies.get("sid")
    if not sid:
        return None
    return SESSION_STORE.get(sid)

@app.post("/login")
def login():
    user = authenticate_credentials(
        request.form.get("username", ""),
        request.form.get("password", ""),
    )
    if user is None:
        return ("Invalid credentials", 401)

    # Rotate session ID on login to prevent session fixation
    sid = secrets.token_urlsafe(32)
    SESSION_STORE[sid] = {"username": user.username, "role": user.role}

    resp = make_response(redirect("/"))
    resp.set_cookie(
        "sid",
        sid,
        httponly=True,
        secure=True,
        samesite="Lax",
        path="/",
    )
    return resp

@app.get("/admin")
def admin_panel():
    sess = current_session()
    if sess is None or sess.get("role") != "admin":
        return ("Forbidden", 403)
    return {"status": "authorized", "user": sess["username"]}
```

Notice two subtle wins in this pattern:
1. **Tampering fails closed:** Setting `Cookie: sid=admin` resolves to `None` in `SESSION_STORE`, returning `403 Forbidden`.
2. **Instant revocation:** Logging out or disabling a compromised account simply deletes `SESSION_STORE[sid]`, immediately invalidating the cookie everywhere—something stateless signed cookies (`JWT` / Flask's default `session`) cannot do without an extra denylist.

---

## Automated Regression Testing & Header Verification

Always lock session boundaries behind automated integration tests so a future refactor never reintroduces client-side privilege claims:

```python
def test_tampered_cookie_cannot_escalate(client):
    # Attempting to forge a session ID or legacy username cookie must return 403
    client.set_cookie("sid", "admin")
    client.set_cookie("username", "admin")
    res = client.get("/admin")
    assert res.status_code == 403

def test_login_cookie_flags(client):
    res = client.post("/login", data={"username": "guest", "password": "guest"})
    cookie_header = res.headers.get("Set-Cookie", "")
    assert "HttpOnly" in cookie_header
    assert "Secure" in cookie_header
    assert "SameSite=Lax" in cookie_header
```

You can also confirm cookie attributes on a live staging endpoint in one `curl` check:

```bash
$ curl -sI -X POST https://staging.example.local/login -d "username=guest&password=guest" | grep -i "^set-cookie:"
set-cookie: sid=<32-byte-csprng-token>; Secure; HttpOnly; Path=/; SameSite=Lax
```

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/re/sui.gif)

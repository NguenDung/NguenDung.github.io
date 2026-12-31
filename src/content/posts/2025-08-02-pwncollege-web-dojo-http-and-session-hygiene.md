---
title: "pwn.college — Web Security Dojo: HTTP Framing, Cookies & Access Control"
description: "Core web trust boundaries verified with curl and Python requests — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-09-05"
slug: "pwncollege-web-dojo-http-and-session-hygiene"
category: "Web"
series: "pwncollege"
seriesOrder: 20
difficulty: "Beginner"
tags: ["pwncollege", "web", "http", "cookies-sessions"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ Today we are diving into **pwn.college — Web Security Dojo: HTTP Framing, Cookies & Access Control**, stripping away browser abstractions to see what actually crosses the wire. When you inspect raw HTTP/1.1 messages with `curl` and `python-requests`, most beginner web vulnerabilities stop looking like magic and start looking like broken parsing assumptions.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Dojo Framing & Trust Assumptions

Every HTTP interaction is a text protocol serialized over TCP (or TLS). Browsers automatically fill in headers, follow redirects, normalize `../` path segments, and attach cookies according to domain rules—which hides how easily a minimal backend can be tricked when requests arrive directly from a socket or CLI client.

In the Web Security Dojo, three recurring mistakes break server-side trust assumptions:

1. **Header & Host confusion:** Trusting `Host`, `X-Forwarded-For`, or `Referer` headers for routing or authorization decisions without validating them against a fixed allowlist.
2. **Client-controlled session state:** Storing user identity or privilege flags (`role=user`) in unsigned cookies, or omitting `HttpOnly` and `SameSite` flags on session identifiers.
3. **Missing object-level authorization:** Checking only whether a requester has *a* valid session, rather than verifying whether *that* session owns the requested resource ID.

---

## Inspecting Raw HTTP Requests with curl

Before reaching for heavy proxies, `curl -i` and `curl -v` let you observe exact request lines, status codes, and `Set-Cookie` directives. Notice how disabling automatic redirect following (omitting `-L`) exposes intermediate `302 Found` responses that browsers silently skip past:

```bash
$ curl -sS -i -H "Host: internal.dojo.local" \
  "http://challenge.local:80/api/profile?id=104"
HTTP/1.1 200 OK
Server: Werkzeug/3.0.1 Python/3.11.6
Set-Cookie: session_role=guest; Path=/
Content-Type: application/json
Content-Length: 58

{"user_id": 104, "username": "sensei", "tier": "standard"}
```

Two issues jump out immediately in that trace. First, `Set-Cookie: session_role=guest; Path=/` exposes an unsigned, readable state cookie with neither `HttpOnly` nor `SameSite`. Second, if a reverse proxy and backend disagree on how `Host`, path normalization, or `Transfer-Encoding` vs `Content-Length` are parsed, an attacker can smuggle or bypass path-based access rules at the proxy layer:

```http
GET /public/../admin/status HTTP/1.1
Host: challenge.local
X-Original-URL: /admin/status
Connection: close

```

If an edge proxy enforces authentication on `/admin/*` using the raw un-normalized URI while the upstream WSGI server resolves `..` before routing, the backend serves `/admin/status` without the proxy ever challenging the request.

---

## Cookie Attributes & Session State Integrity

A cookie is just a client-supplied header (`Cookie: name=value`) echoed back on matching requests. Unless the value is either an opaque random token stored server-side or cryptographically authenticated (HMAC / `itsdangerous` / AEAD), changing `session_role=guest` to `session_role=admin` is a one-line `curl` flag:

```python
import requests

BASE_URL = "http://challenge.local:80"

def audit_session_boundaries():
    sess = requests.Session()
    resp = sess.get(f"{BASE_URL}/login", params={"user": "alice"}, allow_redirects=False)

    cookie = next((c for c in sess.cookies if c.name == "session_id"), None)
    assert cookie is not None, "Expected session_id cookie on login"
    assert cookie.has_nonstandard_attr("HttpOnly"), "Missing HttpOnly flag"
    assert cookie.get_nonstandard_attr("SameSite") in ("Lax", "Strict"), "Weak SameSite policy"

    # Verify another user's private record cannot be read by swapping the ID
    r_other = sess.get(f"{BASE_URL}/notes/1")
    assert r_other.status_code in (403, 404), f"IDOR exposure: got {r_other.status_code}"
```

Automating boundary checks like this in a regression test catches missing flags and broken object ownership checks before code ever ships.

---

## Enforcing Object-Level Access Control in Python

Rather than trusting client-supplied role cookies or raw query parameters, bind every session to an opaque CSPRNG token (or server-signed token) and enforce ownership directly inside the data-access layer:

```python
import secrets
from flask import Flask, abort, g, jsonify, make_response, request

app = Flask(__name__)
SESSIONS: dict[str, str] = {}
NOTES = {
    1: {"owner": "admin", "body": "dojo-master-key"},
    2: {"owner": "alice", "body": "alice-study-notes"},
}

@app.before_request
def load_authenticated_user():
    token = request.cookies.get("session_id", "")
    g.current_user = SESSIONS.get(token)

def issue_session_cookie(username: str):
    token = secrets.token_urlsafe(32)
    SESSIONS[token] = username
    resp = make_response(jsonify({"status": "authenticated"}))
    resp.set_cookie(
        "session_id",
        token,
        httponly=True,
        secure=True,
        samesite="Lax",
        path="/",
    )
    return resp

@app.get("/notes/<int:note_id>")
def read_note(note_id: int):
    if g.current_user is None:
        abort(401)
    note = NOTES.get(note_id)
    if note is None or note["owner"] != g.current_user:
        abort(403)
    return jsonify({"id": note_id, "body": note["body"]})
```

Notice why returning `403` (or `404` when avoiding existence leaks) after verifying `g.current_user` closes both horizontal and vertical privilege escalation: the client never supplies its own username or role, and `secrets.token_urlsafe(32)` prevents session prediction.

---

## Lab Verification & Hardening Notes

- **Canonicalize before routing:** Configure reverse proxies and application servers to reject ambiguous `Transfer-Encoding` + `Content-Length` combinations and normalize `..` path segments identically before ACL evaluation.
- **Keep state server-side:** Never store authorization decisions (`is_admin`, `tier`, `user_id`) in unsigned cookies or hidden form fields.
- **Lock down cookie scope:** Default session cookies to `HttpOnly`, `Secure`, and `SameSite=Lax` (or `Strict` for sensitive admin panels).
- **Test authorization negatively:** Assert `401`/`403` responses for unauthenticated and cross-tenant IDs in CI.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)

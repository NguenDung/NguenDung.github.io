---
title: "TryHackMe — HTTP in Detail & Web Fundamentals"
description: "Breaking down HTTP request/response anatomy, status code families, headers, and cookie flags from TryHackMe's Web Fundamentals pathway."
pubDate: "2023-08-28"
slug: "thm-http-in-detail-web-basics"
category: "Web"
series: "tryhackme"
seriesOrder: 2
difficulty: "Beginner"
tags: ["tryhackme", "web", "http", "cookies-sessions"]
officialUrl: "https://tryhackme.com/room/httpindetail"
comments: true
readingTime: 5
---

Open a raw TCP socket to an HTTP/1.1 server and send `GET / HTTP/1.1` followed by a single newline—nothing happens until you supply a `Host` header and the terminating blank `\r\n` line. Browsers smooth away those framing details, which is convenient for browsing and terrible for debugging security bugs. TryHackMe's **HTTP in Detail** room strips off the UI layer so you can read request lines, headers, status codes, and cookies directly off the wire.

![Suisei Book](/assets/images/aboutme/suisei.gif)

---

## Wire Framing: Start Lines, Headers, and CRLF Boundaries

HTTP/1.1 is a plaintext framing protocol running over TCP (or inside a TLS record stream for HTTPS). Every message consists of a start line, `Key: Value` headers separated by `\r\n`, an empty `\r\n\r\n` boundary, and an optional body whose byte length is governed by `Content-Length` or `Transfer-Encoding: chunked`:

```http
GET /account/profile?tab=security HTTP/1.1
Host: lab.example.local
User-Agent: curl/8.4.0
Accept: application/json
Cookie: session_id=9f31c8b2e7a14d08

HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
Cache-Control: no-store
X-Content-Type-Options: nosniff
Set-Cookie: session_id=9f31c8b2e7a14d08; Path=/; HttpOnly; Secure; SameSite=Lax
Content-Length: 48

{"user":"suiikawaii","role":"student","mfa":true}
```

Reverse proxies and multi-tenant servers route traffic primarily using the `Host` header:

```text
Client ──(TLS + HTTP/1.1)──► Reverse Proxy ──(reads Host header)──► Backend App
                                 │                                      │
                                 └── strips/sets X-Forwarded-*          └── emits Set-Cookie &
                                     & checks Content-Length                Cache-Control headers
```

Two framing details matter immediately in security reviews:
1. **Virtual host & framing alignment:** Applications must validate `Host` (and ignore untrusted client `X-Forwarded-Host` / `X-Forwarded-For` headers unless stripped by an upstream proxy) so password-reset links or access rules cannot be spoofed. Because HTTP/1.1 reuses a single TCP socket across multiple requests (`Connection: keep-alive`), reverse proxies and backend workers must also agree strictly on `Content-Length` versus `Transfer-Encoding: chunked` boundaries, or one parser's leftover body bytes become the next request's headers.
2. **Cache boundaries:** Authenticated JSON endpoints need `Cache-Control: no-store` (not merely `no-cache`, which still permits storing a copy and revalidating) so sensitive payloads do not linger in shared proxy or browser disk caches.

---

## Method Semantics and Idempotency Gaps

HTTP verbs express intent, though servers ultimately decide what code runs behind each method:

- **`GET`:** Reads a resource. Parameters sit in the URL query string (`?tab=security`), which lands in web server access logs, proxy logs, browser history, and `Referer` headers—so tokens or passwords never belong in query strings.
- **`POST`:** Sends state-changing data in the body (`application/x-www-form-urlencoded`, `multipart/form-data`, or `application/json`):

```http
POST /api/v1/login HTTP/1.1
Host: lab.example.local
Content-Type: application/json
Content-Length: 47

{"username":"suiikawaii","token":"lab-demo-01"}
```

- **`PUT` / `PATCH` / `DELETE`:** Modify or delete REST resources. A classic authorization oversight occurs when middleware restricts `GET` or `POST` on `/api/users/42` while leaving `DELETE` or `PATCH` unprotected.
- **`HEAD` / `OPTIONS`:** `HEAD` returns status and headers with zero body; `OPTIONS` advertises allowed methods and Cross-Origin Resource Sharing (CORS) rules. Misconfigured auth filters that only match `GET` can sometimes be bypassed with `HEAD` or unexpected verb overrides.

---

## Status Codes That Lie (or Leak)

Status codes summarize how the server handled the request, yet analysts never trust the three digits without inspecting headers and body bytes:

| Status Family | Meaning | Security & Debugging Signal |
|---|---|---|
| `2xx` | Success (`200 OK`, `204 No Content`) | Confirm `Content-Type` matches expected data, not unexpected HTML |
| `3xx` | Redirection (`301`, `302`, `307`) | Check `Location` **and** body length; broken redirects still leak HTML |
| `4xx` | Client Error (`400`, `401`, `403`, `404`) | `401` = unauthenticated; `403` = authenticated but unauthorized |
| `5xx` | Server Error (`500`, `502`, `503`) | Backend crash or upstream timeout; stack traces must stay off in prod |

A subtle real-world bug hides in `302 Found`: if a backend calls `header("Location: /login")` in PHP or `res.redirect("/login")` in Node without immediately returning or exiting, it sends `HTTP/1.1 302 Found` **with the entire protected admin HTML still sitting in the response body**. Browsers follow the redirect visually, while `curl` or any intercepting proxy displays the leaked page directly.

---

## Cookie Scope, Flags, and Transport Hardening

Because HTTP is stateless, servers persist identity across requests using `Set-Cookie`. A session cookie's security depends on explicit lifetime (`Max-Age` / `Expires`) plus three protective flags:

1. **`HttpOnly`:** Blocks JavaScript (`document.cookie`) from reading the cookie, raising the bar against session theft via XSS.
2. **`Secure`:** Restricts transmission to encrypted `HTTPS` connections (note: modern browsers still treat `http://localhost` as trustworthy for local dev, so test against real hostnames).
3. **`SameSite=Lax` (or `Strict`):** Prevents browsers from sending cookies on cross-site `POST` requests, mitigating CSRF. Remember the edge case: `SameSite=Lax` *still* sends cookies on cross-site top-level `GET` navigations, so state-changing actions must never run on `GET`.

Pay attention to `Domain` and `Path` as well: setting `Domain=.example.com` exposes a session cookie to every sibling subdomain (`blog.example.com`), whereas omitting `Domain` binds a host-only cookie—or using the `__Host-` cookie prefix forces `Secure`, `Path=/`, and no `Domain` attribute at the browser level. Pair cookies with `X-Content-Type-Options: nosniff` and `Strict-Transport-Security: max-age=31536000; includeSubDomains` so browsers refuse MIME-sniffing and plaintext HTTP downgrades.

---

## Verifying Wire Behavior with `curl` & Production Checks

You can audit headers, redirect bodies, and cookie attributes against any authorized target in seconds with `curl`:

```bash
# 1. Inspect raw status, headers, and whether a 302 leaks body bytes
curl -i -s "http://10.10.10.50/admin" | head -n 15
```

```text
HTTP/1.1 302 Found
Location: /login
Set-Cookie: guest_pref=light; Path=/; HttpOnly; SameSite=Lax
Content-Type: text/html; charset=utf-8
Content-Length: 0
```

```bash
# 2. Inspect TLS handshake + HTTP/1.1 wire exchange, then replay cookies
curl -v --tlsv1.2 -c cookies.txt -X POST "https://lab.example.local/login" -d "user=demo&pass=demo"
curl -i -s -b cookies.txt "https://lab.example.local/api/profile"
```

In production, add automated header assertions in CI (verifying `HttpOnly`, `Secure`, `SameSite`, `nosniff`, and HSTS on auth responses) and alert in web access logs when `302` responses carry non-zero `Content-Length` or unexpected `PUT`/`DELETE` traffic hits legacy endpoints.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/aboutme/imin.gif)

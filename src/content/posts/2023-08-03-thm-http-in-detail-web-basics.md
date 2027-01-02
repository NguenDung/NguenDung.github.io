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
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ Before touching any web vulnerability scanner or proxy tool, you want total fluency in raw **HTTP**. TryHackMe's **HTTP in Detail** room strips away browser UI abstractions so you can read every request line, header, status code, and cookie attribute directly off the wire.

![Suisei Book](/assets/images/aboutme/suisei.gif)

---

## Dissecting an HTTP Request and Response on the Wire

HTTP follows a simple text-based request/response pattern over TCP (or TLS for HTTPS). Every exchange begins with a start line, followed by `Key: Value` headers, a blank line (`\r\n\r\n`), and an optional body:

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

Two details matter immediately during security reviews: the `Host` header (which virtual-hosted servers use to route requests) and response caching headers (`Cache-Control: no-store` prevents sensitive JSON responses from lingering in shared browser or proxy caches).

---

## HTTP Methods, Query Parameters, and Request Bodies

While browsers visibly highlight URLs and query strings (`?tab=security`), HTTP defines distinct verbs for how the client intends to interact with a resource:

- **`GET`:** Retrieves a resource; parameters travel in the URL query string and should never carry passwords or secrets because URLs land in server access logs and browser history.
- **`POST`:** Submits data inside the request body—commonly formatted as `application/x-www-form-urlencoded` or `application/json`:

```http
POST /api/v1/login HTTP/1.1
Host: lab.example.local
Content-Type: application/json
Content-Length: 47

{"username":"suiikawaii","token":"lab-demo-01"}
```

- **`PUT` / `PATCH` / `DELETE`:** Updates or removes resources in REST APIs. Authorization checks must enforce permissions consistently across every supported method, not just `GET` or `POST`.
- **`HEAD` / `OPTIONS`:** `HEAD` returns only headers without the body; `OPTIONS` advertises allowed HTTP methods and CORS rules.

---

## Reading Status Codes & Response Headers Like a Security Analyst

Status codes tell you how the server handled a request, though you should always inspect the full response rather than trusting the three-digit number blindly:

| Status Family | Meaning | Security & Debugging Signal |
|---|---|---|
| `2xx` | Success (`200 OK`, `204 No Content`) | Request succeeded; verify `Content-Type` matches expected format |
| `3xx` | Redirection (`301`, `302`, `307`) | Inspect `Location`; broken auth redirects sometimes still render body content |
| `4xx` | Client Error (`400`, `401`, `403`, `404`) | `401` means unauthenticated; `403` means authenticated but forbidden |
| `5xx` | Server Error (`500`, `502`, `503`) | Backend crash or proxy failure; ensure stack traces stay suppressed in production |

---

## Cookies, Session Attributes, and Transport Security

Because HTTP itself is **stateless**, every request arrives independently unless the client sends an identifier back to the server. Servers issue `Set-Cookie` response headers so browsers automatically attach matching `Cookie` headers on subsequent requests. A session cookie's resilience depends heavily on three protective flags—plus an explicit `Expires` or `Max-Age` lifetime so stale tokens do not remain valid forever:

1. **`HttpOnly`:** Blocks client-side JavaScript (`document.cookie`) from reading the session token, limiting token theft if an XSS bug occurs.
2. **`Secure`:** Instructs the browser to transmit the cookie exclusively over encrypted `HTTPS` connections, preventing plaintext exposure on untrusted networks.
3. **`SameSite=Lax` (or `Strict`):** Restricts whether the browser attaches the cookie on cross-site requests, mitigating Cross-Site Request Forgery (CSRF) attacks.

Beyond cookies, modern web servers also emit hardening headers such as `X-Content-Type-Options: nosniff` (stopping browsers from MIME-sniffing uploads as executable scripts) and `Strict-Transport-Security` (HSTS) to enforce HTTPS automatically.

---

## Practical Verification Lab with `curl`

You can verify headers, redirect behavior, and cookie flags against any authorized lab target in seconds using `curl`. Passing `-i` prints the response headers above the body, while `-c` and `-b` save and replay a cookie jar cleanly across requests:

```bash
# 1. Inspect headers and redirect target without following automatically
curl -i -s "http://10.10.10.50/admin" | head -n 12
```

```text
HTTP/1.1 302 Found
Location: /login
Set-Cookie: guest_pref=light; Path=/; HttpOnly; SameSite=Lax
Content-Type: text/html; charset=utf-8
Content-Length: 0
```

```bash
# 2. Save cookies to a jar file and replay an authenticated session request
curl -i -c cookies.txt -X POST "http://10.10.10.50/login" -d "user=demo&pass=demo"
curl -s -b cookies.txt "http://10.10.10.50/api/profile"
```

Using `curl -i` alongside your browser's Network DevTools tab builds the habit of checking both what rendered on screen and what actually crossed the wire—making missing security headers, accidental `302` body leaks, or weak cookie flags jump out immediately.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/aboutme/imin.gif)

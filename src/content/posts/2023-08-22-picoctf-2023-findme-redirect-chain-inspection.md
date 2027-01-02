---
title: "picoCTF 2023 — findme: Tracing HTTP 302 Redirects & Query Tokens"
description: "Capturing intermediate redirect headers before browsers follow Location URLs — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-09-07"
slug: "picoctf-2023-findme-redirect-chain-inspection"
category: "Web"
series: "picoctf"
seriesOrder: 58
difficulty: "Beginner"
tags: ["picoctf", "web", "http", "burp-suite"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 6
---

Submit the login form on **picoCTF 2023 — findme**, and your browser lands on `/home` in under ten milliseconds looking completely unremarkable. Open the DevTools Network tab afterward and it may show nothing from the login `POST` at all. What happened in between is a multi-hop `302 Found` redirect chain that browsers resolve and discard before you ever see the intermediate URLs—a classic blind spot when auditing authentication and SSO flows.

![Suisei Intro](/assets/images/homelab/Suiw.gif)

---

## What Crosses the Wire During a 302 Chain

Using the credentials provided in the challenge (`test` / `test!`), submitting `POST /` does not render a dashboard directly. Instead, the server emits a sequence of `302 Found` responses carrying Base64 fragments inside `Location:` headers before finally pointing the client to `/home`:

```text
  Client                              Server
    │                                   │
    ├── POST / (username=test&...) ────▶│
    │◀─ 302 Found ──────────────────────┤  Location: /next-page/id=cGljb0NURnt...
    │                                   │  Set-Cookie: connect.sid=...
    ├── GET /next-page/id=cGljb0... ───▶│
    │◀─ 302 Found ──────────────────────┤  Location: /next-page/id=bF90aGVfd2...
    │                                   │
    ├── GET /next-page/id=... ─────────▶│
    │◀─ 302 Found ──────────────────────┤  Location: /home
    │                                   │
    ├── GET /home ─────────────────────▶│
    │◀─ 200 OK (blank search page) ─────┤  <-- Only URL visible in address bar
```

Two browser behaviors hide this chain by default:

1. **Top-level navigation clears DevTools:** Unless **Preserve log** is enabled in Chrome or Firefox Network tools, navigating from `/` to `/home` wipes earlier request/response entries.
2. **Automatic `POST` → `GET` downgrade on `302`:** Per historical browser behavior codified in RFC 9110, a `302 Found` (and `303 See Other`) causes user agents to follow `Location` with a `GET` request—dropping the login form body—whereas `307 Temporary Redirect` and `308 Permanent Redirect` preserve the original `POST` method and payload. Avoid testing auth flows with `301` or `308` accidentally cached in a browser, since browsers cache permanent redirects across sessions and skip hitting the server altogether on retry.
3. **Cookie persistence across redirect hops:** Notice the `Set-Cookie: connect.sid=...; HttpOnly` header on the first `302`. The client must store that cookie immediately and attach it on every subsequent `GET /next-page/...` request; otherwise the server treats each hop as an unauthenticated session and bounces you back to `/`.

Inspecting the raw HTTP response from the first hop reveals the token structure immediately:

```http
POST / HTTP/1.1
Host: saturn.picoctf.net:PORT
Content-Type: application/x-www-form-urlencoded

username=test&password=test!

HTTP/1.1 302 Found
Set-Cookie: connect.sid=s%3A...; Path=/; HttpOnly
Location: /next-page/id=cGljb0NURntwcm94aWVzX2Fs
Content-Length: 0
```

Look at the `cGljb0NURnt` prefix in `id=`—that is the standard Base64 encoding of `picoCTF{`, split across intermediate `Location` redirects.

---

## Capturing Every Hop via curl, tshark, and Proxy History

You do not need to race the browser UI to catch intermediate `3xx` headers. Stepping manually or dumping headers with `curl` captures every hop deterministically:

```bash
# 1. Stop at the very first 302 (omit -L) to inspect the raw initial response
curl -sS -i -c cookies.txt -X POST "http://saturn.picoctf.net:PORT/" \
  -d "username=test&password=test!"

# 2. Or follow the chain (-L) while printing every intermediate HTTP status & Location
curl -sS -D - -o /dev/null -L -c cookies.txt -b cookies.txt \
  -X POST "http://saturn.picoctf.net:PORT/" \
  -d "username=test&password=test!" | grep -E "^(HTTP/|Location:|Set-Cookie:)"

# 3. On unencrypted lab traffic, tshark isolates all 3xx redirects cleanly
tshark -r auth_capture.pcap -Y "http.response.code >= 300 && http.response.code < 400" \
  -T fields -e http.response.code -e http.location
```

In a GUI workflow (Burp Suite **Proxy → HTTP history** or browser DevTools with **Preserve log** checked), sort chronologically and inspect the **Response Headers** of every `302` row preceding `GET /home`.

---

## Reassembling & Decoding Query Fragments in Python

When automating redirect inspection in Python, `requests.Session()` stores intermediate responses in `resp.history` when redirects are enabled, or lets you walk each hop explicitly with `allow_redirects=False` so you can enforce host boundaries and inspect status codes at each step:

```python
import base64
from urllib.parse import urljoin
import requests

BASE_URL = "http://saturn.picoctf.net:PORT/"
session = requests.Session()

resp = session.post(
    BASE_URL,
    data={"username": "test", "password": "test!"},
    allow_redirects=False,
    timeout=5,
)

fragments = []
seen_urls = set()

while resp.is_redirect:
    location = resp.headers.get("Location", "")
    next_url = urljoin(resp.url, location)
    if next_url in seen_urls:
        raise RuntimeError(f"Redirect loop detected at {next_url}")
    seen_urls.add(next_url)

    print(f"[{resp.status_code}] -> {next_url}")

    if "id=" in next_url:
        token = next_url.split("id=", 1)[1].split("&", 1)[0]
        # Restore missing '=' padding and accept URL-safe (-/_) or standard (+/) alphabets
        padded = token + "=" * (-len(token) % 4)
        fragments.append(base64.urlsafe_b64decode(padded).decode("utf-8", errors="replace"))

    resp = session.get(next_url, allow_redirects=False, timeout=5)

print("Final status:", resp.status_code)
print("Reassembled payload:", "".join(fragments))
```

Notice two subtle implementation details that prevent real-world script failures:

- **Padding restoration (`-len(token) % 4`):** Unpadded Base64 tokens in URLs raise `binascii.Error: Incorrect padding` in Python's `base64` module unless padded cleanly.
- **Loop guard (`seen_urls`) and relative `urljoin(resp.url, location)`:** Relative `Location` paths (`/next-page/id=...`) resolve against the *current* response URL, and tracking visited URLs prevents infinite redirect loops on misconfigured endpoints. Passing a single `requests.Session()` object ensures the `connect.sid` cookie set on hop 1 rides along automatically to every downstream hop, matching `curl -c cookies.txt -b cookies.txt`.

---

## Why URL Tokens Leak in Production & How to Harden Redirects

Putting session identifiers, authorization tokens, or sensitive user attributes inside `Location` URLs creates four distinct exposure paths even over HTTPS:

1. **Plaintext server and proxy logs:** Nginx, Envoy, CloudFront, and corporate forward proxies log the full request line (`GET /next-page/id=...`) by default while dropping `Authorization` headers and `Cookie` values.
2. **`Referer` leakage:** If `/next-page/id=...` ever renders HTML with an external stylesheet, image, or analytics script, the browser can send that URL—token included—in the `Referer` header unless restricted.
3. **Browser history and sync:** Redirect URLs persist in local browser history and cloud-synced profiles long after a session ends.
4. **Open redirect chaining:** If any redirect target accepts an unvalidated `next=` or `redirect_uri=` parameter, URL-borne tokens can be bounced straight to an attacker-controlled origin. Even without an explicit open redirect, protocol-relative targets (`//evil.example`) or overly permissive host checks (`endswith(".example.com")`) routinely trick naive redirect validators during SSO callbacks.

One final quirk to watch for when debugging redirects in mixed TLS/HTTP environments: if an internal origin responds with `Location: http://...` behind a TLS-terminating load balancer, `curl -L` may drop `Secure` cookies on the plaintext hop whereas a browser silently upgrades or rejects the downgrade. Always inspect the exact scheme and host inside `Location`, not just the path.

### Defensive Engineering Checklist
- **Keep state out of URLs:** Store workflow progress and tokens server-side behind `HttpOnly; Secure; SameSite=Lax` session cookies, or use short-lived, single-use opaque codes (such as OAuth 2.0 Authorization Code + PKCE) that expire immediately after redemption.
- **Harden headers on auth routes:** Send `Referrer-Policy: no-referrer` (or `strict-origin-when-cross-origin`) and `Cache-Control: no-store` on every authentication and redirect response.
- **Validate redirect destinations:** Enforce exact-origin or static path allowlists before constructing `Location:` headers to eliminate open redirects.
- **Audit with redirects disabled:** Run automated security tests with `allow_redirects=False` and inspect reverse-proxy access logs (`$request_uri` in Nginx, `cs-uri-query` in CloudFront/ALB) for unexpected token patterns (`token=`, `id=`, `eyJ`). Even though TLS encrypts the `Location` header and URL path on the wire, reverse proxies and SIEM pipelines retain full request URIs in plaintext for months unless query redaction is explicitly configured.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/automation/sui.gif)

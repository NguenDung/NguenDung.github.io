---
title: "CTF Field Lab — HTTP Reconnaissance & curl Power Flags"
description: "Web AppSec field guide to curl power options: inspecting headers, cookies, redirects, custom HTTP verbs, JSON requests, and response timing."
pubDate: "2026-05-15"
slug: "ctf-lab-http-headers-and-curl-recon"
category: "Web"
series: "ctf-labs"
seriesOrder: 5
difficulty: "Beginner"
tags: ["ctf-labs", "web", "http", "recon", "cookies-sessions"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 5
---

A browser looks helpful during web testing until you notice everything it silently rewrites behind your back: it collapses `/app/../admin` before a single byte hits the wire, caches `301` routes across refreshes, enforces HSTS upgrades, and chases `302` redirects so fast you never see the response body that preceded the jump. **`curl`** eliminates those client-side assumptions so you observe the exact HTTP request and response byte-for-byte.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Wire Inspection and Why -L Hides Bugs

Start by separating `curl`'s three inspection flags so you never misread an endpoint:
- `-i`: Sends `GET` and prints response headers **plus** the response body without following redirects.
- `-I`: Sends a `HEAD` request. Be careful here—some web frameworks skip authentication middleware on `HEAD`, reject it with `405 Method Not Allowed`, or omit dynamic headers that `GET` sets.
- `-v`: Prints TCP connection details, TLS handshake and ALPN negotiation (`h2` vs `http/1.1`), outbound request headers (`>`), and inbound response headers (`<`).

Omit `-L` (`--location`) on your first pass against any route:

```text
Browser / curl -L:
  GET /admin ──▶ 302 Found (Location: /login + leaked HTML body!)
                     │ (immediately discarded)
                     ▼
  GET /login ──▶ 200 OK (clean login form)

curl -i (no -L):
  GET /admin ──▶ 302 Found + Location: /login + full leaked HTML body visible
```

A classic backend bug occurs when an auth check calls `res.redirect('/login')` without an immediate `return`: the server emits a `302` status and `Location` header, then falls through and renders the privileged HTML or JSON inside the `302` body anyway.

```bash
# Inspect status, headers, and body of a 302 redirect without following it
curl -i http://web.lab.local:8080/admin

# Example output:
# HTTP/1.1 302 Found
# Location: /login
# Set-Cookie: flash=unauthorized; Path=/; HttpOnly
# Content-Type: text/html; charset=utf-8
# Content-Length: 84
#
# <!-- Debug: redirect missing early return! -->
# <div data-config="staging-v2"></div>
```

---

## Virtual Hosts, SNI Pinning, and Path Normalization

Reverse proxies like Nginx, Envoy, and Traefik inspect two separate host identifiers: the **TLS SNI** hostname sent in clear during the handshake and the **HTTP `Host:`** header inside the encrypted stream. Over HTTPS, running `curl -H "Host: admin.lab.internal" https://127.0.0.1:8443/` often fails because SNI either stays empty or mismatches the `Host` header, triggering a `421 Misdirected Request` or wrong certificate. Use `--resolve` so DNS pins locally inside `curl` while SNI, TLS certificate SAN validation, and `Host` all align without touching `/etc/hosts`.

Similarly, reverse proxies and application servers (Nginx + Tomcat/Spring, or Apache + Gunicorn) frequently disagree on dot-segment and semicolon normalization (`..;` or `/%2e%2e/`). Pass `--path-as-is` whenever testing routing boundaries so `curl` stops collapsing `..` locally before sending the request. Notice one subtle `curl` trap with custom verbs and redirects: combining `-X POST` with `-L` forces *every* hop in a redirect chain to replay `POST` instead of downgrading `302`/`303` to `GET`. Leave `-X` off when `-d` or `--json` already implies `POST`, and prefer `--http1.1` when probing raw HTTP/1.1 header smuggling or non-standard casing that HTTP/2 (`h2`) automatically lowercases or rejects.

```bash
# Pin virtual-host routing & SNI cleanly without modifying /etc/hosts
curl -isk --resolve admin.lab.internal:8443:127.0.0.1 https://admin.lab.internal:8443/

# Preserve exact traversal/dot-segment paths on the wire over HTTP/1.1
curl -i --http1.1 --path-as-is "http://web.lab.local:8080/static/..;/metrics"

# Probe allowed HTTP methods (OPTIONS / PUT / TRACE)
curl -i -X OPTIONS http://web.lab.local:8080/api/v1/items
```

*(Restrict `-k` / `--insecure` to ephemeral self-signed lab targets; leaving TLS verification disabled in automation masks MITM and misconfigured trust chains.)*

---

## Cookie Jars, JSON Payloads, and Timing Telemetry

For multi-step flows (login -> CSRF token -> API call), `-c` saves `Set-Cookie` headers into a Netscape cookie jar and `-b` replays matching cookies automatically. Note one detail inside `cookies.txt` that surprises newcomers: cookies marked `HttpOnly` are prefixed with `#HttpOnly_` in the Netscape jar format, which looks like a comment line to `grep` even though `curl` still parses and sends the cookie on matching requests. Use `--data-urlencode` for form parameters so `&`, `+`, or `=` characters inside passwords never split form fields silently, and on `curl` 7.82+ pass `--json` (which sets `POST`, `Content-Type: application/json`, and `Accept: application/json` in one flag) or explicit `-H` headers on older builds.

```bash
# 1. Authenticate and persist session cookies into cookies.txt
curl -s -c cookies.txt -b cookies.txt \
  --data-urlencode "username=alice" \
  --data-urlencode "password=demo-lab-pass" \
  http://web.lab.local:8080/login

# 2. Query authenticated JSON endpoint and inspect response timing + status
curl -s -b cookies.txt \
  -H "Content-Type: application/json" \
  -d '{"role":"viewer","limit":5}' \
  -w "\nHTTP_CODE:%{http_code} TIME_APPCONNECT:%{time_appconnect}s TIME_TOTAL:%{time_total}s SIZE:%{size_download}B\n" \
  http://web.lab.local:8080/api/profile | jq .
```

The `-w` (`--write-out`) format string gives lightweight telemetry in one request: `%{time_appconnect}` isolates TLS handshake cost, `%{time_starttransfer}` reveals server processing / TTFB (helpful for spotting cache hits vs origin database queries or timing side channels), and `%{redirect_url}` prints where a `3xx` points without following it. For multipart uploads or raw binary debugging where `-v` hides payloads, use `-F` or `--trace-ascii -`—keeping trace output ephemeral inside your lab terminal since it logs `Authorization` headers and session cookies verbatim.

```bash
# Inspect exact multipart upload boundaries and raw wire headers
curl -s --trace-ascii - \
  -F "metadata={\"env\":\"lab\"};type=application/json" \
  -F "artifact=@sample.txt" \
  http://web.lab.local:8080/upload | head -n 25
```

---

## Auditing Security Headers and Edge Pitfalls

Running `curl -s -D - -o /dev/null` prints raw `GET` response headers cleanly without dumping megabytes of HTML, making quick defense-in-depth checks trivial:

```bash
# Audit security and cache headers on a real GET request
curl -s -D - -o /dev/null http://web.lab.local:8080/api/profile \
  | grep -iE "^(HTTP/|strict-transport|content-security|x-content-type|referrer-policy|cache-control|vary|access-control|set-cookie)"
```

Look for these specific misconfigurations during reviews:
- **Reflected CORS with credentials:** `Access-Control-Allow-Origin: *` cannot be paired with `Access-Control-Allow-Credentials: true` (browsers reject it), so buggy apps dynamically echo the incoming `Origin` header alongside `Allow-Credentials: true`—allowing any third-party site to read authenticated responses. Test this directly with `curl -sI -H "Origin: https://evil.example"`.
- **Cacheable private endpoints:** Authenticated JSON or profile endpoints missing `Cache-Control: no-store` (or returning `X-Cache: HIT` / `Age:` headers from a CDN) risk web cache deception across shared proxies when unkeyed path suffixes (such as `/api/profile/nonexistent.css`) trick edge rules into caching private data.
- **Incomplete cookie flags & redirect leaks:** Always enforce `Secure; HttpOnly; SameSite=Lax` (or `Strict`) on session cookies, ensure edge proxies and backends normalize paths identically (including encoded slashes and matrix parameters), and terminate route handlers immediately after issuing `301`/`302` redirects.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Wah](/assets/images/krypton/sui.gif)

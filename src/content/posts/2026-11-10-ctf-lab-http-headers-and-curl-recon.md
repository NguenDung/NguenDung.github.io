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
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! Browsers are terrible tools for first-pass web reconnaissance: they silently follow `302` redirects, cache `301` routes, collapse `../` path segments before sending bytes on the wire, and hide raw headers behind DevTools tabs. **`curl`** shows you the exact HTTP conversation bit-for-bit straight from your terminal.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Wire Inspection & Redirect Traps

Knowing the subtle difference between `-i`, `-I`, and `-v` prevents missed clues:
- `-i`: Sends `GET` and prints response headers **plus** the response body without following redirects.
- `-I`: Sends a `HEAD` request (servers may reject `HEAD` with `405` or return different headers than `GET`).
- `-v`: Prints TLS negotiation, outbound request headers (`>`), and inbound response headers (`<`).

Omit `-L` during initial recon! Many web challenges and misconfigured admin panels check authentication, issue a `Location: /login` redirect, and **forget to `exit()`**—leaving sensitive HTML or tokens inside the `302` response body that a browser immediately discards.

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

## Virtual Hosts, Raw Paths & Custom Verbs

Modern web apps sit behind reverse proxies like Nginx or Traefik that route traffic based on the `Host` header. Instead of editing `/etc/hosts`, use `--resolve` so TLS SNI and `Host` routing work cleanly against any lab IP. Similarly, when auditing path normalization quirks between proxies and backends, pass `--path-as-is` so `curl` does not collapse `..` segments locally.

```bash
# Test virtual-host routing & SNI without modifying /etc/hosts
curl -isk --resolve admin.lab.internal:8443:127.0.0.1 https://admin.lab.internal:8443/

# Preserve exact traversal/dot-segment paths on the wire
curl -i --path-as-is "http://web.lab.local:8080/static/..;/metrics"

# Probe allowed HTTP methods (OPTIONS / PUT / TRACE)
curl -i -X OPTIONS http://web.lab.local:8080/api/v1/items
```

*(Only pass `-k` / `--insecure` for ephemeral self-signed lab certificates; never disable TLS verification in production scripts.)*

---

## Stateful Sessions, JSON APIs & Timing Telemetry

For multi-step flows (login -> CSRF token -> API endpoint), `curl`'s cookie jar (`-c` to save cookies, `-b` to send them back) replaces tedious manual `Cookie:` copy-pasting. On `curl` 7.82+, `--json` automatically sets both `Content-Type: application/json` and `Accept: application/json`, and piping into `jq` keeps responses readable.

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
  -w "\nHTTP_CODE:%{http_code} TIME_TOTAL:%{time_total}s SIZE:%{size_download}B\n" \
  http://web.lab.local:8080/api/profile | jq .
```

The `-w` (`--write-out`) flag is invaluable when checking cache hits (`%{time_total}`), redirect chains (`%{redirect_url}`), TLS verification status (`%{ssl_verify_result}`), or TLS handshake latency (`%{time_appconnect}`) in automated verification scripts.

When debugging complex multipart form uploads or raw TLS handshake failures where `-v` truncates binary frames, switch to `-F` for multipart fields or `--trace-ascii -` for a complete hex-and-ASCII wire dump:

```bash
# Inspect exact multipart upload boundaries and raw wire headers
curl -s --trace-ascii - \
  -F "metadata={\"env\":\"lab\"};type=application/json" \
  -F "artifact=@sample.txt" \
  http://web.lab.local:8080/upload | head -n 25
```

Keep `--trace-ascii` pointed at `stdout` (`-`) or a temporary log inside your lab workspace only, since it prints authorization headers and session cookies verbatim.

---

## Auditing Security & Cache Headers

A clean `curl -sI` (or `-s -D - -o /dev/null`) pass lets you audit HTTP defense-in-depth headers across every endpoint in seconds:

```http
HTTP/1.1 200 OK
Strict-Transport-Security: max-age=31536000; includeSubDomains
Content-Security-Policy: default-src 'self'; frame-ancestors 'none'; object-src 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Cache-Control: no-store
Set-Cookie: sid=opaque_token; Path=/; Secure; HttpOnly; SameSite=Lax
```

Watch specifically for dangerous combinations during reviews:
- **Reflected CORS with credentials:** `Access-Control-Allow-Origin` echoing arbitrary `Origin` headers alongside `Access-Control-Allow-Credentials: true`.
- **Cacheable authenticated responses:** Missing `Cache-Control: no-store` on `/api/profile` or dynamic responses behind a CDN (`Age` / `X-Cache: HIT`).
- **Silent redirect leaks:** Redirect responses (`301`/`302`) returning sensitive bodies because the controller lacked an immediate `return` after `res.redirect(...)`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Wah](/assets/images/krypton/sui.gif)

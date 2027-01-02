---
title: "TryHackMe — Burp Suite Basics: Proxy, Repeater, Comparer & Scope Control"
description: "Setting strict target scopes and structuring reproducible web security audits — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-11-11"
slug: "thm-burp-suite-basics-and-repeater-workflows"
category: "Web"
series: "tryhackme"
seriesOrder: 30
difficulty: "Beginner"
tags: ["tryhackme", "web", "burp-suite", "http"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 5
---

A web form in Chrome DevTools can look locked down with `disabled` fields, `maxlength` caps, and client-side role checks—until you replay the exact request in Burp Repeater and watch the backend accept an unexpected `Content-Type` or an unauthenticated `X-HTTP-Method-Override` header. **TryHackMe — Burp Suite Basics** shows how to tame proxy noise with strict scope rules, probe HTTP parser behavior in **Repeater**, catch subtle leaks with **Comparer**, and turn findings into repeatable CI checks.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## How Burp Sits on the Wire (and Why Scope Comes First)

Burp Proxy operates as an explicit HTTP/TLS interceptor between a dedicated browser profile and the target server. For HTTPS targets, Burp terminates the client's TLS handshake using a local Root CA you install in the test browser, dynamically minting leaf certificates matching the `SNI` hostname before opening a second TLS session to the origin. Installing that CA in an isolated profile rather than your OS-wide trust store avoids breaking unrelated desktop apps and lets you test TLS-strict targets without hitting unbypassable HSTS preload errors.

Inside **Proxy > Proxy settings**, two quality-of-life rules save hours of debugging: enable **"Match and Replace"** rules to strip conditional cache headers (`If-None-Match` and `If-Modified-Since`) so origin servers return full `200 OK` bodies instead of empty `304 Not Modified` responses, and disable browser background requests that pollute your timeline.

```text
+--------------------+      TLS (Burp CA)      +-------------------------+     HTTP/1.1 or H2     +---------------+
| Dedicated Chromium | ----------------------> | Burp Proxy (:8080)      | ---------------------> | Target Origin |
| --proxy-server     |                         | Scope Filter -> History |                        | 10.10.42.17   |
+--------------------+                         +------------+------------+                        +---------------+
                                                            |
                                                 +----------+----------+
                                                 | Repeater / Comparer |
                                                 +---------------------+
```

Because every browser tab generates background noise (OCSP checks, extension pings, telemetry, fonts), isolate the session before intercepting traffic:

```bash
# Launch an isolated browser profile pointed exclusively at Burp Proxy
chromium --proxy-server="http://127.0.0.1:8080" --user-data-dir=/tmp/burp-audit-profile &
```

Inside **Target > Scope settings**, anchor host regexes tightly and exclude destructive endpoints like `/auth/logout` so clicking around or running passive checks never invalidates your test session:

```json
{
  "target": {
    "scope": {
      "advanced_mode": true,
      "include": [
        { "enabled": true, "host": "^10\\.10\\.42\\.17$", "protocol": "http" }
      ],
      "exclude": [
        { "enabled": true, "file": "^/auth/logout$", "host": "^10\\.10\\.42\\.17$" },
        { "enabled": true, "file": "\\.(css|woff2|png|svg)$" }
      ]
    }
  }
}
```

Enable **"Drop all out-of-scope requests"** (or filter Proxy History to in-scope non-static items) so third-party domains never enter your project file.

---

## Mutating Raw Requests in Repeater

Browser UIs normalize whitespace, encode URLs automatically, and constrain HTTP verbs. **Repeater** (`Ctrl+R`) lets you edit raw wire frames—switching between HTTP/1.1 and HTTP/2 in the Inspector panel—to test how the reverse proxy and application framework actually parse input.

Take a typical invoice lookup endpoint from a lab target:

```http
GET /api/v1/invoices/1042 HTTP/1.1
Host: 10.10.42.17
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyXzEyIn0.sig
Accept: application/json
Connection: close

```

Change a single invariant per request to keep observations unambiguous:
1. **Object-level authorization (BOLA/IDOR):** Swap `/1042` to `/1041` while keeping `user_12`'s bearer token intact.
2. **Parser and serializer confusion:** On `POST`/`PATCH` routes, test `Content-Type: application/json` against `application/x-www-form-urlencoded` to see whether an alternate body parser bypasses schema validation.
3. **Path and verb normalization mismatches:** Test `X-HTTP-Method-Override: PUT`, trailing slashes (`/1041/`), or mixed casing (`/API/v1/...`) to spot discrepancies between edge WAF ACLs and backend framework routers.

Keep **Update Content-Length** enabled in Repeater's menu during body edits so origins do not hang waiting on truncated frames. Remember three protocol-level gotchas when interpreting Repeater results:
- **HTTP/2 header normalization:** HTTP/2 (`HPACK`) forces all header names to lowercase on the wire and disallows connection-specific headers like `Connection: close`. Switch the **Inspector > Request attributes** protocol toggle to `HTTP/1.1` whenever testing case-sensitive header parsers or duplicate `Transfer-Encoding` edge cases.
- **Keep-alive socket reuse vs `Connection: close`:** Omitting `Connection: close` on HTTP/1.1 reuses persistent sockets, which can mask session-state leaks tied to TCP connection pooling on custom reverse proxies.
- **Built-in offline decoding:** Use Burp's **Inspector** panel to decode URL, Base64, and JWT header/claim segments locally rather than pasting live session tokens into third-party websites.

---

## Catching Side Channels with Comparer

Blind logic flaws and enumeration bugs rarely announce themselves with obvious HTML changes. Two failed requests may both look like "Access Denied" in the browser while leaking internal state through response headers, status codes, or byte lengths. Sending both responses from HTTP History or Repeater into **Comparer** (`Words` or `Bytes` mode) surfaces those deltas immediately:

```text
=== Response A (ID=1041, owned by user_99) ===
HTTP/1.1 403 Forbidden
Content-Length: 68
X-Auth-Reason: owner-mismatch

{"error":"Forbidden","detail":"Invoice 1041 belongs to another org"}

=== Response B (ID=9999, nonexistent) ===
HTTP/1.1 404 Not Found
Content-Length: 42
X-Auth-Reason: record-missing

{"error":"Not Found","detail":"Unknown ID"}
```

Returning `403` for existing records and `404` for missing ones lets an unprivileged caller enumerate every valid invoice ID—even without reading the payload. Before reporting a differential `Content-Length` or timing delta, verify in Comparer that you are not simply diffing rotating `Set-Cookie`, CSRF nonce, or edge cache headers (`X-Cache`, `Age`, `CF-Cache-Status`) injected by a CDN sitting in front of the application.

---

## Exporting Repeater Findings to CI and Hardening Apps

Findings discovered manually in Repeater belong in version-controlled regression tests, not forgotten inside a local `.burp` project file. Copy the verified request as a `curl` snippet and assert uniform server behavior in CI after every deploy:

```bash
# Assert cross-tenant and nonexistent IDs return the exact same HTTP status
for id in 1041 9999; do
  status=$(curl -s -o /dev/null -w "%{http_code}" \
    -H "Authorization: Bearer ${TEST_USER_TOKEN}" \
    "http://10.10.42.17/api/v1/invoices/${id}")
  echo "invoice=${id} status=${status}"
done
```

### Defensive Web Hardening Notes
- **Scope and isolate audit tooling:** Anchor target regexes, exclude logout/state-reset routes, and keep a separate browser profile for proxy testing.
- **Unify authorization failure responses:** Enforce tenant/object ownership in middleware or service queries and return uniform `404 Not Found` payloads without diagnostic `X-Auth-Reason` headers.
- **Disable unneeded parser fallbacks:** Reject unsupported `Content-Type` headers with `415 Unsupported Media Type`, strip `X-HTTP-Method-Override` at the reverse proxy unless explicitly required, and align path normalization rules between WAF and router.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)

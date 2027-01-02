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
readingTime: 4
---

Yahallo~ **SuiiKawaii** here! 💙☄️ When you open Burp Suite for the first time against a TryHackMe web target, the firehose of telemetry, fonts, and browser background pings can drown out the single API call that actually matters. In this walkthrough, we structure a clean, repeatable audit workflow across **Target Scope**, **Proxy**, **Repeater**, and **Comparer**—and show how to turn manual findings into deterministic regression tests.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Scope Hygiene Before Intercepting Traffic

An intercepting proxy sits directly between your browser and the internet. Without strict scope boundaries, every browser tab, OCSP check, and third-party analytics script flows through Burp's logger—cluttering HTTP History and risking accidental requests against out-of-scope hosts.

Before toggling **Intercept is on**, configure **Target > Scope settings** to use advanced regular expressions matching only your authorized lab host, and exclude destructive paths such as `/logout` so automated browsing never invalidates your test session:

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

Next, enable **"Drop all out-of-scope requests"** in Proxy settings (or set Proxy History display filters to **"Show only in-scope items"** and **"Hide 4xx/static MIME types"**). Keeping a dedicated Chromium profile routed exclusively to `127.0.0.1:8080` prevents personal traffic from touching the audit project file.

---

## 2. Iterative Hypothesis Testing in Repeater

Browser forms silently normalize whitespace, enforce HTML5 `maxlength` attributes, and hide custom headers. **Repeater** (`Ctrl+R`) bypasses client-side UI constraints so you can mutate raw HTTP/1.1 or HTTP/2 requests byte-for-byte and observe how the backend router, serializer, and authorization middleware respond.

Consider testing an invoice lookup endpoint in a lab app for object-level authorization flaws (BOLA/IDOR) or parser confusion:

```http
GET /api/v1/invoices/1042 HTTP/1.1
Host: 10.10.42.17
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyXzEyIn0.sig
Accept: application/json
Connection: close

```

In Repeater, change only one variable per send—for instance:
1. Swap `/1042` to `/1041` (another user's resource) while keeping your `Bearer` token intact.
2. Test `Content-Type: application/json` vs `application/x-www-form-urlencoded` on `POST`/`PATCH` endpoints to see if an alternate parser skips DTO validation.
3. Toggle `X-HTTP-Method-Override: PUT` or trailing slashes (`/1041/`) to check whether reverse-proxy ACLs and framework routes disagree on path normalization.

Keep **Update Content-Length** enabled in Repeater's menu when editing request bodies so the server never hangs waiting on a mismatched frame length, unless you are deliberately auditing HTTP request smuggling.

---

## 3. Spotting Subtle Differences with Comparer

When testing blind logic bugs, authentication responses, or rate-limit thresholds, two `403` or `404` responses often look identical in the browser UI yet differ slightly in headers, timing, or body length. Right-click both requests or responses in HTTP History or Repeater and send them to **Comparer** (`Words` or `Bytes` mode).

A typical Comparer diff on a leaky authorization check reveals differences missed at a glance:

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

Even without returning the invoice body, returning `403` for existing records and `404` for missing ones lets an enumerator map valid customer IDs. On sensitive routes, defenders should enforce ownership checks consistently and consider returning uniform `404 Not Found` responses (while stripping diagnostic `X-Auth-Reason` headers in production).

---

## 4. Turning Manual Repeater Checks into CI Regression Tests

Manual proxy work should never stay trapped inside a `.burp` project file. Once you verify a finding or fix in Repeater, export the exact request as a `curl` command (or wrap it in a test suite) so engineering teams can verify the patch deterministically after every deploy:

```bash
# Reproducible regression check verifying cross-tenant access is denied uniformly
for id in 1041 9999; do
  status=$(curl -s -o /dev/null -w "%{http_code}" \
    -H "Authorization: Bearer ${TEST_USER_TOKEN}" \
    "http://10.10.42.17/api/v1/invoices/${id}")
  echo "invoice=${id} status=${status}"
done
```

---

## 5. Web Audit & Hardening Takeaways

- **Pin strict target scope first:** Use anchored regexes, exclude logout/destructive routes, and isolate the browser profile.
- **Mutate one invariant at a time:** Use Repeater to test HTTP methods, headers, `Content-Type` parsers, and resource IDs independently.
- **Diff responses systematically:** Use Comparer on status codes, `Content-Length`, and custom debug headers to catch enumeration side channels.
- **Automate the fix check:** Convert every validated Repeater proof into a CI test asserting strict server-side object ownership and uniform error responses.

---

## Thanks for reading!

Happy hunting and clean scopes — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)

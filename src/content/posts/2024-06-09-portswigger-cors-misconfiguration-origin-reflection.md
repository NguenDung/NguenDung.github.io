---
title: "PortSwigger — CORS Misconfigurations: Exact Origin Allowlists & `null` Trap"
description: "Why reflecting arbitrary `Origin` headers or trusting `Origin: null` with `Access-Control-Allow-Credentials: true` leaks authenticated JSON APIs."
pubDate: "2024-08-05"
slug: "portswigger-cors-misconfiguration-origin-reflection"
category: "Web"
series: "portswigger"
seriesOrder: 11
difficulty: "Intermediate"
tags: ["portswigger","web","http","csrf","api-security"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're breaking down **CORS Misconfigurations**, focusing on why dynamic `Origin` reflection and the infamous `Origin: null` exception silently dismantle the browser's Same-Origin Policy (SOP) on authenticated JSON APIs.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Same-Origin Policy vs. Credentialed CORS

By default, browsers let a third-party page *send* certain cross-origin requests, but SOP blocks JavaScript from *reading* the response across origins (different scheme, host, or port). Cross-Origin Resource Sharing (CORS) relaxes that read boundary via `Access-Control-Allow-Origin` (ACAO).

Browsers intentionally forbid combining `Access-Control-Allow-Origin: *` with `Access-Control-Allow-Credentials: true` so developers cannot accidentally expose cookie-authenticated endpoints to the entire internet. The problem starts when frameworks work around that guardrail by echoing `req.headers.origin` dynamically—effectively reimplementing `*` with credentials enabled.

---

## Three Classic Origin Validation Bugs

During PortSwigger audits and real-world API reviews, CORS leaks almost always trace back to one of three flawed validation patterns:

1. **Blind `Origin` Reflection:** Copying the incoming `Origin` header directly into `Access-Control-Allow-Origin` alongside `Access-Control-Allow-Credentials: true`. Any malicious origin can `fetch(..., { credentials: "include" })` and read private account data.
2. **Broken Prefix, Suffix, or Regex Checks:** Testing `origin.endsWith("example.test")` matches `https://evilexample.test`; testing `origin.startsWith("https://example.test")` matches `https://example.test.attacker.test`; unescaped dots in `/https:\/\/app.example.test/` match `appXexample.test`.
3. **Trusting `Origin: null`:** Developers sometimes allow `"null"` for local `file://` testing. In a real browser, any attacker page can generate `Origin: null` using `<iframe sandbox="allow-scripts">` or `data:` URLs and read responses if the server returns `ACAO: null` with `ACAC: true`:

```http
GET /accountDetails HTTP/1.1
Host: lab.example.test
Origin: null
Cookie: session=redacted

HTTP/1.1 200 OK
Access-Control-Allow-Origin: null
Access-Control-Allow-Credentials: true
Content-Type: application/json

{"username":"suisei","apikey":"redacted-lab-token"}
```

---

## Reference Allowlist Middleware & `Vary: Origin` Hygiene

Safe CORS validation compares the incoming `Origin` string against an **exact `Set` of trusted `scheme://host[:port]` entries**—never substrings, never `null`, and never unanchored regexes. Just as importantly, always send `Vary: Origin` whenever responses differ by `Origin`, so shared CDNs never cache one origin's `ACAO` header and serve it to another caller:

```typescript
// Strict Set-based exact origin check — never regex-suffix or reflect `null`
const ALLOWED_ORIGINS = new Set<string>([
  'https://app.example.test',
  'https://admin.example.test',
]);

export function applyCorsHeaders(req: Request, headers: Headers): void {
  const origin = req.headers.get('Origin');
  headers.set('Vary', 'Origin');

  if (!origin || origin === 'null') {
    return;
  }

  let canonicalOrigin: string;
  try {
    canonicalOrigin = new URL(origin).origin;
  } catch {
    return;
  }

  if (origin === canonicalOrigin && ALLOWED_ORIGINS.has(canonicalOrigin)) {
    headers.set('Access-Control-Allow-Origin', canonicalOrigin);
    headers.set('Access-Control-Allow-Credentials', 'true');
    headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }
}
```

Notice the `origin === canonicalOrigin` check: it guarantees no trailing slashes, path fragments, or malformed port artifacts sneak past comparisons.

When handling non-simple requests (such as `Authorization` headers or `application/json` `POST` calls), browsers send a preflight `OPTIONS` request first. Respond to `OPTIONS` using the exact same allowlist check, include `Access-Control-Max-Age` (for example, `600` seconds) to reduce preflight round-trips, and never emit `Access-Control-Allow-Origin` on rejected origins. If an unauthenticated error handler runs before your CORS middleware, verify that `4xx`/`5xx` responses still emit `Vary: Origin` without accidentally reflecting `Origin` back to callers.

---

## Reproducible Verification with `curl` & Automated Tests

After deploying or patching an API gateway, verify allowed, spoofed, and `null` origins deterministically instead of clicking around manually:

```bash
# 1. Allowed origin -> should return ACAO + ACAC + Vary: Origin
curl -sI https://staging.example.test/api/me -H "Origin: https://app.example.test"

# 2. Subdomain/suffix spoof -> must NOT return ACAO
curl -sI https://staging.example.test/api/me -H "Origin: https://app.example.test.evil.test"

# 3. Sandboxed null origin -> must NOT return ACAO
curl -sI https://staging.example.test/api/me -H "Origin: null"
```

```python
import requests

ENDPOINT = "https://staging.example.test/api/me"
BAD_ORIGINS = [
    "null",
    "https://evil.test",
    "https://app.example.test.evil.test",
    "http://app.example.test",  # scheme downgrade check
]

for bad in BAD_ORIGINS:
    resp = requests.get(ENDPOINT, headers={"Origin": bad}, timeout=5)
    assert "Access-Control-Allow-Origin" not in resp.headers, f"Leaked ACAO for {bad}"
    assert resp.headers.get("Vary", "").lower().find("origin") != -1, "Missing Vary: Origin"
print("All negative CORS origin checks passed.")
```

- **Enforce exact `Set` membership** over canonical `scheme://host[:port]` strings.
- **Never allow `Origin: null`** on credentialed endpoints—use a local dev proxy instead of whitelisting `null`.
- **Always emit `Vary: Origin`** so CDN caches partition headers cleanly per caller origin.
- **Pair CORS hygiene with `SameSite` cookies** and CSRF tokens, since CORS only blocks cross-origin *reads*, not state-changing *writes*.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

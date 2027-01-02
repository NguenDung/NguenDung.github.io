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
readingTime: 6
---

Almost every developer migrating a cookie-authenticated web app to a separated frontend/API architecture runs into the exact same browser console error sooner or later:

`Access to fetch at 'https://api.example.test/me' from origin 'https://app.example.test' has been blocked by CORS policy: The value of the 'Access-Control-Allow-Origin' header in the response must not be the wildcard '*' when the request's credentials mode is 'include'.`

The Fetch specification blocks `*` alongside `Access-Control-Allow-Credentials: true` on purpose—it prevents a one-line header from handing every site on the internet read access to your users' authenticated JSON responses. Unfortunately, the quickest workaround people reach for in Express, FastAPI, or Nginx is echoing `req.headers.origin` straight back into `Access-Control-Allow-Origin`. That single shortcut quietly reconstructs wildcard credentialed access and tears down the browser's Same-Origin Policy (SOP).

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## What SOP and CORS Actually Enforce

Under the Same-Origin Policy, an origin is the exact tuple `(scheme, host, port)`. Two pages on `http://app.example.test` and `https://app.example.test` are cross-origin; so are `:3000` and `:8443`. Crucially, SOP is primarily a **read boundary**, not a universal request blocker. A third-party site can still trigger simple cross-origin `GET` or form `POST` requests (which is why Cross-Site Request Forgery exists), and the browser will happily attach cookies if `SameSite` permits it—SOP just stops the attacker's JavaScript from reading the HTTP response body.

Cross-Origin Resource Sharing (CORS) selectively punches a hole in that read boundary. For non-simple requests—such as anything sending `Content-Type: application/json`, custom `Authorization` headers, or `PUT`/`DELETE` methods—the browser inserts a preflight `OPTIONS` request carrying `Origin`, `Access-Control-Request-Method`, and `Access-Control-Request-Headers` before sending the actual call.

```text
[Malicious Origin: https://evil.test]
   │
   ├─► fetch("https://api.example.test/me", { credentials: "include" })
   │
   ▼
[Browser Network Stack] ──(1) Attaches Victim Cookies (if SameSite=None or Lax edge)──► [API / CDN]
   │                                                                                         │
   ◄─(2) Checks ACAO === caller Origin AND ACAC === "true" ◄─────────────────────────────────┘
   │
   ├─ Match?    ──► JS reads JSON (API keys, PII, CSRF tokens leaked)
   └─ No Match? ──► Network request STILL ran on server, but JS gets TypeError (response hidden)
```

That diagram highlights an underappreciated nuance: **CORS is not a substitute for CSRF protection**. Even when a server rejects an `Origin` and omits `Access-Control-Allow-Origin`, a simple `POST` or `GET` still hits the backend unless blocked by `SameSite` cookies, anti-CSRF tokens, or a mandatory preflight check (such as requiring `application/json` and rejecting `text/plain` or `application/x-www-form-urlencoded`).

---

## Four Subtle Ways Origin Allowlists Break

When reviewing PortSwigger CORS labs and production API gateways, broken policies rarely look obviously reckless. They usually fail in one of four specific ways:

1. **Blind `Origin` Reflection:** Copying `Origin` directly into `Access-Control-Allow-Origin` when `Access-Control-Allow-Credentials: true` is set. Any origin can call `fetch(..., { credentials: "include" })` and exfiltrate profile tokens or PII.
2. **Broken Substring, Prefix, or Regex Checks:** Checking `origin.endsWith("example.test")` matches `https://not-example.test`; checking `origin.startsWith("https://example.test")` matches `https://example.test.attacker.test`; forgetting to escape dots in `/^https:\/\/app\.example\.test$/` (written as `app.example.test`) lets `appXexample.test` slip through; forgetting the end anchor `$` allows `https://app.example.test:80@evil.test` or trailing hostname extensions.
3. **The `Origin: null` Exception:** Teams often whitelist `"null"` during local development so static `file://` HTML files can hit staging APIs. In production, the Fetch spec assigns `Origin: null` to opaque origins—including `<iframe sandbox="allow-scripts">` (without `allow-same-origin`), `data:text/html,...` URLs, and certain cross-origin `302` redirect chains. An attacker can embed a sandboxed iframe on any webpage and trigger a credentialed `fetch()` carrying `Origin: null`:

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

4. **Over-Trusting Wildcard Subdomains (`*.example.test`) & Missing `Vary: Origin`:** Whitelisting every subdomain exposes your core authenticated API to a single forgotten marketing microsite or stored XSS on `legacy-blog.example.test`. Worse, if an edge CDN caches a response containing `Access-Control-Allow-Origin: https://app.example.test` **without** `Vary: Origin`, a subsequent request from `https://evil.test`—or vice versa, poisoning the cache with `ACAO: https://evil.test`—can serve another tenant's CORS header straight out of the CDN cache.

Also watch out for internal services behind a VPN or localhost: even **without** `Access-Control-Allow-Credentials: true`, setting `Access-Control-Allow-Origin: *` on an unauthenticated internal network dashboard lets any public website a corporate user visits pivot through their browser and read internal responses.

---

## Reference Allowlist Middleware & Preflight Hygiene

Safe CORS enforcement validates the incoming `Origin` against an **exact `Set` of canonical `scheme://host[:port]` strings**, never trusts `"null"`, and emits `Vary: Origin` unconditionally—even on `4xx`, `5xx`, and denied requests—so shared proxies and CDNs partition cached headers accurately:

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
    headers.set('Access-Control-Max-Age', '600');
  }
}
```

Checking `origin === canonicalOrigin` catches subtle parser discrepancies—trailing slashes, path fragments, default-port anomalies (`https://app.example.test:443`), or embedded credentials (`https://user@app.example.test`). If your API exposes custom response headers such as `X-Request-Id` or `X-RateLimit-Remaining` to browser code, declare them explicitly via `Access-Control-Expose-Headers` rather than trying to wildcard `*` (note that `*` in `Access-Control-Expose-Headers` does not expose `Authorization` or work reliably with credentialed requests in all contexts).

One frequent middleware ordering bug: an authentication guard or rate limiter rejects a request early with `401` or `429` *before* the CORS middleware runs, or a separate framework error handler sets `ACAO: *` as a fallback. Always test error paths alongside `200 OK` responses, and make sure rejected origins receive **no** `Access-Control-Allow-Origin` header at all rather than an empty string or `"null"`.

---

## Auditing & Automated Verification (`curl`, `python3`, `rg`)

Before trusting a gateway config in staging, probe both positive and negative origins—including preflight `OPTIONS`, scheme downgrades, suffix spoofs, and `Origin: null`—directly from the terminal:

```bash
# 1. Allowed origin -> expect ACAO + ACAC + Vary: Origin
curl -sI https://staging.example.test/api/me -H "Origin: https://app.example.test"

# 2. Preflight OPTIONS probe with custom header
curl -sI -X OPTIONS https://staging.example.test/api/me \
  -H "Origin: https://app.example.test" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: Content-Type, Authorization"

# 3. Subdomain/suffix spoof & null origin -> must NOT emit ACAO
curl -sI https://staging.example.test/api/me -H "Origin: https://app.example.test.evil.test"
curl -sI https://staging.example.test/api/me -H "Origin: null"
```

You can also sweep source repositories quickly for dangerous reflection patterns (`cors({ origin: true })`, `res.setHeader('Access-Control-Allow-Origin', req.headers.origin)`, or Nginx `$http_origin` echo blocks):

```bash
rg -n "Access-Control-Allow-Origin.*(http_origin|req\.headers|request\.headers)|origin:\s*true" src/ nginx/
```

Pair that static check with an automated negative regression test in CI so nobody accidentally re-enables `origin: true` during a refactor:

```python
import requests

ENDPOINT = "https://staging.example.test/api/me"
BAD_ORIGINS = [
    "null",
    "https://evil.test",
    "https://app.example.test.evil.test",
    "https://notexample.test",
    "http://app.example.test",  # scheme downgrade check
]

for bad in BAD_ORIGINS:
    resp = requests.get(ENDPOINT, headers={"Origin": bad}, timeout=5)
    assert "Access-Control-Allow-Origin" not in resp.headers, f"Leaked ACAO for {bad}"
    vary_tokens = [v.strip().lower() for v in resp.headers.get("Vary", "").split(",")]
    assert "origin" in vary_tokens, f"Missing Vary: Origin on response for {bad}"
print("All negative CORS origin checks passed.")
```

---

## Production Hardening & Detection Notes

- **Use a local dev proxy instead of weakening staging/prod CORS:** Vite, Next.js rewrites, or `nginx` local proxying remove any excuse to allow `http://localhost:*` or `Origin: null` in deployed environments.
- **Pair CORS with `SameSite=Lax`/`Strict` and CSRF defenses:** Remember that CORS governs cross-origin *reads*, whereas `SameSite` cookies, custom JSON `Content-Type` enforcement, and anti-CSRF tokens stop cross-origin *writes*.
- **Monitor unexpected `Origin` headers at the edge:** Log and alert on bursts of credentialed requests carrying unapproved `Origin` values (especially `Origin: null` or typo-squatted lookalikes hitting `/api/me`, `/token`, or `/oauth/*`), as they often signal active recon or a live third-party exploit page probing your users' sessions.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

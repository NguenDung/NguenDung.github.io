---
title: "PortSwigger — CORS Misconfiguration: Why Trusting Origin: null Is Unsafe"
description: "Avoiding null origin allowlists and wildcard credential combinations — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-11-01"
slug: "portswigger-cors-trusted-null-origin-pitfall"
category: "Web"
series: "portswigger"
seriesOrder: 17
difficulty: "Beginner"
tags: ["portswigger", "web", "http", "api-security"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 6
---

During local API testing, a developer opens an HTML test harness directly from disk (`file:///tmp/probe.html`) or inside an isolated preview iframe, hits a CORS error in the browser console, and adds `"null"` to the server's allowed-origins list so the error goes away. Months later, that shortcut is still sitting in production. What looks like a harmless convenience flag is actually one of the easiest ways to expose authenticated JSON endpoints to any third-party webpage on the internet, as demonstrated in PortSwigger's CORS security labs.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## Opaque Origins in the Fetch and HTML Specifications

Under the HTML Living Standard, an origin is normally a tuple of `(scheme, host, port)`—for example, `("https", "app.example.internal", 443)`. When a browsing context must be isolated so it shares same-origin privileges with nothing else, the browser assigns it an **opaque origin** instead. Whenever the Fetch layer serializes an opaque origin into the HTTP `Origin` request header, it emits the literal four-character ASCII string `"null"`.

Browsers emit `Origin: null` in several everyday situations:

- **Sandboxed documents:** An `<iframe>` with `sandbox="allow-scripts"` (and *without* `allow-same-origin`) executes JavaScript inside a freshly minted opaque origin, even if the HTML came from an inline `srcdoc` attribute.
- **Cross-origin HTTP redirects:** Following a `302` or `307` redirect across origins during a credentialed or CORS-enabled request causes browsers to replace the original `Origin` header with `null` so the destination does not learn the exact source domain.
- **Non-network schemes:** Documents loaded from `file://`, `data:`, or certain `blob:` contexts carry opaque origins depending on browser policy.

Because any external webpage can embed a sandboxed `<iframe>` and run `fetch()` inside it, trusting `Origin: null` grants every site on the internet the ability to mint an allowed `Origin` header on demand.

```text
  Attacker Site (https://evil.example)
    └── <iframe sandbox="allow-scripts" srcdoc="...">
          │  Opaque origin serialized as: Origin: null
          ▼
    GET /accountDetails (Origin: null, Cookie: session=...)
          │
          ▼
    Vulnerable API echoes:
      Access-Control-Allow-Origin: null
      Access-Control-Allow-Credentials: true
          │
          ▼
    Sandboxed script reads response JSON -> window.parent.postMessage(...)
```

---

## Why Dynamic Reflection and Missing `Vary` Headers Compound the Bug

The Fetch standard explicitly forbids browsers from accepting `Access-Control-Allow-Origin: *` alongside `Access-Control-Allow-Credentials: true`. When teams run into that restriction while trying to support multiple frontend domains, they often write middleware that reflects the request's `Origin` header back after a quick allowlist or suffix check—and `"null"` frequently sneaks into that list.

In an authorized lab environment, a single `curl` request reveals whether the endpoint trusts opaque origins:

```http
GET /accountDetails HTTP/1.1
Host: lab-app.internal
Origin: null
Cookie: session=lab_demo_token_8a9f2c

HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
Access-Control-Allow-Origin: null
Access-Control-Allow-Credentials: true
Vary: Origin

{"username":"wiener","apiKey":"demo_key_redacted_1234"}
```

Two details matter here beyond the `null` reflection itself:

- **Cache poisoning via missing `Vary: Origin`:** If an API omits `Vary: Origin` (or a CDN ignores it on `200` JSON responses), a single probe carrying `Origin: null` can poison a shared edge cache so subsequent requests from normal origins receive `Access-Control-Allow-Origin: null`—or worse, a legitimate origin's response gets cached and replayed with another caller's headers.
- **Suffix and regex pitfalls:** Checking `origin.endsWith("example.internal")` accepts `https://evil-example.internal`, while an unanchored regex like `^https://app\.example\.internal` accepts `https://app.example.internal.attacker.test`.

---

## Reproducing the Sandboxed Iframe Flow and `SameSite` Nuances

In an authorized browser test, embedding a `sandbox="allow-scripts"` iframe shows why `Origin: null` is trivial for any webpage to trigger. Inside the sandboxed document, `fetch(..., { credentials: 'include' })` reads the response and forwards it out to the parent frame via `postMessage`:

```html
<!-- Lab verification snippet illustrating opaque-origin behavior -->
<iframe
  sandbox="allow-scripts"
  srcdoc="
    <script>
      fetch('https://lab-app.internal/accountDetails', {
        credentials: 'include'
      })
        .then(r => r.json())
        .then(data => parent.postMessage({ keys: Object.keys(data) }, '*'))
        .catch(err => console.log('Blocked as expected:', err));
    </script>
  ">
</iframe>
```

One nuance that frequently confuses engineers during triage is cookie `SameSite` behavior alongside CORS preflights. Modern Chromium, Firefox, and Safari default cookies without an explicit `SameSite` attribute to `SameSite=Lax`, which withholds cookies on cross-site `fetch()` requests from third-party frames. That default masks vulnerable CORS configurations in quick browser tests—until you check environments where cookies *are* sent:

1. Cross-domain SaaS deployments or embedded widgets that explicitly issue `SameSite=None; Secure` session cookies.
2. Same-site subdomains (`evil-ugc.example.internal` targeting `api.example.internal`), because cookies are scoped by **eTLD+1 site**, not by exact origin! A `SameSite=Lax` or `Strict` cookie still travels between sibling subdomains.
3. Custom mobile WebViews or legacy API clients that do not enforce `Lax`-by-default.

Similarly, do not rely on a preflight `OPTIONS` check to block `Origin: null`. Under the Fetch specification, simple `GET` requests without custom headers (like `Authorization` or `X-Requested-With`) skip the preflight `OPTIONS` request altogether and go straight to the server. Even for state-changing `POST` endpoints, an attacker can send `Content-Type: text/plain` or `application/x-www-form-urlencoded` without triggering a preflight—meaning if the server trusts `Origin: null`, the sandboxed iframe reads the response directly.

---

## Strict Origin Canonicalization in Express

Rather than writing string comparisons or regexes against the raw `Origin` header, parse it with the standard WHATWG `new URL()` constructor, reject `"null"` and credentials-bearing URLs (`username`/`password`), and compare the canonical `protocol + host` against a static `Set`:

```javascript
// Express middleware enforcing exact scheme + host + port origin matching
const ALLOWED_ORIGINS = new Set([
  'https://app.example.internal',
  'https://admin.example.internal',
]);

export function strictCorsMiddleware(req, res, next) {
  const rawOrigin = req.get('Origin');
  res.setHeader('Vary', 'Origin');

  // Explicitly reject opaque origins ("null") and missing Origin headers
  if (!rawOrigin || rawOrigin === 'null') {
    return next();
  }

  let parsed;
  try {
    parsed = new URL(rawOrigin);
  } catch {
    return next();
  }

  // Reject userinfo tricks or unexpected paths/queries inside Origin
  if (parsed.username || parsed.password || parsed.pathname !== '/') {
    return next();
  }

  const canonical = `${parsed.protocol}//${parsed.host}`;
  const isAllowed = ALLOWED_ORIGINS.has(canonical);

  if (isAllowed) {
    res.setHeader('Access-Control-Allow-Origin', canonical);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '600');
  }

  if (req.method === 'OPTIONS') {
    return res.sendStatus(isAllowed ? 204 : 403);
  }
  return next();
}
```

For local development, run a lightweight HTTPS reverse proxy or Vite/Caddy dev server on `https://localhost:5173` and add that origin only in your non-production environment configuration—never `"null"`.

---

## CI Verification & Defensive Hardening

Wire a lightweight shell regression test into CI so nobody reintroduces `"null"`, HTTP scheme downgrades, or lookalike suffixes in future refactors:

```bash
# Expected: no Access-Control-Allow-Origin header for null, lookalike, or plain HTTP origins
for test_origin in "null" "https://app.example.internal.evil.test" "http://app.example.internal"; do
  echo "=== Testing Origin: $test_origin ==="
  curl -s -D - -o /dev/null -H "Origin: $test_origin" https://app.example.internal/accountDetails \
    | grep -iE "^(HTTP/|access-control-|vary:)"
done
```

```text
=== Testing Origin: null ===
HTTP/2 401
vary: Origin
=== Testing Origin: https://app.example.internal.evil.test ===
HTTP/2 401
vary: Origin
=== Testing Origin: http://app.example.internal ===
HTTP/2 401
vary: Origin
```

In production, pair strict origin validation with three complementary controls:
- **Never cache authenticated CORS responses publicly:** Set `Cache-Control: private, no-store` alongside `Vary: Origin` on any endpoint returning user data.
- **Prefer explicit `Authorization` headers over ambient cookies:** Bearer tokens or short-lived OAuth tokens attached manually by the frontend are immune to ambient cookie attachment from sandboxed frames.
- **Alert on `Origin: null` bursts in WAF/edge logs:** Legitimate modern browser traffic rarely issues credentialed `Origin: null` API calls; repeated probes carrying `Origin: null` against authenticated routes are a reliable signal of active CORS reconnaissance.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/crypto/sui.gif)

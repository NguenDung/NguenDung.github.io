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
readingTime: 4
---

Halloo — **SuiiKawaii** here! ✨ Today we are dissecting a classic browser trust trap from the PortSwigger Web Security Academy: **CORS policies that whitelist `Origin: null`**. Many teams add `null` during local file testing and forget that attackers can force a browser to emit `Origin: null` from any arbitrary site on the internet.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## Why Browsers Actually Emit `Origin: null`

Under the Fetch and HTML specifications, `null` does not mean "missing origin" or "trusted local developer". Instead, it represents an **opaque origin** assigned whenever a browsing context must not share same-origin privileges with any real scheme-host-port tuple.

Browsers serialize an opaque origin as `Origin: null` in several everyday situations:

- **Sandboxed documents:** An `<iframe>` with `sandbox="allow-scripts"` (and *without* `allow-same-origin`) executes JavaScript inside a unique opaque origin, even when loaded via `srcdoc`.
- **Cross-origin redirects:** Following a `302` or `307` redirect across origins on credentialed or CORS-enabled requests causes browsers to downgrade the `Origin` header to `null` to avoid leaking the original source.
- **Non-network schemes:** Pages opened from `file://` or `data:` URLs frequently carry opaque origins depending on browser policy.

Because any external webpage can embed a sandboxed `<iframe>`, treating `Origin: null` as safe effectively turns an authenticated API endpoint into a public data source for third-party scripts.

---

## Anatomy of the Credentialed Reflection Bug

The Fetch standard explicitly forbids combining `Access-Control-Allow-Origin: *` with `Access-Control-Allow-Credentials: true`. When developers hit that browser error while trying to support multiple frontend subdomains, a common anti-pattern emerges: dynamically echoing the incoming `Origin` header or checking it against an overly permissive list that happens to include `"null"`.

In a lab environment, you can verify whether an authenticated endpoint trusts opaque origins using a single `curl` probe:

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

Seeing `Access-Control-Allow-Origin: null` paired with `Access-Control-Allow-Credentials: true` confirms the flaw. Notice `Vary: Origin` is also critical: without it, an intermediate CDN or shared proxy might cache the `Access-Control-Allow-Origin: null` response and serve it to normal origins, or vice versa.

---

## How Sandboxed Iframes Trigger the Misconfiguration

In an authorized browser test, a harmless HTML verification page demonstrates why `null` is controllable by any origin. Placing `fetch(..., { credentials: 'include' })` inside a `sandbox="allow-scripts"` frame forces the browser to attach `Origin: null` automatically:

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
        .then(data => console.log('Lab CORS check status: readable', Object.keys(data)))
        .catch(err => console.log('Blocked as expected:', err));
    </script>
  ">
</iframe>
```

One nuance worth checking during audits is cookie `SameSite` policy. Modern browsers default cookies without an explicit `SameSite` attribute to `SameSite=Lax`, which withholds session cookies on cross-site `fetch()` calls from third-party contexts. However, APIs deployed across separate domains that explicitly set `SameSite=None; Secure`—or legacy setups without `SameSite`—will still attach the cookie, leaving the CORS header as the sole boundary protecting the response body.

---

## Implementing a Strict Origin Allowlist

Never use substring matching (`origin.endsWith("example.com")`), unanchored regular expressions (`^https://example\.com`), or `"null"` entries in your CORS configuration. Parse the incoming `Origin` with a standard URL parser, verify the exact scheme, hostname, and port against a static allowlist, and omit CORS headers completely when the origin is absent or unrecognized.

```javascript
// Express middleware enforcing exact scheme + host + port origin matching
const ALLOWED_ORIGINS = new Set([
  'https://app.example.internal',
  'https://admin.example.internal',
]);

export function strictCorsMiddleware(req, res, next) {
  const rawOrigin = req.get('Origin');
  res.setHeader('Vary', 'Origin');

  // Explicitly reject opaque origins ("null") and malformed strings
  if (!rawOrigin || rawOrigin === 'null') {
    return next();
  }

  let parsed;
  try {
    parsed = new URL(rawOrigin);
  } catch {
    return next();
  }

  // Reconstruct canonical origin to avoid trailing slashes or path tricks
  const canonical = `${parsed.protocol}//${parsed.host}`;
  if (ALLOWED_ORIGINS.has(canonical)) {
    res.setHeader('Access-Control-Allow-Origin', canonical);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }

  if (req.method === 'OPTIONS') {
    return res.sendStatus(ALLOWED_ORIGINS.has(canonical) ? 204 : 403);
  }
  return next();
}
```

Once deployed, wire a lightweight regression check into CI so nobody reintroduces `"null"` or permissive regexes later:

```bash
# Expected: no Access-Control-Allow-Origin header for null or lookalike origins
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

---

## Defensive Takeaways

- **Treat `Origin: null` as untrusted:** Never include `"null"` in production CORS allowlists; use a local reverse proxy on `https://localhost` for development instead.
- **Canonicalize before comparing:** Parse `Origin` with `new URL()` and compare `protocol + host` against an exact `Set`.
- **Always send `Vary: Origin`:** Prevent CDNs and browser caches from serving credentialed CORS headers across mismatched origins.
- **Pair with cookie and token hygiene:** Use `SameSite=Lax` or `Strict` cookies where feasible, and keep sensitive APIs protected with `Authorization` bearer headers rather than ambient cookies alone.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)

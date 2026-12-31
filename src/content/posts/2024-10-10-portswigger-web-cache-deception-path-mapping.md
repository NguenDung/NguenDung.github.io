---
title: "PortSwigger — Web Cache Deception: Aligning Origin & CDN Path Normalization"
description: "Ensuring CDN rules honor Cache-Control: private rather than static file suffixes — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-12-13"
slug: "portswigger-web-cache-deception-path-mapping"
category: "Web"
series: "portswigger"
seriesOrder: 22
difficulty: "Intermediate"
tags: ["portswigger", "web", "cache-poisoning", "http"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 5
---

Yahallo — **SuiiKawaii** here! 💙✨ Ever seen a CDN happily serve someone's private account dashboard just because a URL ended in `.css`? That's **Web Cache Deception**, and unlike cache poisoning (which injects bad content for others), cache deception tricks a shared cache into storing *an authenticated victim's sensitive response* under a public key. Let's dissect the path-mapping mismatch behind it and align your origin and CDN cleanly.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## How Path Confusion Turns Dynamic Responses into Public Assets

Web Cache Deception requires two conditions to line up across two separate layers:

1. **The origin framework resolves a mutated path to a dynamic, authenticated handler.** Classic examples include frameworks that ignore unmapped trailing segments (`/my-account/avatar.png` routing to `/my-account`), treat semicolons as matrix parameters (`/my-account;x.css`), or decode `%2f` / `%3b` differently from the edge proxy.
2. **The CDN decides cacheability by URL pattern instead of response headers.** Default "cache static extensions" rules (`*.css`, `*.js`, `*.png`, `/assets/*`) frequently override missing or weak `Cache-Control` headers—or worse, ignore `Cache-Control: private` when aggressive edge-cache rules are enabled.

If an authenticated user visits a crafted link pointing to `/api/me%2f..%2fstyles.css` or `/api/me;v=1.js`, the origin returns personalized JSON or HTML (`200 OK`), while the CDN keys the object on the static-looking path and serves it to unauthenticated callers on the next request.

---

## Tracing the Desync Across Edge and Origin

Look at how a subtle delimiter and normalization discrepancy plays out between an edge cache and a backend router (such as Spring Boot, Express, or Ruby on Rails):

```http
GET /account/profile;static.css HTTP/2
Host: portal.example.internal
Cookie: session=eyJhbGciOi...victim_session...

HTTP/2 200 OK
Content-Type: text/html; charset=utf-8
X-Cache: MISS
Cache-Control: max-age=0

<!doctype html><html><body>Email: suisei@example.internal | API Key: sk_live_...</body></html>
```

Here is what went wrong in those 10 lines:
- The **origin** saw `;static.css` as a matrix parameter on the `/account/profile` segment, stripped it during route matching, and rendered the authenticated profile page.
- Because the origin only emitted `Cache-Control: max-age=0` (or omitted `Cache-Control` altogether), the **CDN's extension rule** (`\.(css|js|png)$`) kicked in, cached the `200 OK` body at the edge, and returned `X-Cache: HIT` when an unauthenticated browser subsequently requested `/account/profile;static.css` without any `Cookie` header.

Path normalization mismatches (`/%2e%2e/`, backslash `\` vs `/`, or encoded question marks `%3f`) trigger the exact same failure when the CDN normalizes dot-segments differently than the origin.

---

## Fixing the Contract: Cache-Control Semantics and Canonical Routing

Durable remediation requires fixing **both** sides of the boundary: the origin must refuse arbitrary path suffixes and emit explicit non-cacheable headers, and the CDN must never cache responses purely on filename extensions.

First, lock down your origin's response headers and strict route matching (shown here in an **Nginx + FastAPI** edge/origin pair):

```nginx
# /etc/nginx/conf.d/cache-policy.conf
proxy_cache_path /var/cache/nginx levels=1:2 keys_zone=STATIC:10m inactive=60m;

server {
    listen 443 ssl http2;
    server_name portal.example.internal;

    # Only cache explicitly designated static prefix, NEVER by file extension alone
    location /assets/ {
        proxy_pass http://origin_app;
        proxy_cache STATIC;
        proxy_cache_valid 200 1h;
        # Refuse to cache if origin marks private/no-store or sets cookies
        proxy_ignore_headers X-Accel-Expires;
        add_header X-Cache-Status $upstream_cache_status;
    }

    # Dynamic/authenticated routes never enter the shared proxy cache
    location / {
        proxy_pass http://origin_app;
        proxy_no_cache 1;
        proxy_cache_bypass 1;
        add_header X-Cache-Status "BYPASS";
    }
}
```

Second, in your application middleware, emit `Cache-Control: no-store, private` on every authenticated or dynamic response, and reject requests containing encoded path delimiters (`%2f`, `%5c`, `;` matrix syntax if unused) before routing:

```python
from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse

app = FastAPI()

@app.middleware("http")
async def enforce_cache_and_path_hygiene(request: Request, call_next):
    raw_path = request.scope.get("raw_path", b"").decode("latin-1").lower()
    if any(tok in raw_path for tok in ("%2f", "%5c", "%3f", ";")):
        return JSONResponse({"error": "Malformed path delimiter"}, status_code=400)

    response: Response = await call_next(request)
    if not request.url.path.startswith("/assets/"):
        response.headers["Cache-Control"] = "no-store, private"
        response.headers["Pragma"] = "no-cache"
    return response
```

Notice the critical detail: checking `raw_path` catches `%2f` and `;` *before* the ASGI server or framework normalizes the URL, eliminating parser discrepancies between the CDN and the Python router.

---

## Lab Verification & Cache-Header Telemetry

After deploying edge and origin changes to staging, verify with `curl` that static-looking mutations on authenticated routes return `400`/`404` and never yield `X-Cache: HIT` for unauthenticated callers:

```bash
# 1. Authenticated probe with static suffix & delimiter variants
for suffix in "/nonexistent.css" ";style.js" "%2f..%2flogo.png" "%3fv=1.css"; do
  echo "=== Probe: /account/profile${suffix} ==="
  curl -s -o /dev/null -D - "https://staging.example.internal/account/profile${suffix}" \
    -H "Cookie: session=staging_user_token" \
    | grep -iE "^(HTTP/|cache-control:|x-cache)"
done
```

Healthy output confirms dynamic/mutated paths are either rejected at the edge or marked non-cacheable and bypassed:

```text
=== Probe: /account/profile/nonexistent.css ===
HTTP/2 404
cache-control: no-store, private
x-cache-status: BYPASS
=== Probe: /account/profile;style.js ===
HTTP/2 400
cache-control: no-store, private
x-cache-status: BYPASS
=== Probe: /account/profile%2f..%2flogo.png ===
HTTP/2 400
cache-control: no-store, private
x-cache-status: BYPASS
=== Probe: /account/profile%3fv=1.css ===
HTTP/2 400
cache-control: no-store, private
x-cache-status: BYPASS
```

---

## CDN & Origin Alignment Checklist

- **Honor `Cache-Control` over file extensions:** Configure Cloudflare, CloudFront, Fastly, or Varnish to respect `Cache-Control: no-store` / `private` and never force-cache `*.css`/`*.js` outside dedicated `/assets/` or `static.` origins.
- **Require exact route matches:** Return `404 Not Found` on unmapped trailing path segments rather than falling back to the parent controller.
- **Align URL normalization:** Normalize dot-segments and reject `%2f`, `%5c`, `;`, and `%3f` consistently at the edge before cache-key calculation.
- **Suppress caching on `Set-Cookie` or `Authorization`:** Never store responses whose requests carried `Cookie` or `Authorization` headers unless they serve strictly public, unpersonalized static files.

---

## Thanks for reading!

Keep your cache keys honest and your dynamic routes private — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)

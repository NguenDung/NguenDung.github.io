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
readingTime: 6
---

Flip through a CDN analytics dashboard after someone enables a blanket "cache all static file extensions" rule and you might spot an odd entry sitting at `X-Cache: HIT`: `/account/profile;static.css`, returning `text/html` with a 1-hour edge TTL. That is **Web Cache Deception** in the wild. Unlike cache poisoning—where an attacker forces bad content into a shared cache for other visitors—cache deception tricks the edge into storing *an authenticated victim's private response* under a cacheable URL so the attacker can fetch it unauthenticated a second later.

![Suisei Intro](/assets/images/wsl/hi.gif)

---

## Where Cache Keys and Route Matchers Drift Apart

Web Cache Deception happens only when two layers make opposite assumptions about the same URL path:

```text
Victim (Cookie: sess=...) ──▶ GET /account/profile;v=1.css
                                 │
                   ┌─────────────▼─────────────┐
                   │   CDN / Edge Cache        │  sees ".css" suffix -> cacheable!
                   └─────────────┬─────────────┘  cache key = /account/profile;v=1.css
                                 │ (MISS -> forwards upstream)
                   ┌─────────────▼─────────────┐
                   │   Origin App Router       │  strips ";v=1.css" matrix param
                   └─────────────┬─────────────┘  routes to /account/profile -> 200 HTML
                                 │
Attacker (no Cookie) ────▶ GET /account/profile;v=1.css ──▶ CDN returns HIT (Victim HTML)!
```

Several framework and proxy behaviors create this routing gap:

- **Unmapped trailing path segments:** Some REST frameworks and legacy MVC routers fall back to the nearest matching parent controller when extra path segments appear (`/my-account/avatar.png` silently executes `/my-account`).
- **Matrix parameters (`;`):** Java servlet containers (Tomcat, Jetty) and Spring setups with `removeSemicolonContent` enabled treat `;` as a path-segment parameter delimiter, stripping `;anything.css` before route matching while the CDN treats `;anything.css` as the filename extension.
- **Encoded delimiters and dot-segments (`%2f`, `%5c`, `%3f`):** If the CDN computes its cache key on `/static/%2e%2e/account/profile` (or treats `/account/profile%2f..%2fstyle.css` as ending in `.css`) while the origin decodes `%2f` or normalizes `..` before routing, the two layers disagree on which resource was requested.
- **Normalization order mismatches:** Even when both layers support dot-segments, *order of operations* matters. If a CDN checks its static prefix rule (`/assets/*`) *before* collapsing `/assets/../account/profile`, or converts Windows backslashes `\` differently from POSIX `/`, an authenticated route slips directly under a static cache policy.
- **Extension-first CDN overrides:** Default rules matching `\.(css|js|png|svg|woff2)$` frequently ignore missing `Cache-Control` headers—or override `Cache-Control: private` when "Edge Cache TTL" or "Cache Everything" modes are turned on carelessly.

---

## Reading the Wire: How a 10-Line Response Leaks a Session

Look at the exact headers exchanged when a Spring or servlet-style origin serves an authenticated page behind an aggressive edge cache:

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

Two small misconfigurations combined here:
1. The origin stripped `;static.css` during path dispatch and rendered the victim's profile, emitting `Cache-Control: max-age=0` instead of `no-store, private`. On many CDNs, `max-age=0` without `no-store` or `private` still allows the edge rule's minimum static TTL to take precedence.
2. Notice `Vary: Cookie` is often proposed as a quick fix, yet relying on `Vary: Cookie` on user-facing routes is a trap: it fragments the cache with per-user keys, leaves responses exposed if an unauthenticated request populates or reuses a key when the CDN strips unrecognized `Vary` directives, and fails completely whenever a static-extension rule ignores `Vary` altogether.

---

## Locking Down the Origin-to-CDN Contract

Fixing this cleanly requires tightening both sides of the boundary: the CDN must cache only by explicit path prefix plus origin consent, and the origin must reject non-canonical path delimiters before routing.

In **Cloudflare, CloudFront, or Fastly**, check your cache rules carefully before touching origin code:
- **Never combine "Cache Everything" with a wildcard extension match** on an authenticated hostname. Restrict edge caching to an immutable build-hashed prefix (`/assets/*` or a separate `static.` domain that never receives session cookies).
- **Respect origin directives:** Ensure the CDN policy honors `Cache-Control: private`, `no-store`, and `no-cache`, and disables caching automatically whenever `Set-Cookie` appears on the upstream response.
- **Strip or bypass on auth headers:** Configure dynamic route policies to bypass the shared cache whenever `Cookie` or `Authorization` is present—and make sure static `/assets/` routes do not depend on user cookies.

In **Nginx** acting as an edge cache in front of a Python or Node origin, refuse to cache anything outside `/assets/`, and ensure `proxy_no_cache` / `proxy_cache_bypass` keep authenticated routes completely out of the shared store:

```nginx
# /etc/nginx/conf.d/cache-policy.conf
proxy_cache_path /var/cache/nginx levels=1:2 keys_zone=STATIC:10m inactive=60m;

server {
    listen 443 ssl http2;
    server_name portal.example.internal;

    # Reject dot-segments and backslashes consistently before upstream routing
    merge_slashes on;

    # Only cache explicitly designated static prefix, NEVER by file extension alone
    location /assets/ {
        proxy_pass http://origin_app;
        proxy_cache STATIC;
        proxy_cache_valid 200 1h;
        # Refuse to ignore Cache-Control: private / no-store or Set-Cookie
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

On the origin side, inspect the raw undecoded path (`raw_path` in ASGI) before framework normalization runs, reject encoded delimiters (`%2f`, `%5c`, `%3f`, `;`) with `400`, and stamp `Cache-Control: no-store, private` on every non-asset response:

```python
from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse

app = FastAPI()

@app.middleware("http")
async def enforce_cache_and_path_hygiene(request: Request, call_next):
    raw_path = request.scope.get("raw_path", b"").decode("latin-1").lower()
    if any(tok in raw_path for tok in ("%2f", "%5c", "%3f", "%23", ";")):
        return JSONResponse({"error": "Malformed path delimiter"}, status_code=400)

    response: Response = await call_next(request)
    if not request.url.path.startswith("/assets/"):
        response.headers["Cache-Control"] = "no-store, private"
        response.headers["Pragma"] = "no-cache"
    return response
```

Checking `raw_path` matters because Uvicorn/Starlette already unquote `%2f` or normalize path segments before endpoint handlers execute; catching encoded delimiters at the ASGI scope boundary guarantees the origin never silently interprets a path differently than the edge proxy. In Spring Boot deployments, similarly keep `UrlPathHelper.setRemoveSemicolonContent(true)` disabled unless matrix variables are explicitly required, and verify `PathMatchConfigurer` does not allow suffix pattern matching.

---

## Probing Delimiter Normalization and Cache Headers in Staging

One important detail when testing with `curl`: by default, `curl` collapses `/../` dot-segments locally on the client before opening the TCP socket, which silently hides normalization bugs. Always pass `--path-as-is` during cache deception checks:

```bash
# Probe static suffixes, matrix delimiters, and raw dot-segments against staging
for suffix in "/nonexistent.css" ";style.js" "%2f..%2flogo.png" "/..%2flogo.png" "%3fv=1.css"; do
  echo "=== Probe: /account/profile${suffix} ==="
  curl --path-as-is -s -o /dev/null -D - \
    "https://staging.example.internal/account/profile${suffix}" \
    -H "Cookie: session=staging_user_token" \
    | grep -iE "^(HTTP/|content-type:|cache-control:|x-cache)"
done
```

Expected staging output confirms every probe either fails closed (`400`/`404`) or bypasses the cache with explicit `no-store, private`:

```text
=== Probe: /account/profile/nonexistent.css ===
HTTP/2 404
content-type: application/json
cache-control: no-store, private
x-cache-status: BYPASS
=== Probe: /account/profile;style.js ===
HTTP/2 400
content-type: application/json
cache-control: no-store, private
x-cache-status: BYPASS
=== Probe: /account/profile%2f..%2flogo.png ===
HTTP/2 400
content-type: application/json
cache-control: no-store, private
x-cache-status: BYPASS
=== Probe: /account/profile/..%2flogo.png ===
HTTP/2 400
content-type: application/json
cache-control: no-store, private
x-cache-status: BYPASS
=== Probe: /account/profile%3fv=1.css ===
HTTP/2 400
content-type: application/json
cache-control: no-store, private
x-cache-status: BYPASS
```

---

## Detection and CDN Policy Hygiene

- **Audit CDN extension rules:** Remove global `*.css`/`*.js`/`*.png` caching rules on your primary application hostname; serve truly static bundles from a dedicated `static.` origin or strict `/assets/` path prefix.
- **Honor origin privacy headers:** Ensure Cloudflare, CloudFront, Fastly, or Varnish configs never override `Cache-Control: private` or `no-store`, and never cache responses whose requests included `Cookie` or `Authorization` on dynamic hostnames.
- **Hunt MIME-vs-extension anomalies in edge logs:** A `200 OK` cache `HIT` whose URL ends in `.css`, `.js`, or `.png` while the upstream `Content-Type` is `text/html` or `application/json` is a high-signal indicator of either cache deception or misrouted error pages. Alert on those mismatches automatically in your SIEM—for example, scanning JSON edge logs with `jq` for `.CacheCacheStatus == "hit"` paired with `text/html` responses on non-HTML suffixes, or URLs containing `;` or `%2e%2e`.
- **Purge the edge cache after patching:** Fixing an origin router does not evict victim responses that were already stored at the CDN edge before the deploy. Pair every path-normalization fix with an immediate wildcard cache purge on affected dynamic prefixes.

---

## Thanks for reading!

Keep your cache keys honest and your dynamic routes private — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)

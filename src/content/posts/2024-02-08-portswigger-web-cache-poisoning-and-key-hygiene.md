---
title: "PortSwigger Academy — Web Cache Poisoning & Unkeyed Header Hygiene"
description: "Preventing shared CDN caches from serving corrupted responses by auditing unkeyed headers (X-Forwarded-Host, X-Original-URL) and Vary rules."
pubDate: "2024-03-22"
slug: "portswigger-web-cache-poisoning-and-key-hygiene"
category: "Web"
series: "portswigger"
seriesOrder: 10
difficulty: "Advanced"
tags: ["portswigger", "web", "cache-poisoning", "http", "burp-suite", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Every shared web cache balances a simple trade-off: to achieve high hit rates, the CDN compresses each incoming HTTP request down into a compact **cache key**—usually scheme, method, `Host`, path, and a stripped query string. Meanwhile, the origin application behind that CDN still parses dozens of ambient headers, cookies, and query delimiters that never made it into the cache key. Whenever an unkeyed input changes the content of a cacheable response, a single crafted cache-miss turns a normal shared cache into a persistent delivery mechanism for every subsequent visitor.

![Suisei Intro](/assets/images/wsl/hi.gif)

---

## How Cache Keys Diverge from Origin Inputs

A reverse-proxy cache or CDN looks up stored responses strictly by its key. Two requests with identical cache keys hit the same cached entry, even if their unkeyed headers differ completely:

```text
  Request ──▶ [CDN / Edge Cache]
                ├─ Keyed:   GET + https + app.example.test + /?cb=48291
                └─ Unkeyed: X-Forwarded-Host, X-Original-URL, Cookie, GET Body, ";param"
                                  │
                        (On X-Cache: miss)
                                  ▼
                         [Origin Framework] ──▶ Reads unkeyed X-Forwarded-Host!
                                                Renders <script src="https://evil.test/app.js">
                                  │
                                  ▼
                       Stored under GET https://app.example.test/?cb=48291
                       Served as X-Cache: hit to all clean users until TTL expires!
```

During authorized testing, notice why we always isolate probes with a unique cache-buster parameter (`?cb=48291`) or header before touching shared routes:

```http
GET /?cb=48291 HTTP/1.1
Host: app.example.test
X-Forwarded-Host: cdn.attacker.test

HTTP/1.1 200 OK
Cache-Control: max-age=300
X-Cache: miss

<script src="https://cdn.attacker.test/static/telemetry.js"></script>
```

Confirming a poisoning vector requires two steps: first verifying the origin reflects the unkeyed input on `X-Cache: miss`, and second sending a completely clean request to `/?cb=48291` *without* `X-Forwarded-Host` to verify the poisoned body returns with `X-Cache: hit`.

---

## Unkeyed Headers, Parameter Cloaking, and Fat `GET` Edge Cases

Unkeyed forwarding headers are only the easiest entry point. PortSwigger's advanced labs expose several parser disagreements between the edge cache and the origin framework:

1. **Forwarding & routing headers:** `X-Forwarded-Host` and `X-Host` often override `<script>`, `<link rel="canonical">`, or OAuth callback base URLs. `X-Forwarded-Scheme: http` or `X-Forwarded-Proto: http` can poison an `HTTPS` slot with a `301` redirect back to `https://`—causing an infinite redirect loop Denial of Service for all users. Likewise, `X-Original-URL` or `X-Rewrite-URL` (supported by frameworks like Symfony or older IIS/Zend stacks) can force the origin to execute `/admin` while the cache files the response under `/`.
2. **Parameter cloaking:** Many CDNs strip tracking parameters (`utm_source`, `utm_content`, `fbclid`) before computing the cache key. If the CDN parses query parameters strictly on `&` while a Ruby/Rack, Express, or custom router also splits on `;`, sending `GET /?utm_content=1;callback=alert(1)` causes the CDN to strip `utm_content=1;callback=alert(1)` from the cache key—while the origin reads `callback=alert(1)` and caches a poisoned JSONP response under `/`.
3. **Fat `GET` requests:** HTTP caches almost never include a `GET` request body in the cache key. Yet frameworks such as Rails, Express (with certain body-parser configurations), or custom middleware merge body parameters over query parameters—or honor `_method=POST` overrides—allowing an unkeyed `GET` body to alter cached output.
4. **Host normalization & port stripping:** When a cache strips the port from `Host: app.example.test:1337` before building the key, but the origin uses the raw `Host` header in redirect URLs or asset paths, an unkeyed port injects a DoS or redirect target.
5. **Unkeyed cookies & language selectors:** Marketing sites frequently personalize banner text or currency from a `language=en` or `region=us` cookie without adding that cookie to the CDN cache key. If the value reflects unescaped into HTML or inline JavaScript (`<script>var locale = "...";</script>`), a single request carrying a crafted cookie poisons the cached landing page for every anonymous visitor.

It also helps to separate **web cache poisoning** from **web cache deception**, because both stem from edge-vs-origin parsing mismatches yet achieve opposite goals: poisoning tricks the cache into storing an attacker's payload under a shared URL (`/`), whereas deception tricks a cache into storing a victim's private dynamic response under a static-looking path (such as `/account/profile/nonexistent.css`, where the origin strips the unknown tail or routes `/account/profile` while the CDN caches anything ending in `.css`). Multi-tier cache stacks—browser cache, CDN PoP edge, regional Varnish shield, and origin—multiply these gaps because `Cache-Control: s-maxage=300` governs shared proxies while `max-age=60` governs browsers, and `public` overrides default assumptions even when `Authorization` or cookies are present.

Pay close attention to `Forwarded` (RFC 7239) and `Accept-Encoding` as well: if a CDN caches by `Accept-Encoding` or strips unrecognized `Forwarded: host=...` parameters while the origin framework trusts RFC 7239 `Forwarded` headers globally, poisoning survives even when `X-Forwarded-Host` is blocked.

---

## Why `Vary` Is a Fragile Band-Aid

When teams discover an unkeyed header leak, the reflexive patch is adding `Vary: X-Forwarded-Host` or `Vary: User-Agent`. While `Vary` tells RFC-compliant caches to segment stored objects by those header values, using it on attacker-controlled inputs introduces two real operational failures:

- **Cache fragmentation & origin overload:** An attacker sending unique random strings in `X-Forwarded-Host` forces a cache miss on every request, evaporating cache hit ratios and pushing traffic straight onto origin compute and databases.
- **Inconsistent CDN enforcement:** Many shared CDNs ignore `Vary` on non-standard headers (honoring only `Accept-Encoding` and occasionally `Origin`), strip multi-header `Vary` chains, or key values without normalizing whitespace/casing identically to the origin.

The durable rule is architectural: **cacheable responses must never vary on untrusted client headers**. Canonical hostnames, asset origins, and scheme settings belong in server configuration, not HTTP request headers.

---

## Edge Sanitization, Staging Probes & Cache Telemetry

At your outer reverse proxy or CDN edge, overwrite or strip untrusted forwarding headers before requests enter internal routing, and lock `proxy_cache_key` explicitly:

```nginx
# Sanitize untrusted forwarding headers at the outer edge
proxy_cache_key "$scheme$request_method$host$request_uri";

location / {
    proxy_pass http://origin_pool;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host "";
    proxy_set_header X-Forwarded-Scheme $scheme;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Original-URL "";
    proxy_set_header X-Rewrite-URL "";
    proxy_set_header X-Host "";
}
```

Inside the application framework (Express `app.set('trust proxy', ['10.0.0.0/8'])`, Django `USE_X_FORWARDED_HOST`, Rails `ActionDispatch::RemoteIp`, or Symfony trusted proxies), never enable global forwarding-header trust (`trust proxy: true`). Restrict trusted proxies strictly to your edge CIDR, reject `GET` requests carrying non-empty bodies at the gateway, and ensure `4xx`/`5xx` error pages plus authenticated endpoints emit `Cache-Control: private, no-store` so transient errors never stick in shared storage.

In staging, audit both `X-Forwarded-Host` reflection and semicolon parameter cloaking safely behind a random `cb` query parameter:

```bash
# Inspect Age, Vary, and X-Cache headers on a cache-busted probe
curl -sI "https://staging.example.test/?cb=audit01" \
  -H "X-Forwarded-Host: probe.example.test" | grep -iE "cache|age|vary|location"
```

```python
import uuid
import requests

TARGET = "https://staging.example.test/"
cb = uuid.uuid4().hex[:8]
probe_host = f"{cb}.probe.invalid"

# 1. Probe unkeyed header reflection on a cache-busted miss
r1 = requests.get(TARGET, params={"cb": cb}, headers={"X-Forwarded-Host": probe_host}, timeout=5)
# 2. Verify a clean follow-up request does not receive poisoned cached output
r2 = requests.get(TARGET, params={"cb": cb}, timeout=5)

assert probe_host not in r1.text, "Origin reflected untrusted X-Forwarded-Host!"
assert probe_host not in r2.text, "Poisoned response served from cache!"
print(f"Verified clean for cb={cb} (X-Cache: {r2.headers.get('X-Cache', 'n/a')})")
```

### Hardening & Detection Checklist
- **Strip forwarding & override headers at the outer edge:** Clear `X-Forwarded-Host`, `X-Host`, `X-Original-URL`, and `X-Rewrite-URL` unconditionally on external ingress.
- **Align query & path parsers:** Disable semicolon query-parameter splitting in backend routers and verify your cache doesn't treat `/dynamic/file.css` as static content unless the origin returns `404`.
- **Keep `4xx`/`5xx` and dynamic routes uncacheable:** Set `Cache-Control: private, no-store` on errors and personalized responses to block both poisoning and cache-poisoned DoS.
- **Monitor cache & WAF telemetry:** Alert on requests carrying unexpected `X-Forwarded-Host` values differing from `Host`, sudden spikes in cached `301`/`400`/`404` responses for root paths, or `;` delimiters inside stripped analytics query parameters.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/ai/ai.gif)

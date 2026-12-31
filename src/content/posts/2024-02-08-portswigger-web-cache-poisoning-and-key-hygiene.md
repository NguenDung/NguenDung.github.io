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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're examining **Web Cache Poisoning & Unkeyed Header Hygiene**—a failure mode where a perfectly normal shared cache becomes an amplifier for a single crafted request. The root issue rarely lives in the cache daemon itself; it happens when the origin application reads HTTP inputs that the cache key ignores.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## Cache Keys vs. Unkeyed Inputs

CDNs and reverse-proxy caches store responses under a **cache key**, typically derived from the request method, `Host` header, path, and normalized query string. Any header, cookie, or parameter *excluded* from that key is **unkeyed**: changing it still hits the exact same cache slot.

If the backend uses an unkeyed input—such as `X-Forwarded-Host`, `X-Forwarded-Scheme`, `X-Original-URL`, or `X-Host`—to construct HTML links, script imports, redirects, or JSON base URLs, a single cache-miss response containing attacker-controlled output gets stored and served to subsequent visitors requesting the normal URL.

```http
GET /?cb=48291 HTTP/1.1
Host: app.example.test
X-Forwarded-Host: cdn.attacker.test

HTTP/1.1 200 OK
Cache-Control: max-age=300
X-Cache: miss

<script src="https://cdn.attacker.test/static/telemetry.js"></script>
```

Notice the `cb=48291` query parameter used during authorized testing: isolating probes behind a unique cache-buster keeps real users unaffected while confirming whether `X-Forwarded-Host` alters a cacheable response (`X-Cache: miss` followed by `X-Cache: hit` on a clean second request without the header).

---

## Subtle Variants: Fat GET, Parameter Cloaking, and Normalization

Unkeyed headers are only the most visible vector. PortSwigger's labs highlight three subtler parser mismatches between edge caches and application frameworks:

1. **Unkeyed Query Parameters & Cloaking:** Many CDNs strip analytics parameters (`utm_source`, `fbclid`) before computing the cache key. If the cache splits parameters on `&` while a Ruby/Rack or custom router also splits on `;`, a query like `?utm_content=1;callback=alert(1)` can keep the stripped cache key clean while smuggling `callback` to the origin.
2. **Fat `GET` Requests:** When a `GET` request carries a request body that the cache ignores (not part of the key), frameworks that merge body parameters over query parameters let the unkeyed body override cached output.
3. **Path Normalization Mismatches:** Treating `/static/app.js` and `/static/../profile` differently at the cache versus the origin can trick a cache into storing dynamic responses under static extensions (cache deception) or serving errors into valid slots.

---

## Why `Vary` Alone Is Rarely the Right Fix

Developers often reach for `Vary: X-Forwarded-Host` as a quick patch. While `Vary` instructs compliant caches to partition entries by the listed header's value, relying on it for arbitrary client-controlled headers introduces two problems:

- **Cache Fragmentation & Storage Pressure:** An attacker sending random values in `X-Forwarded-Host` forces cache misses on every request, hurting hit ratios and upstream CPU.
- **Incomplete CDN Support:** Some edge proxies ignore `Vary` on non-standard headers or normalize values differently than the origin.

The cleaner architectural rule is simple: **cacheable responses must never depend on untrusted request headers**.

---

## Edge Sanitization & Framework Trust Configuration

At your outer reverse proxy or CDN edge, explicitly clear or overwrite forwarding headers before requests cross into internal routing, and verify your cache key rules cover every input that legitimately varies the response:

```nginx
# Sanitize untrusted client forwarding headers at the outer edge
proxy_cache_key "$scheme$request_method$host$request_uri";

location / {
    proxy_pass http://origin_pool;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host "";
    proxy_set_header X-Forwarded-Scheme $scheme;
    proxy_set_header X-Original-URL "";
    proxy_set_header X-Rewrite-URL "";
    proxy_set_header X-Host "";
}
```

Inside the application framework (Express `trust proxy`, Django `USE_X_FORWARDED_HOST`, Rails `ActionDispatch::RemoteIp`, or Symfony trusted proxies), disable forwarding header trust unless the peer IP belongs to your managed edge CIDR. Simultaneously, mark `4xx`/`5xx` responses and user-specific endpoints with `Cache-Control: private, no-store` so errors never linger in shared storage.

---

## Safe Staging Verification

In a staging environment, you can inspect cache behavior safely using `curl` and a tiny Python check gated by a unique cache-buster parameter:

```bash
# Confirm headers, Age, and Vary on a cacheable route
curl -sI "https://staging.example.test/?cb=audit01" \
  -H "X-Forwarded-Host: probe.example.test" | grep -iE "cache|age|vary|location"
```

```python
import uuid
import requests

TARGET = "https://staging.example.test/"
cb = uuid.uuid4().hex[:8]
probe_host = f"{cb}.probe.invalid"

r1 = requests.get(TARGET, params={"cb": cb}, headers={"X-Forwarded-Host": probe_host}, timeout=5)
r2 = requests.get(TARGET, params={"cb": cb}, timeout=5)

assert probe_host not in r1.text, "Origin reflected untrusted X-Forwarded-Host!"
assert probe_host not in r2.text, "Poisoned response served from cache!"
print(f"Verified clean for cb={cb} (X-Cache: {r2.headers.get('X-Cache', 'n/a')})")
```

- **Strip `X-Forwarded-Host`, `X-Original-URL`, and `X-Rewrite-URL`** from external requests at the outer edge.
- **Keep canonical/script URLs static or config-driven** rather than reflecting request headers.
- **Audit query-parameter stripping rules** against your web framework's delimiter parser (`&` vs `;`).
- **Exclude errors and authenticated views** from shared caching via `Cache-Control: private, no-store`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

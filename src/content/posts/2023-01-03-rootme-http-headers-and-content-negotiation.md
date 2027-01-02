---
title: "Root-Me — HTTP Headers, User-Agent & Content Negotiation Audit"
description: "HTTP header validation and avoiding client-controlled trust boundaries — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-01-04"
slug: "rootme-http-headers-and-content-negotiation"
category: "Web"
series: "rootme"
seriesOrder: 1
difficulty: "Beginner"
tags: ["rootme", "web", "http", "recon"]
officialUrl: "https://www.root-me.org/"
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ Today we're kicking off the Root-Me Web track with **Root-Me — HTTP Headers, User-Agent & Content Negotiation Audit**. Even though header manipulation is classified as an introductory challenge, the exact same trust assumption still shows up in modern reverse-proxy setups, feature-flag gates, and multi-tenant APIs.

![Suisei Intro](/assets/images/bandit/suipad.gif)

---

## Challenge Context & Trust Boundary

In early Root-Me Web-Server and Web-Client exercises, an application often restricts access or changes its response representation based on standard HTTP request metadata—such as `User-Agent`, `Accept-Language`, `Referer`, or `X-Forwarded-For`. When an endpoint treats a client-supplied header as an authoritative identity or network-origin assertion, any HTTP client can rewrite that claim in a single request.

Unlike TLS mutual authentication or HMAC-signed tokens, plain HTTP headers carry zero cryptographic proof of origin. The browser populates `User-Agent` and `Accept` automatically for normal users, which creates an illusion of environmental certainty—yet on the wire, every header line is arbitrary text supplied by the peer.

| Header | Intended Role | Common Misuse |
|---|---|---|
| `User-Agent` | Client/browser telemetry & analytics | Gatekeeping admin tools or mobile-only endpoints |
| `Accept` / `Accept-Language` | Content negotiation (JSON, HTML, locale) | Implicitly selecting unauthenticated debug serializers |
| `Referer` / `Origin` | Request provenance & CSRF hints | Sole authorization check without CSRF tokens |
| `X-Forwarded-For` | Proxy-appended client IP chain | Trusting client-injected leftmost IPs for allowlists |

---

## Inspecting Header-Driven Routing with curl

During an initial reconnaissance pass on an authorized lab instance, inspecting both response headers and body variations under controlled `curl` requests quickly reveals whether content negotiation or header gating is active.

```http
GET /admin-check HTTP/1.1
Host: lab.local:8080
User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64)
Accept: text/html

HTTP/1.1 403 Forbidden
Content-Type: text/plain; charset=utf-8
Vary: User-Agent, Accept

Access denied: unsupported client profile.
```

Notice the `Vary: User-Agent, Accept` response header above. Even without reading server source code, `Vary` signals to downstream caches—and to an auditor—that the server branches its output based on those exact request headers. Swapping the negotiated headers in a reproducible test confirms how the backend parses them:

```bash
# Baseline request using default curl User-Agent
curl -i -s http://lab.local:8080/admin-check

# Testing content negotiation and custom client profile in the lab
curl -i -s \
  -H "User-Agent: RootMe-Internal-Agent/1.0" \
  -H "Accept: application/json" \
  -H "Accept-Language: fr-FR,fr;q=0.9" \
  http://lab.local:8080/admin-check
```

In real-world audits, this pattern frequently surfaces on APIs that return sanitized HTML for `Accept: text/html` but fall back to verbose debug JSON (including stack traces or internal metadata) when `Accept: application/json` or `X-Requested-With: XMLHttpRequest` is sent.

---

## Why Content Negotiation & Proxy Headers Break Down

Beyond direct authorization bypasses, improper header handling introduces two subtler failure modes:

1. **Reverse-proxy header spoofing:** If an upstream client sends `X-Forwarded-For: 127.0.0.1` and the edge proxy appends the real socket IP instead of replacing or stripping untrusted values (`127.0.0.1, 203.0.113.42`), a backend that reads `header.split(",")[0]` will believe the request came from localhost.
2. **Web cache poisoning via unkeyed headers:** When a server reads `X-Forwarded-Host` or `Accept-Language` to build canonical links or localized templates, but the CDN/cache does not include that header in its cache key (missing `Vary`), a crafted request can poison cached responses served to subsequent users.

---

## Reproducible Verification in a Local Lab

To prevent regressions, backend services should strip or overwrite proxy headers at the trusted edge and validate negotiated media types against an explicit allowlist rather than switching serializers dynamically on arbitrary substrings.

```nginx
# Nginx edge proxy: strip client-spoofed forwarding headers and set strict Vary
server {
    listen 443 ssl http2;
    server_name app.example.internal;

    location / {
        proxy_pass http://127.0.0.1:8000;
        # Overwrite instead of appending untrusted client values
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_hide_header X-Powered-By;
    }
}
```

On the application side, treat `User-Agent` and `Accept` strictly as presentation hints—never as security boundaries:

```python
from fastapi import FastAPI, Header, HTTPException, Request

app = FastAPI()
TRUSTED_PROXIES = {"127.0.0.1", "10.0.0.5"}
ALLOWED_MEDIA_TYPES = {"application/json", "text/html"}

@app.get("/api/status")
async def service_status(
    request: Request,
    accept: str = Header(default="application/json"),
):
    client_ip = request.client.host if request.client else ""
    if client_ip not in TRUSTED_PROXIES:
        raise HTTPException(status_code=403, detail="Direct access forbidden")

    media_type = accept.split(",")[0].split(";")[0].strip().lower()
    if media_type not in ALLOWED_MEDIA_TYPES:
        raise HTTPException(status_code=406, detail="Unsupported Accept media type")

    return {"status": "ok", "negotiated": media_type}
```

---

## Hardening & Production Takeaways

- **Separate presentation from authorization:** Never gate administrative routes, internal APIs, or debug views behind `User-Agent`, `Referer`, or custom `X-*` headers.
- **Pin trusted proxy hops:** Configure frameworks (Express `trust proxy`, FastAPI/Uvicorn `--forwarded-allow-ips`, Django `SECURE_PROXY_SSL_HEADER`) to accept forwarding headers *only* from known proxy CIDRs.
- **Emit accurate `Vary` headers:** Whenever an endpoint legitimately varies output by `Accept` or `Accept-Language`, ensure `Vary` matches the exact headers inspected so shared caches never cross-contaminate responses.
- **Return `406 Not Acceptable` strictly:** Reject unsupported media types explicitly instead of falling back to an unintended debug serializer.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/crypto/sui.gif)

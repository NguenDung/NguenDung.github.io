---
title: "PortSwigger Academy — HTTP Request Smuggling & End-to-End HTTP/2 Framing"
description: "Understanding Content-Length vs Transfer-Encoding parser disagreements between proxies and backends, and how strict RFC 9112 normalization prevents desync."
pubDate: "2024-01-30"
slug: "portswigger-http-request-smuggling-framing-hygiene"
category: "Web"
series: "portswigger"
seriesOrder: 9
difficulty: "Advanced"
tags: ["portswigger", "web", "request-smuggling", "http", "networking", "sql-injection"]
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're digging into **HTTP Request Smuggling & End-to-End HTTP/2 Framing**, one of those subtle transport-layer bugs that stays invisible in single-service unit tests and only surfaces when a reverse proxy sits in front of an origin server. Even as teams migrate edge traffic to HTTP/2, downgrading requests to HTTP/1.1 behind the load balancer quietly reopens the exact same framing boundaries.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## Proxy-Origin Architecture & The Desync Surface

Modern web stacks almost always terminate TLS and client connections at an edge layer (CDN, API gateway, or ingress controller) and forward traffic to application origins over pooled TCP connections. Performance depends on reusing those persistent upstream sockets across multiple unrelated users.

Request smuggling happens when the front-end proxy and the back-end application disagree on where one HTTP message ends and the next begins. When both sides hold different byte offsets on the same TCP stream, the tail of request A becomes the prefix of request B—potentially altering routing, injecting headers, or capturing another user's session request in a shared lab environment.

---

## HTTP/1.1 Framing Ambiguity: CL.TE, TE.CL, and Obfuscation

In HTTP/1.1, a message body length is declared either with `Content-Length` (exact byte count) or `Transfer-Encoding: chunked` (hexadecimal chunk-size frames terminated by `0\r\n\r\n`). Under **RFC 9112 Section 6.3**, if a message carries both headers, `Transfer-Encoding` overrides `Content-Length`—or better yet, strict parsers reject the request outright with `400 Bad Request`.

Desync bugs appear when one tier follows RFC 9112 while the other falls back to legacy behavior:

- **CL.TE:** The front-end uses `Content-Length`, while the origin processes `Transfer-Encoding: chunked`. Everything after the early `0\r\n\r\n` terminator stays buffered on the upstream socket as the start of the next request.
- **TE.CL:** The front-end honors `Transfer-Encoding: chunked`, while the origin honors `Content-Length`. Once the origin reads `Content-Length` bytes, the remaining chunk body lingers in the TCP receive buffer.
- **TE.TE:** Both tiers support `Transfer-Encoding`, but one side is tricked into ignoring it via malformed header syntax—such as `Transfer-Encoding: xchunked`, leading/trailing whitespace around the colon, folded lines, or duplicate `Transfer-Encoding` headers.

```http
POST / HTTP/1.1
Host: lab.example.test
Content-Length: 44
Transfer-Encoding: chunked

0

GET /admin/health HTTP/1.1
X-Ignore: 
```

In a vulnerable **CL.TE** setup, the proxy forwards all `44` bytes because `Content-Length: 44` covers the entire payload. The backend stops parsing request 1 at `0\r\n\r\n`, leaving `GET /admin/health HTTP/1.1` queued as the prefix of whatever request arrives next on that keep-alive socket.

---

## Why HTTP/2 Downgrades Reintroduce Framing Bugs

HTTP/2 eliminates `Transfer-Encoding: chunked` and `Content-Length` ambiguity on the wire because every stream is framed in binary `HEADERS` and `DATA` frames with explicit frame lengths. However, many edge proxies accept HTTP/2 from browsers and **downgrade** those streams to HTTP/1.1 when talking to upstream origins.

During an **H2.TE** or **H2.CL** downgrade, if the proxy blindly copies a client-supplied `transfer-encoding: chunked` header or a mismatched `content-length` header into the serialized HTTP/1.1 request, the upstream socket receives conflicting framing instructions:

```text
# Client -> Edge (HTTP/2 Binary Frames)
:method: POST
:path: /search
:authority: lab.example.test
transfer-encoding: chunked
DATA frame (length 42): "0\r\n\r\nGET /internal HTTP/1.1\r\nFoo: bar"

# Edge -> Origin (Downgraded HTTP/1.1 Stream)
POST /search HTTP/1.1
Host: lab.example.test
transfer-encoding: chunked
Content-Length: 42

0

GET /internal HTTP/1.1
Foo: bar
```

A second downgrade hazard is **HTTP/2 CRLF injection**: because HTTP/2 header values are length-prefixed binary fields rather than newline-delimited text, a proxy that fails to reject `\r` or `\n` inside header values (or names) lets those characters serialize into raw HTTP/1.1 header delimiters on the backend connection.

---

## Hardening Edge Proxies & Upstream Links

The most durable defense is removing the translation boundary altogether: speak **HTTP/2 end-to-end** between the edge proxy and upstream application servers whenever the runtime supports it. Where HTTP/1.1 upstreams remain unavoidable, enforce strict RFC 9112 normalization at the edge:

```nginx
# Nginx edge reverse-proxy hardening for HTTP/1.1 upstreams
server {
    listen 443 ssl;
    http2 on;

    # Reject malformed header names/characters before proxying
    ignore_invalid_headers on;
    underscores_in_headers off;

    location / {
        proxy_pass http://app_backend;
        proxy_http_version 1.1;

        # Strip hop-by-hop headers and force clean framing on upstream requests
        proxy_set_header Connection "";
        proxy_request_buffering on;
    }
}
```

When writing custom gateways or auditing Envoy/HAProxy configurations, reject any request containing both `Transfer-Encoding` and `Content-Length`, duplicate `Content-Length` headers with differing values, or `\r`/`\n`/`\0` inside HTTP/2 header fields before forwarding.

---

## Verification Script & Production Checklist

You can validate that your staging edge rejects conflicting framing headers with a raw TLS/TCP probe rather than `curl` (since `curl` refuses to emit malformed conflicting headers by default):

```python
import socket
import ssl

PAYLOAD = (
    b"POST / HTTP/1.1\r\n"
    b"Host: staging.example.test\r\n"
    b"Content-Length: 6\r\n"
    b"Transfer-Encoding: chunked\r\n"
    b"\r\n"
    b"0\r\n\r\nX"
)

ctx = ssl.create_default_context()
with socket.create_connection(("staging.example.test", 443), timeout=5) as sock:
    with ctx.wrap_socket(sock, server_hostname="staging.example.test") as tls:
        tls.sendall(PAYLOAD)
        print(tls.recv(256).decode("latin1"))
```

A hardened edge proxy returns `HTTP/1.1 400 Bad Request` immediately and closes the connection rather than forwarding ambiguous bytes upstream.

- **Prefer end-to-end HTTP/2** from edge to origin to avoid text-based framing downgrades.
- **Reject conflicting `CL` + `TE` headers** and non-standard `Transfer-Encoding` values with `400 Bad Request`.
- **Validate HTTP/2 header bytes** strictly against `\r`, `\n`, and NUL prior to any HTTP/1.1 serialization.
- **Monitor `400` spikes and upstream socket resets** in proxy logs as early telemetry for framing probes.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)

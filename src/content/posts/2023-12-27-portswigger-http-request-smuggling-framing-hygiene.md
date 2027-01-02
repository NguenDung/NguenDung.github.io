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
readingTime: 6
---

Two HTTP parsers reading the exact same TCP byte stream only need to disagree by one byte for an application's security boundary to collapse. That is why HTTP request smuggling stays invisible in single-process unit tests and only appears when a reverse proxy, CDN, or ingress controller forwards traffic to an origin over persistent upstream sockets. Even teams that terminate client traffic over modern HTTP/2 often reintroduce the exact same framing hazard the moment their load balancer downgrades that stream into HTTP/1.1 behind the curtain.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Persistent Upstream Sockets & Stream Desynchronization

To avoid paying a TCP + TLS handshake penalty on every request, edge proxies maintain a pool of long-lived HTTP/1.1 keep-alive connections to backend origins. Unrelated users share the same upstream socket sequentially: Request A arrives, finishes, and Request B follows immediately down the same file descriptor.

If the proxy and the origin calculate Request A's message boundary differently, the leftover tail of Request A remains sitting in the origin's TCP receive buffer (`recv()`), silently becoming the prefix of Request B:

```text
  [Attacker] ──(Ambiguous Request A)──▶ [Edge Proxy] ──(Pooled TCP Keep-Alive)──▶ [Origin Server]
                                              │                                          │
                                  Reads 44 bytes (CL=44)                     Stops at "0\r\n\r\n" (TE)
                                  Forwards full buffer                       Leaves tail in socket buffer!
                                                                                         │
  [Victim]   ──(Normal GET /profile)──▶  [Edge Proxy] ──(Same Upstream Socket)───────────▼
                                                                             Origin parses:
                                                                             "GET /admin/health..."
                                                                             + Victim headers/cookies!
```

Once the stream desynchronizes, an attacker can prepend arbitrary paths, override internal headers (`X-Forwarded-For`), trigger response-queue poisoning, or capture another user's `Authorization` header or session cookie if the smuggled prefix hits a reflective endpoint.

---

## HTTP/1.1 Framing Mechanics: CL.TE, TE.CL, TE.TE, and CL.0

Unlike binary protocols, HTTP/1.1 is a text-delimited stream whose body length is determined by headers—either `Content-Length` (exact octet count) or `Transfer-Encoding: chunked` (hexadecimal chunk lengths followed by `\r\n<data>\r\n` and terminated by `0\r\n\r\n`). **RFC 9112 §6.3** specifies that whenever both headers appear, `Transfer-Encoding` overrides `Content-Length`—and strictly compliant proxies should reject the request outright with `400 Bad Request` rather than guessing.

Parser disagreements fall into four classic families:

- **CL.TE:** The front-end honors `Content-Length`, while the origin processes `Transfer-Encoding: chunked`. The proxy forwards all bytes up to `Content-Length`, the origin halts at `0\r\n\r\n`, and everything after it poisons the next request on that socket.
- **TE.CL:** The front-end parses `Transfer-Encoding: chunked`, while the origin reads only `Content-Length` bytes. When `Content-Length` covers just the hex chunk size line (e.g., `Content-Length: 4` on `5e\r\n...`), the origin stops early and treats the chunk body as a brand-new HTTP request.
- **TE.TE (obfuscation):** Both tiers support `Transfer-Encoding`, yet one parser accepts a malformed variant—such as `Transfer-Encoding : chunked` (space before colon), `Transfer-Encoding: xchunked`, duplicate headers, tab-indented `obs-fold` continuation lines, or `\x00` bytes—while the other silently falls back to `Content-Length`.
- **CL.0:** Even without `Transfer-Encoding`, some backends completely ignore `Content-Length` on routes that don't expect a body (like static assets, `302` redirects, or `404` handlers) while keeping the keep-alive connection open—leaving any body bytes sent by the client queued as the next request.

```http
POST / HTTP/1.1
Host: lab.example.test
Content-Length: 44
Transfer-Encoding: chunked

0

GET /admin/health HTTP/1.1
X-Ignore: 
```

In a CL.TE setup, the `X-Ignore: ` line has no trailing `\r\n\r\n` on purpose: when the victim's `GET /profile HTTP/1.1` arrives next on the same TCP connection, it glues directly onto `X-Ignore: GET /profile HTTP/1.1`, preserving the victim's `Cookie` and `Host` headers inside the smuggled request.

---

## HTTP/2 Binary Framing vs. H2.CL, H2.TE, and CRLF Downgrades

Native HTTP/2 eliminates `Content-Length` vs `Transfer-Encoding` ambiguity because message boundaries are encoded in binary `HEADERS` and `DATA` frames with explicit 24-bit frame lengths, and headers are serialized via HPACK rather than `\r\n` line breaks.

However, most deployments run **HTTP/2 at the edge and HTTP/1.1 upstream**, which forces the proxy to translate binary frames back into text headers:

```text
  Client -> Edge (HTTP/2 Binary Frames)          Edge -> Origin (Downgraded HTTP/1.1 Text)
  ─────────────────────────────────────          ─────────────────────────────────────────
  :method: POST                                  POST /search HTTP/1.1
  :path: /search                                 Host: lab.example.test
  :authority: lab.example.test                   transfer-encoding: chunked
  transfer-encoding: chunked                     Content-Length: 42
  DATA (len=42):                                 
    0\r\n\r\nGET /internal HTTP/1.1\r\nFoo: bar  0\r\n\r\nGET /internal HTTP/1.1\r\nFoo: bar
```

That downgrade reintroduces three nasty vulnerabilities:

1. **H2.CL & H2.TE:** RFC 9113 §8.2.2 explicitly forbids connection-specific headers such as `transfer-encoding`, `keep-alive`, and `upgrade` in HTTP/2 (with the sole narrow exception of `te: trailers`). Likewise, RFC 9113 §8.1.1 states that if an HTTP/2 `content-length` header is present, its integer value must exactly equal the sum of `DATA` frame payload bytes before `END_STREAM`. When an edge proxy forwards `transfer-encoding: chunked` verbatim or skips checking `content-length` against `DATA` frames during HTTP/1.1 serialization, the upstream socket receives conflicting framing rules.
2. **HTTP/2 CRLF injection:** Because HTTP/2 header fields are length-prefixed byte strings, a client can embed literal `\r\n` sequences inside a header value (or `:path` pseudo-header). If the proxy forgets to validate header bytes against `[\r\n\x00]` before serializing HTTP/1.1, a single HTTP/2 header injects arbitrary HTTP/1.1 request lines and headers onto the upstream wire.
3. **Response queue poisoning & `CL.0` chains:** Once an H2.CL, H2.TE, or `CL.0` desync leaves a second complete request in the upstream pipe, the origin sends *two* HTTP responses back for *one* front-end request—causing the proxy to pair Victim B's authenticated response (including `Set-Cookie` or PII) with Victim A's open stream. Even worse, a subtle variant called **HTTP/2 request tunneling** uses CRLF injection inside `:method` or `:path` to smuggle a second request within a single non-reused upstream connection and read the internal response directly inside the attacker's own connection.

---

## Edge Normalization, End-to-End HTTP/2 & Raw Socket Probing

The strongest architectural fix is removing the protocol translation step entirely: speak **HTTP/2 (or HTTP/3 -> HTTP/2) end-to-end** from the edge proxy to upstream application servers, with explicit `proxy_http_version 2` / `h2c` or mTLS-wrapped HTTP/2. Where legacy HTTP/1.1 upstreams remain required, lock down framing normalization at the ingress layer:

```nginx
# Nginx edge hardening when HTTP/1.1 upstreams cannot be retired yet
server {
    listen 443 ssl;
    http2 on;

    # Reject malformed header names, whitespace-before-colon, and control chars
    ignore_invalid_headers on;
    underscores_in_headers off;

    location / {
        proxy_pass http://app_backend;
        proxy_http_version 1.1;

        # Buffer full request body before forwarding and clear hop-by-hop Connection state
        proxy_request_buffering on;
        proxy_set_header Connection "";
    }
}
```

For custom proxies, Envoy listeners, or API gateways, reject any HTTP/1.1 request containing both `Transfer-Encoding` and `Content-Length`, duplicate `Content-Length` headers with differing values, or non-standard `Transfer-Encoding` tokens. On HTTP/2 listeners, enforce RFC 9113 header validation (`\r`, `\n`, `\0` rejection and stripping connection-specific headers like `transfer-encoding`).

Note that standard `curl` normalizes or refuses conflicting framing headers, so verifying staging defenses requires a raw TLS/TCP probe (or `tshark` / `h2` frame tests for HTTP/2 downgrades):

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

A properly hardened proxy must respond immediately with `HTTP/1.1 400 Bad Request` and tear down the connection rather than forwarding ambiguous bytes upstream. You can also inspect downgraded upstream traffic on a staging host using `tshark -i lo -f "tcp port 8080" -Y http` to verify that HTTP/2 `transfer-encoding` headers and `\r\n` bytes never cross into the backend pool.

- **Prefer end-to-end HTTP/2:** Keep binary framing intact all the way to the application server so text-based `CL`/`TE` parsing never runs.
- **Buffer and normalize at the edge:** When HTTP/1.1 upstreams are mandatory, reject dual `CL+TE`, invalid header characters, and malformed chunk lengths with `400 Bad Request`.
- **Disable keep-alive only as emergency triage:** Closing upstream sockets after every request stops cross-user desync while you patch parser rules, at the cost of higher latency.
- **Watch operational telemetry:** Alert on spikes in edge `400` responses, upstream `408 Request Timeout` (characteristic of `TE.CL` timing probes stalling for remaining bytes), and unexpected backend socket resets.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)

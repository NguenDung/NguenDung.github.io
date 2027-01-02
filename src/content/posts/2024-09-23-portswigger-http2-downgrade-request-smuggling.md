---
title: "PortSwigger — HTTP/2 Downgrade Smuggling (`H2.CL` / `H2.TE`) Defense"
description: "How frontend HTTP/2-to-HTTP/1.1 translation introduces desync vulnerabilities and why end-to-end HTTP/2 + strict header validation fixes it."
pubDate: "2024-11-27"
slug: "portswigger-http2-downgrade-request-smuggling"
category: "Web"
series: "portswigger"
seriesOrder: 15
difficulty: "Advanced"
tags: ["portswigger","web","request-smuggling","http","cache-poisoning"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 5
---

Halloo — **SuiiKawaii** here! ✨ Today we are tackling one of the most impactful infrastructure bugs in modern web stacks: **HTTP/2 Downgrade Request Smuggling (`H2.CL` and `H2.TE`)**. Even though HTTP/2 itself is binary-framed and immune to framing ambiguity, translating HTTP/2 into HTTP/1.1 on a reverse proxy reintroduces classic desynchronization unless proxies strictly sanitize headers or speak HTTP/2 end-to-end.

![Suisei Linux](/assets/images/aboutme/suisei.gif)

---

## Why HTTP/2 Downgrading Breaks Request Boundaries

In native HTTP/2 (RFC 9113), message length is never determined by parsing text lines—every payload travels inside explicit length-prefixed `DATA` frames. Consequently, `Transfer-Encoding` is forbidden in HTTP/2, and `Content-Length` is optional (only permitted if it matches the exact sum of `DATA` frame lengths).

The trouble starts when a CDN or edge load balancer terminates HTTP/2 from clients and **downgrades** the request to HTTP/1.1 over a persistent, pooled TCP connection to an origin server. If the proxy trusts HTTP/2 `DATA` frames to mark the end of the client's request, yet blindly serializes a client-supplied `content-length` or `transfer-encoding` header into the HTTP/1.1 wire stream, the frontend and backend disagree on where request #1 ends and request #2 begins.

```text
[Client -> Edge (HTTP/2 Binary Frames)]
  HEADERS: :method=POST, :path=/, content-length=0
  DATA:    "GET /admin HTTP/1.1\r\nHost: internal\r\n\r\n"  (END_STREAM)

[Edge -> Origin (Downgraded HTTP/1.1 Pooled Socket)]
  POST / HTTP/1.1\r\n
  Host: app.example\r\n
  Content-Length: 0\r\n\r\n
  GET /admin HTTP/1.1\r\nHost: internal\r\n\r\n   <-- Origin parses as Request #2!
```

Three downgrade vectors dominate PortSwigger's HTTP/2 labs:

- **`H2.CL`:** The edge proxy forwards a mismatched `content-length` header into HTTP/1.1 without verifying it equals the `DATA` frame byte count.
- **`H2.TE`:** The edge proxy allows `transfer-encoding: chunked` inside HTTP/2 headers, causing the HTTP/1.1 backend to parse chunk sizes while the edge reads `DATA` frames.
- **HTTP/2 CRLF injection:** Because HTTP/2 header names and values are length-prefixed binary strings, raw `\r\n` bytes inside a header value are valid syntax at the framing layer unless explicitly rejected; when serialized to HTTP/1.1, they inject arbitrary headers or split the request line.

---

## Hardening the Reverse Proxy & Upstream Transport

The cleanest architectural cure is **end-to-end HTTP/2** between edge proxies and origin servers, eliminating HTTP/1.1 text serialization entirely. For example, in Envoy or HAProxy, configure upstream pools to negotiate `h2` over TLS (`alpn h2`) or `h2c` within a trusted mTLS mesh, and enable strict HTTP/2 header validation:

```yaml
# Envoy listener & upstream cluster snippet enforcing RFC 9113 hygiene + H2 upstream
static_resources:
  listeners:
    - name: public_https
      filter_chains:
        - filters:
            - name: envoy.filters.network.http_connection_manager
              typed_config:
                "@type": type.googleapis.com/envoy.extensions.filters.network.http_connection_manager.v3.HttpConnectionManager
                http2_protocol_options:
                  allow_connect: false
                stream_error_on_invalid_http_message: true
                common_http_protocol_options:
                  headers_with_underscores_action: REJECT_REQUEST
  clusters:
    - name: origin_h2_pool
      typed_extension_protocol_options:
        envoy.extensions.upstreams.http.v3.HttpProtocolOptions:
          "@type": type.googleapis.com/envoy.extensions.upstreams.http.v3.HttpProtocolOptions
          explicit_http_config:
            http2_protocol_options: {}
```

When an origin server only supports HTTP/1.1 (such as legacy Nginx `proxy_pass` HTTP upstreams, which speak `1.0`/`1.1`), the translating proxy **must** act as a strict RFC 9113 firewall before serializing any byte to the backend socket.

---

## Reference HTTP/2-to-HTTP/1.1 Header Validator

If you maintain a custom gateway or API proxy in Go/Python/Rust, enforce these checks on every incoming HTTP/2 request before forwarding over HTTP/1.1:

```python
FORBIDDEN_H2_HEADERS = frozenset({
    "connection",
    "proxy-connection",
    "keep-alive",
    "transfer-encoding",
    "upgrade",
    "te",  # only "trailers" is legal per RFC 9113 §8.2.2
})

def validate_h2_before_downgrade(headers: list[tuple[str, str]], body_bytes: bytes) -> None:
    cl_values: list[str] = []

    for raw_name, raw_val in headers:
        # Reject CRLF, NUL, and uppercase header names
        if any(ch in raw_name for ch in ("\r", "\n", "\x00")) or raw_name != raw_name.lower():
            raise ValueError(f"Malformed HTTP/2 header name: {raw_name!r}")
        if any(ch in raw_val for ch in ("\r", "\n", "\x00")):
            raise ValueError(f"CRLF/NUL injection detected in header {raw_name!r}")

        if raw_name in FORBIDDEN_H2_HEADERS:
            if not (raw_name == "te" and raw_val.strip().lower() == "trailers"):
                raise ValueError(f"Forbidden connection-specific header: {raw_name}")

        if raw_name == "content-length":
            cl_values.append(raw_val.strip())

    if cl_values:
        if len(set(cl_values)) > 1 or not cl_values[0].isdigit():
            raise ValueError("Conflicting or non-numeric Content-Length")
        if int(cl_values[0]) != len(body_bytes):
            raise ValueError(
                f"Content-Length {cl_values[0]} mismatches DATA length {len(body_bytes)}"
            )
```

---

## Lab Verification Against `H2.CL` / `H2.TE` Regressions

Verify your proxy edge in staging using `curl --http2` (or `h2spec`) to confirm forbidden headers and mismatched lengths fail closed with `400` or `RST_STREAM` instead of reaching the origin:

```bash
# 1. Verify Transfer-Encoding is rejected at the HTTP/2 edge
curl -sk --http2 -i -X POST https://staging.example.internal/health \
  -H "Transfer-Encoding: chunked" \
  --data "0\r\n\r\n"

# 2. Verify mismatched Content-Length is rejected rather than downgraded
curl -sk --http2 -i -X POST https://staging.example.internal/health \
  -H "Content-Length: 0" \
  --data "smuggled_probe=1"
```

```text
HTTP/2 400
content-type: text/plain
server: envoy

stream reset: invalid HTTP/2 header (transfer-encoding forbidden)
```

If an HTTP/1.1 backend ever encounters a framing parse error (`400 Bad Request` on malformed chunking or headers), close that upstream TCP socket immediately rather than returning it to the keep-alive pool—any leftover bytes in the socket buffer would otherwise poison the next user's request.

---

## Defensive Checklist

- **Prefer end-to-end HTTP/2:** Upgrade edge-to-origin links to HTTP/2 (`h2` over mTLS) so text framing boundaries disappear completely.
- **Enforce RFC 9113 §8.2.2:** Reject `Transfer-Encoding`, `Connection`, `Upgrade`, and any `\r`/`\n`/`\x00` inside HTTP/2 header names or values.
- **Recompute `Content-Length` on downgrade:** Never pass client `Content-Length` verbatim unless it matches the exact reassembled `DATA` payload size (or strip and re-emit from buffered body length).
- **Never pool dirty H1.1 sockets:** Close backend connections immediately on any `400` framing error to prevent cross-user request queue poisoning and cache poisoning.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/linux/suimaid.gif)

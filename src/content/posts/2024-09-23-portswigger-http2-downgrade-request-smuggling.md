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
readingTime: 7
---

HTTP/2 was supposed to kill request smuggling for good. By replacing newline-delimited HTTP/1.1 text streams with binary, length-prefixed `HEADERS` and `DATA` frames and explicit `END_STREAM` flags, RFC 9113 leaves zero ambiguity about where one request stops and the next starts—at least on a single HTTP/2 hop.

The ambiguity comes roaring back the moment a CDN, WAF, or ingress load balancer terminates HTTP/2 at the edge and **downgrades** traffic to HTTP/1.1 over a pooled, keep-alive TCP socket to an origin server. Whenever the proxy relies on binary frame lengths to read the client's body while forwarding attacker-controlled framing headers into the HTTP/1.1 byte stream, the frontend and backend disagree on request boundaries—turning one user's body bytes into the prefix of the next victim's HTTP request.

![Suisei Linux](/assets/images/aboutme/suisei.gif)

---

## How Binary Framing Collides with Pooled HTTP/1.1 Sockets

In native HTTP/2 (RFC 9113), `Transfer-Encoding` is forbidden (§8.2.2) because framing is handled natively by `DATA` frame length fields, and `Content-Length` is optional—valid only if it matches the exact total byte length of the `DATA` frames before `END_STREAM`. Meanwhile, HPACK encodes header names and values as length-prefixed binary strings, meaning bytes like `\r` (`0x0d`), `\n` (`0x0a`), or spaces inside `:path` are structurally representable at the wire layer unless an HTTP semantics validator explicitly rejects them.

When an edge proxy translates that stream onto a persistent HTTP/1.1 origin connection shared across many users, any discrepancy between the proxy's `DATA` frame boundary and the origin's HTTP/1.1 parser leaves leftover bytes sitting in the backend's TCP receive buffer:

```text
[Client -> Edge (HTTP/2 Binary Frames)]
  HEADERS: :method=POST, :path=/, content-length=0
  DATA:    "GET /admin HTTP/1.1\r\nHost: internal\r\n\r\n"  (END_STREAM=1)

[Edge -> Origin (Downgraded HTTP/1.1 Pooled TCP Socket)]
  POST / HTTP/1.1\r\n
  Host: app.example\r\n
  Content-Length: 0\r\n\r\n
  GET /admin HTTP/1.1\r\nHost: internal\r\n\r\n   ◄── Origin stops at CL=0; parses remainder as Req #2!
                                                       (or prepends it to Victim's next request)
```

Across PortSwigger's HTTP/2 labs and real reverse-proxy CVEs, five downgrade vectors show up repeatedly:

- **`H2.CL` Desync:** The edge proxy streams `DATA` frames up to `END_STREAM`, yet forwards a client-supplied `content-length: 0` header verbatim into HTTP/1.1. The origin stops reading after 0 body bytes and treats the remaining `DATA` bytes as the start of Request #2 (request smuggling) or waits for more bytes while poisoning the next user's response (response queue poisoning).
- **`H2.TE` Desync & `TE: trailers` Nuance:** RFC 9113 §8.2.2 forbids `Transfer-Encoding` outright and allows `te` **only** when its exact value is `trailers` (required by gRPC). If a proxy fails to reject `transfer-encoding: chunked`—or drops case/whitespace edge cases before serializing—the HTTP/1.1 backend obeys chunked framing, halts at `0\r\n\r\n`, and parses anything after the terminating chunk as a fresh request.
- **HTTP/2 CRLF & Request-Line Injection:** Because HPACK header values and pseudo-headers (`:method`, `:path`, `:authority`) are binary-framed, failing to reject `\r`, `\n`, `\x00`, or spaces inside `:method`/`:path` lets an attacker inject raw HTTP/1.1 headers—or an entire second request line—during text serialization.
- **`Host` vs. `:authority` Mismatches:** Sending conflicting `:authority` and `Host` headers can route the edge proxy to one virtual host (or cache key) while the HTTP/1.1 backend reads the other header, enabling cache poisoning and routing bypasses without even smuggling a second request.
- **Request Tunneling via `HEAD` or `CONNECT`:** Even when pooled backend connections are not shared across users, a translating proxy that misreads `Content-Length` on a bodyless `HEAD` response (or allows `CONNECT` / upgrade tunneling without strict isolation) can desynchronize responses inside a single client connection—leaking internal response headers or poisoning web caches.

---

## Eliminating Downgrades: End-to-End HTTP/2 & Strict Edge Rules

The cleanest structural fix is eliminating the HTTP/2-to-HTTP/1.1 translation layer altogether by running **end-to-end HTTP/2** from the edge proxy to your origin (`alpn h2` over mTLS, or `h2c` inside an authenticated service mesh). When both hops speak binary framing, there is no text stream to desynchronize.

In Envoy, enable upstream HTTP/2 and strict RFC 9113 header validation simultaneously so malformed messages trigger an immediate stream reset (`RST_STREAM`) before touching an upstream socket:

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

Notice three settings working together: `allow_connect: false` closes off HTTP/2 `CONNECT` tunneling unless explicitly required; `headers_with_underscores_action: REJECT_REQUEST` blocks underscore/hyphen normalization differentials; and `stream_error_on_invalid_http_message: true` guarantees malformed HTTP/2 streams fail closed with `RST_STREAM` instead of silently stripping or normalizing ambiguous headers across multi-tier proxy chains.

---

## Reference HTTP/2-to-HTTP/1.1 Translator Firewall

When an upstream dependency forces you to downgrade to HTTP/1.1 (for example, legacy Nginx `proxy_pass` HTTP upstreams, which default to HTTP/1.0/1.1, or older application servers behind a custom Go/Python/Rust gateway), the translating proxy **must** validate RFC 9113 rules before serializing a single byte to the backend socket:

```python
FORBIDDEN_H2_HEADERS = frozenset({
    "connection",
    "proxy-connection",
    "keep-alive",
    "transfer-encoding",
    "upgrade",
    "te",  # only "trailers" is legal per RFC 9113 §8.2.2
})

def validate_h2_before_downgrade(
    pseudo_headers: dict[str, str],
    headers: list[tuple[str, str]],
    body_bytes: bytes,
) -> None:
    # Check pseudo-headers (:method, :path, :authority) for whitespace or CRLF
    for pname, pval in pseudo_headers.items():
        if any(ch in pval for ch in ("\r", "\n", "\x00")) or (pname in (":method", ":path") and " " in pval):
            raise ValueError(f"Unsafe pseudo-header {pname}: {pval!r}")

    cl_values: list[str] = []
    host_values: list[str] = []

    for raw_name, raw_val in headers:
        if any(ch in raw_name for ch in ("\r", "\n", "\x00")) or raw_name != raw_name.lower():
            raise ValueError(f"Malformed HTTP/2 header name: {raw_name!r}")
        if any(ch in raw_val for ch in ("\r", "\n", "\x00")):
            raise ValueError(f"CRLF/NUL injection detected in header {raw_name!r}")

        if raw_name in FORBIDDEN_H2_HEADERS:
            if not (raw_name == "te" and raw_val.strip().lower() == "trailers"):
                raise ValueError(f"Forbidden connection-specific header: {raw_name}")
        elif raw_name == "content-length":
            cl_values.append(raw_val.strip())
        elif raw_name == "host":
            host_values.append(raw_val.strip())

    if host_values and ":authority" in pseudo_headers:
        if len(set(host_values)) > 1 or host_values[0].lower() != pseudo_headers[":authority"].lower():
            raise ValueError("Mismatched :authority and Host headers")

    if cl_values:
        if len(set(cl_values)) > 1 or not cl_values[0].isdigit():
            raise ValueError("Conflicting or non-numeric Content-Length")
        if int(cl_values[0]) != len(body_bytes):
            raise ValueError(
                f"Content-Length {cl_values[0]} mismatches DATA length {len(body_bytes)}"
            )
```

Notice the `:authority` vs. `Host` consistency check and the space check inside `:method` / `:path`. When buffering small/medium payloads during downgrade, an even safer pattern is stripping the incoming `Content-Length` and re-computing `Content-Length: len(body_bytes)` directly from the reassembled `DATA` buffer, while stripping `te: trailers` before serializing to an HTTP/1.1 origin that does not speak gRPC.

---

## Testing Downgrade Defenses with `curl`, `openssl`, & `tshark`

Verify two things in staging: first, confirm whether your edge-to-origin link actually negotiates `h2` via ALPN; second, send explicit `H2.CL` and `H2.TE` probes to verify the edge fails closed with `400` or `RST_STREAM`:

```bash
# 1. Confirm whether the upstream origin negotiates HTTP/2 via ALPN
openssl s_client -connect origin.internal:443 -alpn h2 </dev/null 2>/dev/null | grep -i "ALPN protocol"

# 2. Verify Transfer-Encoding is rejected at the HTTP/2 edge
curl -sk --http2 -i -X POST https://staging.example.internal/health \
  -H "Transfer-Encoding: chunked" \
  --data $'0\r\n\r\n'

# 3. Verify mismatched Content-Length is rejected rather than downgraded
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

Keep in mind that `curl` itself normalizes or blocks some malformed raw HTTP/2 frames (such as raw `\r\n` inside header values or duplicate `:path` pseudo-headers). For deep protocol fuzzing during proxy upgrades, run `h2spec` or Python `h2` frame tests directly against your staging ingress, and inspect decrypted staging captures with `tshark -Y "http2.headers or http2.rst_stream or http.request"` to verify whether suspicious frames are reset at the edge or leaking onto the backend HTTP/1.1 socket.

---

## Backend Socket Hygiene & Detection

- **Never return a dirty HTTP/1.1 connection to the pool:** Whenever an HTTP/1.1 origin returns `400 Bad Request` (or `413`/`431`) on a framing or header error, **close that upstream TCP connection immediately** (`Connection: close` / pool eviction). Any unconsumed bytes left in the socket buffer would otherwise poison the next user's request.
- **Disable backend connection reuse if you cannot fix an intermediate downgrade:** On legacy gateways that lack strict RFC 9113 checks, disabling keep-alive pooling to HTTP/1.1 origins eliminates cross-user desync at the cost of extra TCP/TLS handshakes while you migrate to `h2` upstream.
- **Alert on smuggling telemetry:** Watch edge logs for spikes in HTTP/2 `RST_STREAM` (`PROTOCOL_ERROR`), `400` responses containing `transfer-encoding` on HTTP/2 listeners, and anomalous `Content-Length` mismatch rejections—those signatures capture active `H2.CL`/`H2.TE` scanning in real time.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/linux/suimaid.gif)

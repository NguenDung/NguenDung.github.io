---
title: "PortSwigger — Request Smuggling (CL.TE / TE.CL / TE.TE) Proxy Hardening"
description: "Rejecting ambiguous Content-Length + Transfer-Encoding requests at the edge — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-12-08"
slug: "portswigger-http-request-smuggling-te-te-defense"
category: "Web"
series: "portswigger"
seriesOrder: 21
difficulty: "Advanced"
tags: ["portswigger", "web", "request-smuggling", "http"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 7
---

Open `tshark` on an upstream keep-alive pool during a framing desync and you will see something deeply unsettling: a legitimate user's `GET /me` hits the wire cleanly, yet the application server responds to `POST /internal/debug`—a request that never appeared in the edge access log for that TCP stream. HTTP/1.1 connection reuse is supposed to save TLS handshakes and socket churn, but the moment two hops disagree on where one message ends and the next begins, a shared upstream socket becomes a cross-tenant blender.

![Suisei Intro](/assets/images/homelab/Suiw.gif)

---

## The Shared Keep-Alive Socket Problem

HTTP/1.1 is strictly sequential on a single TCP connection, and it gives senders two incompatible ways to declare message length: `Content-Length` (exact byte count) and `Transfer-Encoding: chunked` (hexadecimal chunk sizes terminated by `0\r\n\r\n`). Under **RFC 9112 §6.3**, if both headers appear in the same request, `Transfer-Encoding` overrides `Content-Length`, and intermediaries are advised to reject the message with `400 Bad Request` rather than guess.

In practice, reverse proxies and origin servers often ship with subtle parser discrepancies:

```text
Client A (malformed) ──▶ [ Edge Proxy ] ═══ shared keep-alive TCP ═══▶ [ Origin Server ]
                            reads CL=4                                    reads TE: chunked
                            forwards 4B +                                 stops at 0\r\n\r\n;
                            trailing bytes                                leaves remainder
                                                                          buffered in recv()
                                                                                │
Client B (innocent)  ──▶ [ Edge Proxy ] ═══ same upstream socket ═══════════════▼
                            forwards GET /me ──▶ Origin prepends buffered bytes to Client B!
```

Three classic desynchronization patterns emerge from that parser split:

- **CL.TE:** The edge honors `Content-Length` while the origin parses `Transfer-Encoding: chunked`. Any bytes after the origin's `0\r\n\r\n` terminator remain unread in the kernel socket buffer and become the prefix of the next caller's request.
- **TE.CL:** The edge reads chunked frames while the origin trusts `Content-Length`. If the declared `Content-Length` stops short of the full chunked body, the trailing bytes inside the final chunk spill onto the pipeline for the next request.
- **TE.TE (Obfuscated `Transfer-Encoding`):** Both hops implement `Transfer-Encoding`, yet one hop fails to recognize a mutated header—trailing whitespace, non-standard casing, line folding (`obs-fold`), duplicate headers, or comma-separated tokens—and quietly falls back to `Content-Length`.
- **H2.CL and H2.TE Downgrades:** Even when clients speak HTTP/2 to the CDN, edges that translate HTTP/2 to HTTP/1.1 upstream can introduce smuggling if they copy a malformed HTTP/2 `content-length` header verbatim or fail to strip injected `Transfer-Encoding` headers during protocol downgrade.

---

## Dissecting Obfuscated Transfer-Encoding and Timing Probes

Consider a staging setup where the edge proxy checks `Transfer-Encoding` with a naive exact or substring check, while the upstream application server takes the last header value or rejects duplicates inconsistently. An adversarial TE.TE probe looks like this on the wire:

```http
POST /health HTTP/1.1
Host: lab-origin.internal
Content-Type: application/x-www-form-urlencoded
Content-Length: 4
Transfer-Encoding: chunked
Transfer-Encoding: identity

5e
POST /internal/debug HTTP/1.1
Host: lab-origin.internal
Content-Length: 12

probe=desync
0


```

Trace the byte stream hop by hop:
1. Suppose the edge proxy sees `Transfer-Encoding: chunked` on the first header line, reads until `0\r\n\r\n`, and forwards the whole block upstream over a pooled HTTP/1.1 socket.
2. The origin processes the duplicate `Transfer-Encoding: identity`, treats `chunked` as inactive, and falls back to `Content-Length: 4`. It consumes only `5e\r\n` (4 bytes) as the body of `POST /health` and leaves `POST /internal/debug HTTP/1.1...` sitting unread on the connection.
3. The very next visitor assigned to that idle keep-alive socket sends `GET /account/summary HTTP/1.1`, and the origin parses their cookies and headers as part of the smuggled `POST /internal/debug` body.

Note the extra blank lines after `0`: in chunked encoding, a terminal chunk is `0\r\n\r\n`. If `Content-Length` is wrong by even a single `\r\n`, the backend either stalls waiting for body bytes or throws a parse error on the next request.

During authorized assessments, you never test this by poisoning live traffic. Instead, use **differential timing probes**: send an intentionally incomplete chunk (`1\r\nZ\r\nQ`) paired with a small `Content-Length`. If the edge uses `Content-Length` and forwards the whole thing while the origin waits forever for a terminating `0\r\n\r\n`, the socket times out after the origin's read timeout—confirming `CL.TE` without corrupting another user's session.

---

## Hardening the Edge: Nginx, HAProxy, and HTTP/2 Upgrades

Chasing individual header obfuscations (`xchunked`, `Transfer-Encoding:\tchunked`, `Transfer-Encoding : chunked`, `obs-fold`) with regex blocklists fails because HTTP parsers have decades of edge-case quirks. The durable fix has two parts: speak **HTTP/2 end-to-end** to upstream services whenever possible (binary `DATA` frames eliminate text-based length ambiguity), and enforce strict RFC 9112 rejection at every HTTP/1.1 boundary.

In **Nginx**, harden invalid header handling and explicitly reject requests carrying both `Content-Length` and `Transfer-Encoding` before `proxy_pass`:

```nginx
# /etc/nginx/conf.d/smuggling-hardening.conf
server {
    listen 443 ssl http2;
    server_name app.example.internal;

    # Reject obs-fold, underscores, and malformed header names early
    ignore_invalid_headers on;
    underscores_in_headers off;

    location / {
        proxy_http_version 1.1;
        proxy_set_header Connection "";

        # Reject requests carrying both framing headers at the edge
        set $framing_flags "";
        if ($http_transfer_encoding != "") {
            set $framing_flags "TE";
        }
        if ($http_content_length != "") {
            set $framing_flags "${framing_flags}+CL";
        }
        if ($framing_flags = "TE+CL") {
            return 400;
        }

        proxy_pass http://app_backend;
    }
}
```

Wait—notice one subtle Nginx detail: Nginx normalizes certain duplicate headers internally before `$http_*` variables are evaluated, and `ignore_invalid_headers on` drops headers containing invalid characters rather than returning `400` in every situation. If you run **HAProxy 2.4+** at the front tier, its strict HTX representation already rejects ambiguous `Content-Length` / `Transfer-Encoding` combinations by default unless someone turned on `option accept-invalid-http-request` during a legacy migration. Lock that down explicitly and require canonical `chunked`:

```haproxy
frontend https_in
    bind :443 ssl crt /etc/ssl/private/edge.pem alpn h2,http/1.1
    mode http

    # Deny dual CL+TE, duplicate framing headers, or non-canonical TE tokens
    acl has_cl req.hdr_cnt(Content-Length) ge 1
    acl multi_cl req.hdr_cnt(Content-Length) gt 1
    acl has_te req.hdr_cnt(Transfer-Encoding) ge 1
    acl multi_te req.hdr_cnt(Transfer-Encoding) gt 1
    acl valid_te req.hdr(Transfer-Encoding) -m str chunked

    http-request deny deny_status 400 if multi_cl or multi_te
    http-request deny deny_status 400 if has_cl has_te
    http-request deny deny_status 400 if has_te !valid_te
```

Also audit application runtimes behind the proxy. In **Node.js**, never pass `--insecure-http-parser` in production systemd units or Docker entrypoints; it disables llhttp's strict `CL+TE` and whitespace checks. In **Envoy** or AWS ALB/CloudFront edges terminating HTTP/2 and downgrading to HTTP/1.1, verify `h2` header validation rejects uppercase header names, embedded `\r\n`, and mismatched `:authority` / `Host` values before re-serializing upstream.

Two subtler HTTP/1.1 edge cases deserve attention during architecture reviews:

- **Hop-by-hop `Connection` header abuse:** Under RFC 9110 §7.6.1, any header name listed inside `Connection:` must be stripped by intermediaries before forwarding. Misconfigured proxies that strip `Transfer-Encoding` or `Content-Length` if a client includes `Connection: Transfer-Encoding` (or `Connection: Content-Length`) can manufacture a desync on demand against an otherwise compliant backend. Reject requests that list framing headers inside `Connection`.
- **`GET` / `HEAD` bodies and response-queue poisoning:** Even read-only `GET` requests carrying a non-zero `Content-Length` or `Transfer-Encoding: chunked` should be rejected (`400`) unless an API explicitly requires them. Leftover bytes from a smuggled request can otherwise desynchronize *responses* on the upstream pool—causing User B to receive User A's authenticated JSON payload (**response queue poisoning**).

---

## Verification With Raw Sockets and Packet Capture

High-level HTTP clients like `curl` (by default) and Python's `requests` sanitize headers or recompute `Content-Length` before touching the socket, which hides smuggling regressions. Always test staging proxies with raw TCP sockets or `openssl s_client` in CI:

```python
import socket

CASES = {
    "dual_cl_te": (
        b"POST / HTTP/1.1\r\nHost: localhost\r\n"
        b"Content-Length: 4\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n"
    ),
    "duplicate_te": (
        b"POST / HTTP/1.1\r\nHost: localhost\r\n"
        b"Transfer-Encoding: chunked\r\nTransfer-Encoding: identity\r\n\r\n0\r\n\r\n"
    ),
    "space_before_colon": (
        b"POST / HTTP/1.1\r\nHost: localhost\r\n"
        b"Transfer-Encoding : chunked\r\nContent-Length: 5\r\n\r\n0\r\n\r\n"
    ),
    "tab_obfuscated_te": (
        b"POST / HTTP/1.1\r\nHost: localhost\r\n"
        b"Transfer-Encoding:\tchunked\r\n\r\n0\r\n\r\n"
    ),
    "xchunked_token": (
        b"POST / HTTP/1.1\r\nHost: localhost\r\n"
        b"Transfer-Encoding: xchunked\r\nContent-Length: 5\r\n\r\n0\r\n\r\n"
    ),
}

def check_edge(host: str, port: int = 8080) -> None:
    for name, payload in CASES.items():
        with socket.create_connection((host, port), timeout=3) as sock:
            sock.sendall(payload)
            status_line = sock.recv(128).split(b"\r\n", 1)[0].decode("ascii", "replace")
            print(f"[{name}] -> {status_line}")
            assert " 400 " in status_line, f"Expected 400 for {name}, got {status_line}"

if __name__ == "__main__":
    check_edge("127.0.0.1", 8080)
```

When debugging a suspected discrepancy between the edge and origin in a test environment, capture the upstream loopback or pod interface directly to verify what actually crossed the second hop:

```bash
# Inspect upstream HTTP/1.1 framing headers and pipelined requests on port 8080
sudo tshark -i lo -f "tcp port 8080" -Y "http.request" \
  -T fields -e frame.number -e tcp.stream -e http.request.method -e http.request.uri -e http.content_length -e http.transfer_encoding
```

Healthy staging output from the Python suite rejects every malformed probe at the edge:

```text
[dual_cl_te] -> HTTP/1.1 400 Bad Request
[duplicate_te] -> HTTP/1.1 400 Bad Request
[space_before_colon] -> HTTP/1.1 400 Bad Request
[tab_obfuscated_te] -> HTTP/1.1 400 Bad Request
[xchunked_token] -> HTTP/1.1 400 Bad Request
```

---

## Production Telemetry and Rollout Guardrails

- **Prefer end-to-end HTTP/2:** Upgrade `proxy_pass` and ingress-to-service links to HTTP/2 (or gRPC) wherever the backend supports it, and disable HTTP/2-to-HTTP/1.1 connection reuse across different trust zones if an older backend forces HTTP/1.1.
- **Reject instead of normalizing:** Never strip one of two conflicting headers and forward the other downstream; return `400 Bad Request` and close the client TCP connection (`Connection: close`) immediately.
- **Alert on edge framing errors:** Watch HAProxy `PR--` / `PH--` termination codes and Nginx `400` status spikes alongside upstream `client prematurely closed connection` or `upstream sent invalid chunked response` errors. Sudden bursts on a single IP or ASN usually indicate automated smuggling scanners probing your proxy stack.

---

## Thanks for reading!

Keep your sockets tidy and your headers unambiguous — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)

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
readingTime: 5
---

Konnichiwa — **SuiiKawaii** here! 💙☄️ HTTP/1.1 connection reuse is one of those deceptively simple optimizations that turns into a multi-tenant nightmare the moment two proxies disagree on where one message ends and the next begins. Today we're diving into **Request Smuggling (CL.TE / TE.CL / TE.TE)** from the PortSwigger Web Security curriculum and walking through how to harden reverse proxies so ambiguous framing never leaves the edge.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## Why Front-End and Back-End Parsers Disagree

HTTP/1.1 allows two mutually incompatible ways to delimit a request body: `Content-Length` (byte count) and `Transfer-Encoding: chunked` (hex-length-prefixed frames terminated by `0\r\n\r\n`). Under **RFC 9112 §6.3**, if both headers appear in the same message, `Transfer-Encoding` overrides `Content-Length`, and intermediaries are strongly advised to reject the request with `400 Bad Request` rather than forward it upstream.

Desynchronization happens when an edge reverse proxy and an upstream application server apply different precedence rules or tolerate malformed header syntax:

- **CL.TE:** The front-end honors `Content-Length`, while the back-end parses `Transfer-Encoding: chunked`. Everything past the back-end's `0\r\n\r\n` terminator stays buffered on the shared upstream TCP socket and prepends the next user's request.
- **TE.CL:** The front-end reads chunked frames, while the back-end trusts `Content-Length`. Any trailing bytes inside the last chunk spill over into the next pipeline slot.
- **TE.TE (Obfuscated `Transfer-Encoding`):** Both hops ostensibly support `Transfer-Encoding`, yet one parser ignores a mutated header—such as trailing whitespace, non-standard capitalization, line-folding, or a second `Transfer-Encoding` header—and falls back to `Content-Length`.

---

## Anatomizing a TE.TE Desynchronization Probe

Consider an upstream test rig where the edge proxy performs case-sensitive substring matching on `"chunked"`, whereas the origin server splits comma-separated tokens or takes the first header value. A malformed lab probe looks like this:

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

In this **TE.TE** mismatch:
1. If the edge proxy picks the second `Transfer-Encoding: identity` (or ignores `Transfer-Encoding` because of duplicate headers) and switches to `Content-Length: 4`, it only forwards `5e\r\n`—leaving the embedded `POST /internal/debug` request truncated—or conversely, if the edge sees `chunked` while the origin falls back to `Content-Length: 4` (`5e\r\n`), the remaining bytes (`POST /internal/debug...`) sit unread on the keep-alive socket.
2. When a legitimate visitor's request arrives immediately afterward over the same pooled backend connection, the origin glues the visitor's headers onto the smuggled prefix.

In authorized lab audits, defenders detect framing drift safely via timing checks (sending an incomplete chunk with mismatched `Content-Length` and observing whether the origin stalls waiting for missing bytes) rather than poisoning live traffic.

---

## Edge Hardening: Rejecting Ambiguity Before Forwarding

Patching individual header quirks (`xchunked`, tab-separated colons, obs-fold) with regex blocklists is a losing game. Instead, enforce strict RFC 9112 framing at the edge and speak **HTTP/2** end-to-end wherever upstream supports it, since HTTP/2 replaces text framing with binary `DATA` frames.

For edges that must terminate HTTP/1.1, **HAProxy** (`option http-buffer-request` + strict HTTP parsing) and **Nginx** provide strong defaults when configured explicitly without permissive workarounds:

```nginx
# /etc/nginx/conf.d/smuggling-hardening.conf
server {
    listen 443 ssl http2;
    server_name app.example.internal;

    # Reject obs-fold, underscores, and malformed header syntax early
    ignore_invalid_headers on;
    underscores_in_headers off;

    # Prefer HTTP/2 or strict HTTP/1.1 framing to upstream
    location / {
        proxy_http_version 1.1;
        proxy_set_header Connection "";

        # Strip or reject requests carrying both framing headers
        if ($http_transfer_encoding != "") {
            set $has_te 1;
        }
        if ($http_content_length != "") {
            set $has_cl 1;
        }
        if ($has_te$has_cl = "11") {
            return 400;
        }

        proxy_pass http://app_backend;
    }
}
```

When using **HAProxy 2.4+** (which uses the strict HTX internal representation by default), verify you have **not** enabled `option accept-invalid-http-request`, and pair it with an explicit ACL dropping duplicate or non-canonical `Transfer-Encoding` headers:

```haproxy
frontend https_in
    bind :443 ssl crt /etc/ssl/private/edge.pem alpn h2,http/1.1
    mode http

    # Deny dual CL+TE or duplicate Transfer-Encoding headers at the edge
    acl has_cl req.hdr_cnt(Content-Length) ge 1
    acl multi_cl req.hdr_cnt(Content-Length) gt 1
    acl has_te req.hdr_cnt(Transfer-Encoding) ge 1
    acl multi_te req.hdr_cnt(Transfer-Encoding) gt 1
    acl valid_te req.hdr(Transfer-Encoding) -m str chunked

    http-request deny deny_status 400 if multi_cl or multi_te
    http-request deny deny_status 400 if has_cl has_te
    http-request deny deny_status 400 if has_te !valid_te
```

Notice how `valid_te` insists on the exact lowercase token `chunked` rather than substring matching, closing off `Transfer-Encoding: xchunked`, `chunked, identity`, and whitespace-padded variants in one rule.

---

## Automated Framing Regression Suite

Every proxy upgrade or CDN rule change should pass a raw-TCP framing suite in CI so parser regressions cannot slip back into production. Below is a compact Python verification script that opens raw sockets against a staging endpoint and asserts `400 Bad Request` across CL+TE, duplicate TE, and obfuscated TE cases:

```python
import socket

CASES = {
    "dual_cl_te": (
        b"POST / HTTP/1.1\r\nHost: localhost\r\n"
        b"Content-Length: 4\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n"
    ),
    "duplicate_te": (
        b"POST / HTTP/1.1\r\nHost: localhost\r\n"
        b"Transfer-Encoding: chunked\r\nTransfer-Encoding: cow\r\n\r\n0\r\n\r\n"
    ),
    "space_before_colon": (
        b"POST / HTTP/1.1\r\nHost: localhost\r\n"
        b"Transfer-Encoding : chunked\r\nContent-Length: 5\r\n\r\n0\r\n\r\n"
    ),
    "tab_obfuscated_te": (
        b"POST / HTTP/1.1\r\nHost: localhost\r\n"
        b"Transfer-Encoding:\tchunked\r\n\r\n0\r\n\r\n"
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

Expected output against a properly hardened staging proxy:

```text
[dual_cl_te] -> HTTP/1.1 400 Bad Request
[duplicate_te] -> HTTP/1.1 400 Bad Request
[space_before_colon] -> HTTP/1.1 400 Bad Request
[tab_obfuscated_te] -> HTTP/1.1 400 Bad Request
```

---

## Edge Proxy Rollout Checklist

- **Enforce HTTP/2 upstream where supported:** Binary framing eliminates `Content-Length`/`Transfer-Encoding` ambiguity at the origin hop (just ensure HTTP/2-to-HTTP/1.1 downgrades validate framing strictly).
- **Reject, never normalize silently:** Return `400 Bad Request` whenever both `Content-Length` and `Transfer-Encoding` appear, when `Content-Length` values differ, or when `Transfer-Encoding` is anything other than canonical `chunked`.
- **Disable unsafe parser flags:** Audit HAProxy, Nginx, Apache, and Node.js (`--insecure-http-parser`) configs to guarantee strict RFC 9112 parsing is enabled on every hop.
- **Monitor `400` bursts and socket resets:** Alert on sudden spikes in framing-error responses or orphaned upstream connections to catch scanning and misconfigured clients early.

---

## Thanks for reading!

Keep your sockets tidy and your headers unambiguous — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

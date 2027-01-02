---
title: "TryHackMe — SSRF Fundamentals: Blocking Internal & Metadata Pivots"
description: "Validating DNS resolution results against RFC 1918/link-local CIDRs and preventing DNS rebinding or redirect bypasses on server-side fetchers."
pubDate: "2024-07-20"
slug: "thm-ssrf-fundamentals-and-egress-allowlists"
category: "Web"
series: "tryhackme"
seriesOrder: 17
difficulty: "Intermediate"
tags: ["tryhackme","web","ssrf","networking","cloud-security"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! ✨ Server-Side Request Forgery (**SSRF**) shows up whenever an application fetches a user-supplied URL—whether for webhook delivery, link previews, PDF rendering, or remote image imports. Because that request originates *inside* the server's network namespace, a naive fetcher turns into an internal pivot against localhost admin ports and cloud metadata services. Let's look at why string blocklists fall apart and how to build an SSRF-resistant egress boundary.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

## Architecture & Threat Model

When your web backend runs inside a VPC or container network, it enjoys implicit network trust that external browsers lack: it can reach `127.0.0.1`, private RFC 1918 subnets (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), container DNS/control planes, and link-local cloud metadata (`169.254.169.254`).

An attacker does not need to craft malformed packets to exploit SSRF—simply supplying an unvalidated destination URL tricks the backend HTTP client into issuing requests across that internal trust boundary.

## Why Naive SSRF Filters Break

Most vulnerable implementations start with string checks such as `if "127.0.0.1" in url or "169.254" in url: reject()`. Those fail across four predictable vectors:

1. **Alternate IP Representations:** `http://2130706433/`, `http://0177.0.0.1/`, `http://0x7f.1/`, and `http://[::ffff:127.0.0.1]/` all resolve to loopback in `libcurl` and `getaddrinfo()` without containing the literal substring `127.0.0.1`.
2. **HTTP Redirect Pivots:** A validator checks `https://public.example.test/avatar.png` (which resolves to a legitimate public IP), passes it to `requests.get()`, and the remote server replies with a `302 Found` redirect straight to cloud metadata:

```http
HTTP/1.1 302 Found
Location: http://169.254.169.254/latest/meta-data/iam/security-credentials/
Content-Length: 0
```

3. **TOCTOU & DNS Rebinding:** If your validator resolves `evil.example` first and receives `93.184.216.34`, then lets the HTTP library perform a *second* DNS lookup milliseconds later (with `TTL=0`), the second answer can return `127.0.0.1`.
4. **URL Parser Differentials:** Ambiguous `userinfo` syntax like `https://allowed.com@127.0.0.1/` can trick regex host extractors into seeing `allowed.com` while the HTTP client connects to `127.0.0.1`.

## Safe Reference Implementation: Pin After Post-DNS Validation

A durable SSRF defense in application code must **(1)** enforce an explicit `https` scheme and domain allowlist where possible, **(2)** resolve DNS once, **(3)** reject every non-global IP range (including IPv4-mapped IPv6 addresses), **(4)** disable HTTP redirects, and **(5)** connect directly to the validated IP while preserving the `Host` header and TLS SNI:

```python
import ipaddress
import socket
from urllib.parse import urlparse
import http.client
import ssl

ALLOWED_HOSTS = {"hooks.partner-api.example", "cdn.trusted.example"}

def resolve_public_ip(hostname: str, port: int) -> str:
    infos = socket.getaddrinfo(hostname, port, type=socket.SOCK_STREAM)
    if not infos:
        raise ValueError("DNS resolution returned no records")

    for family, _, _, _, sockaddr in infos:
        raw_ip = sockaddr[0].split("%")[0]  # Strip IPv6 zone ID if present
        ip = ipaddress.ip_address(raw_ip)
        if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
            ip = ip.ipv4_mapped

        # Reject private, loopback, link-local (169.254/16), multicast, and reserved CIDRs
        if not ip.is_global or ip.is_multicast or ip.is_link_local or ip.is_loopback:
            raise ValueError(f"Blocked non-public address: {ip}")

    return infos[0][4][0].split("%")[0]

def safe_https_get(raw_url: str) -> tuple[int, bytes]:
    parsed = urlparse(raw_url)
    if parsed.scheme != "https" or parsed.username or parsed.password:
        raise ValueError("Only plain HTTPS URLs without userinfo are allowed")
    hostname = parsed.hostname
    if not hostname or hostname not in ALLOWED_HOSTS:
        raise ValueError("Destination host is not on the allowlist")

    target_ip = resolve_public_ip(hostname, 443)
    # Pin connection to target_ip so no second DNS lookup (rebinding) can occur
    ctx = ssl.create_default_context()
    with socket.create_connection((target_ip, 443), timeout=3.0) as raw_sock:
        with ctx.wrap_socket(raw_sock, server_hostname=hostname) as tls_sock:
            conn = http.client.HTTPSConnection(hostname, port=443, timeout=3.0)
            conn.sock = tls_sock
            path = parsed.path or "/"
            if parsed.query:
                path = f"{path}?{parsed.query}"
            conn.request("GET", path, headers={"Host": hostname, "User-Agent": "SafeFetcher/1.0"})
            resp = conn.getresponse()
            # Never follow 3xx redirects automatically
            if 300 <= resp.status < 400:
                raise ValueError(f"Redirects disabled (got HTTP {resp.status})")
            return resp.status, resp.read(1_048_576)
```

Notice how wrapping the pinned socket with `server_hostname=hostname` keeps TLS certificate verification intact while eliminating DNS rebinding completely.

## Defense in Depth: IMDSv2 & Network Egress Policy

Even with clean application validation, assume a third-party PDF or image library (like `wkhtmltopdf` or ImageMagick) might ignore your wrapper. Protect the infrastructure layer underneath:

```bash
# Require IMDSv2 session tokens and hop-limit=1 on EC2 instances
aws ec2 modify-instance-metadata-options \
  --instance-id i-0abc12345def67890 \
  --http-tokens required \
  --http-put-response-hop-limit 1 \
  --http-endpoint enabled
```

With `http-tokens required`, a simple `GET http://169.254.169.254/latest/meta-data/` without a `PUT`-issued `X-aws-ec2-metadata-token` header returns `401 Unauthorized`.

In Kubernetes or containerized deployments, pair IMDSv2 with an egress `NetworkPolicy` blocking RFC 1918 and link-local destinations from web-facing pods:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: web-fetcher-egress
spec:
  podSelector:
    matchLabels:
      app: webhook-fetcher
  policyTypes: ["Egress"]
  egress:
    - to:
        - ipBlock:
            cidr: 0.0.0.0/0
            except:
              - 10.0.0.0/8
              - 172.16.0.0/12
              - 192.168.0.0/16
              - 169.254.0.0/16
              - 127.0.0.0/8
      ports:
        - protocol: TCP
          port: 443
```

## Production Checklist

- **Prefer static allowlists:** Whenever an integration targets known partners or storage buckets, validate against an explicit domain allowlist rather than permitting arbitrary public URLs.
- **Pin resolved IPs and disable redirects:** Never let an HTTP client re-resolve DNS or chase `301`/`302`/`307` responses automatically.
- **Isolate untrusted fetchers:** Route outbound webhook traffic through a dedicated egress proxy (or `NetworkPolicy`-restricted worker) and mandate IMDSv2 across all cloud instances.

Until next time — **Otsumachi!! 💙☄️✨**

![Wah](/assets/images/krypton/sui.gif)

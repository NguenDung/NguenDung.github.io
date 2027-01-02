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
readingTime: 6
---

Pass `https://trusted.example#@127.0.0.1/` into two different URL parsers and one might read `trusted.example` as the host while `libcurl` or a backend HTTP client dials `127.0.0.1`. Server-Side Request Forgery (**SSRF**) bugs thrive in that exact gap between how an application *validates* a URL and how its resolver, socket layer, and redirect engine *fetch* it. Whenever a service accepts a URL for webhooks, link unfurling, PDF generation, or avatar imports, it hands an external caller a network pivot inside the server's own trust zone.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

## The Trust Boundary Inside Your VPC

Once a request lands on an application server inside a VPC or Kubernetes cluster, that backend holds network reachability that no external browser has: it can speak to loopback (`127.0.0.1`), RFC 1918 private networks (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), VPC DNS resolvers (`169.254.169.253`), internal admin panels, and link-local cloud metadata (`169.254.169.254`).

```text
External Caller                  App Pod / EC2 (Trusted Network)
  POST /preview?url=...  ------> [ URL Validator ]
                                        |
                                        v  (outbound socket)
                        +---------------+---------------+
                        |                               |
                        v (intended)                    v (SSRF pivot)
               Public Webhook API          127.0.0.1:8080 (Admin UI)
                                           169.254.169.254 (IMDS IAM creds)
                                           10.0.4.12:6379 (Internal Redis)
```

Even **blind SSRF**—where the HTTP response body is never echoed back to the caller—leaks internal port states via response latency (`ECONNREFUSED` vs SYN timeout) and can still mutate internal services through unauthenticated `GET` endpoints or protocol smuggling. Full-response SSRF goes straight for cloud IAM role credentials on metadata endpoints. On AWS EC2 with legacy IMDSv1 enabled, a single unauthenticated `GET` to `http://169.254.169.254/latest/meta-data/iam/security-credentials/<role>` returns temporary `AccessKeyId`, `SecretAccessKey`, and `Token` JSON straight in the response body. GCP (`Metadata-Flavor: Google`) and Azure (`Metadata: true`) defend against plain `<img>` or redirect-based fetches by requiring a custom static header, whereas AWS IMDSv2 enforces a two-step `PUT` token handshake that standard HTTP redirects cannot forge.

## Four Ways Naive Blocklists Break

Most vulnerable fetchers start with substring or regex checks such as `if "127.0.0.1" in url or "169.254" in url: reject()`. In practice, those break across four distinct mechanics:

1. **Alternate IP Representations & IPv6 Transition Addresses:** `inet_aton()` and `libcurl` happily normalize `http://2130706433/` (32-bit decimal), `http://0177.0.0.1/` (octal), `http://0x7f.1/` (hex + shorthand), and `http://0.0.0.0/` (which Linux routes straight to loopback!). IPv6 adds `[::ffff:127.0.0.1]` (IPv4-mapped IPv6), `[::1]`, and NAT64 prefixes (`64:ff9b::169.254.169.254`). Furthermore, dual-stack clients implementing Happy Eyeballs (`RFC 8305`) race `AAAA` and `A` lookups in parallel, so validating only `AF_INET` records leaves an internal `AAAA` pivot wide open.
2. **Parser Differentials (WHATWG vs RFC 3986):** `userinfo` syntax (`https://allowed.com@127.0.0.1/`), backslashes (`https://allowed.com\@127.0.0.1/`), and inconsistent fragment/authority handling cause one parser (e.g., a regex or Python's `urllib.parse`) to extract `allowed.com` while a downstream client (`curl`, Go, or headless Chromium) connects to `127.0.0.1`. Even Unicode IDNA punycode normalization differences or trailing DNS dots (`127.0.0.1.` or `internal.corp.`) can slip past brittle string matching.
3. **HTTP Redirects and Non-HTTP Schemes:** A validator checks `https://public.example.test/avatar.png` (legitimate public IP), passes it to an HTTP client with `follow_redirects=True`, and the remote server responds with a `302 Found` or `307 Temporary Redirect` straight to cloud metadata:

```http
HTTP/1.1 302 Found
Location: http://169.254.169.254/latest/meta-data/iam/security-credentials/
Content-Length: 0
```

If the fetcher uses `libcurl` or a headless browser without restricting protocols (`CURLOPT_PROTOCOLS`), redirects or direct inputs can also pivot into `file:///etc/passwd`, `gopher://127.0.0.1:6379/_INFO`, or `dict://`.

4. **TOCTOU & DNS Rebinding:** If your validator calls `getaddrinfo("evil.example")`, sees `93.184.216.34`, approves the URL, and then passes the *hostname* string to `requests.get()`, the underlying `urllib3` connection pool executes a *second* DNS lookup inside `create_connection()`. With `TTL=0`, an attacker's authoritative nameserver returns `93.184.216.34` on query #1 and `127.0.0.1` milliseconds later on query #2. Even when using custom `HTTPAdapter` hooks, checking `sock.getpeername()` right before writing HTTP bytes catches unexpected `/etc/hosts` overrides or container mDNS fallbacks.

## Pinning Connections After Post-DNS Validation

A durable application-layer defense must **(1)** enforce an explicit `https` scheme without credentials (`username`/`password`), **(2)** match against a strict host allowlist where business logic allows, **(3)** resolve DNS once and inspect *every* returned address (including unwrapped IPv4-mapped IPv6 and CGNAT `100.64.0.0/10`), **(4)** disable HTTP redirects, and **(5)** connect directly to the validated IP while keeping TLS SNI and the `Host` header set to the original hostname:

```python
import http.client
import ipaddress
import socket
import ssl
from urllib.parse import urlparse

ALLOWED_HOSTS = {"hooks.partner-api.example", "cdn.trusted.example"}
CGNAT_NET = ipaddress.ip_network("100.64.0.0/10")

def is_routable_public_ip(raw_ip: str) -> bool:
    ip = ipaddress.ip_address(raw_ip.split("%")[0])  # Strip IPv6 zone ID
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    if isinstance(ip, ipaddress.IPv4Address) and ip in CGNAT_NET:
        return False
    return ip.is_global and not (
        ip.is_private or ip.is_loopback or ip.is_link_local
        or ip.is_multicast or ip.is_reserved or ip.is_unspecified
    )

def resolve_public_ip(hostname: str, port: int) -> str:
    infos = socket.getaddrinfo(hostname, port, type=socket.SOCK_STREAM)
    if not infos:
        raise ValueError("DNS resolution returned no records")

    # Validate every A/AAAA record returned, not just the first entry
    validated = []
    for _, _, _, _, sockaddr in infos:
        raw_ip = sockaddr[0].split("%")[0]
        if not is_routable_public_ip(raw_ip):
            raise ValueError(f"Blocked non-public address: {raw_ip}")
        validated.append(raw_ip)
    return validated[0]

def safe_https_get(raw_url: str) -> tuple[int, bytes]:
    parsed = urlparse(raw_url)
    if parsed.scheme != "https" or parsed.username or parsed.password:
        raise ValueError("Only plain HTTPS URLs without userinfo are allowed")
    hostname = parsed.hostname
    if not hostname or hostname not in ALLOWED_HOSTS:
        raise ValueError("Destination host is not on the allowlist")

    target_ip = resolve_public_ip(hostname, 443)
    # Pin socket directly to target_ip so no second DNS lookup (rebinding) occurs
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
            if 300 <= resp.status < 400:
                raise ValueError(f"Redirects disabled (got HTTP {resp.status})")
            return resp.status, resp.read(1_048_576)
```

Notice two subtle edges handled explicitly above. First, validating *all* `getaddrinfo` records blocks round-robin DNS answers that mix one public IP with one `127.0.0.1`. Second, checking `CGNAT_NET` (`100.64.0.0/10`) and `ip.is_unspecified` (`0.0.0.0`, `::`) catches addresses that older Python `ipaddress` versions or cloud-overlay networks sometimes treated inconsistently. You can sanity-check your runtime's address classifier directly from the shell:

```bash
python3 -c '
import ipaddress
for s in ["127.0.0.1", "0.0.0.0", "169.254.169.254", "100.64.0.1", "::ffff:127.0.0.1", "93.184.216.34"]:
    ip = ipaddress.ip_address(s)
    ip = ip.ipv4_mapped if getattr(ip, "ipv4_mapped", None) else ip
    print(f"{s:20s} global={ip.is_global} private={ip.is_private} unspec={ip.is_unspecified}")
'
```

## Infrastructure Guardrails: IMDSv2, Egress Proxies & Detection

Even airtight Python code will not protect third-party renderers like `wkhtmltopdf`, headless Chromium, or ImageMagick if they resolve URLs inside their own C++ stacks. Enforce boundaries underneath the application layer:

```bash
# Require IMDSv2 session tokens and hop-limit=1 on EC2 instances
aws ec2 modify-instance-metadata-options \
  --instance-id i-0abc12345def67890 \
  --http-tokens required \
  --http-put-response-hop-limit 1 \
  --http-endpoint enabled
```

Setting `--http-tokens required` rejects plain `GET` requests to `169.254.169.254` with `401 Unauthorized` unless accompanied by a `PUT`-issued `X-aws-ec2-metadata-token` header, and `--http-put-response-hop-limit 1` ensures containers sitting behind a bridge NAT drop one hop short of receiving metadata tokens at all. Remember that `hop-limit 1` matters most on ECS bridge networking or Docker-on-EC2 hosts: every NAT hop decrements the IPv4 TTL by one, preventing containerized workloads from reaching host-level metadata endpoints unless explicitly permitted.

In Kubernetes, pair IMDSv2 with a default-deny or CIDR-filtered egress `NetworkPolicy`—and for workloads that must fetch arbitrary external URLs (link previews, RSS, webhooks), route all outbound traffic through a hardened egress proxy (such as Envoy or Smokescreen) that blocks RFC 1918, CGNAT, loopback, and link-local ranges centrally:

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
              - 100.64.0.0/10
              - 169.254.0.0/16
              - 127.0.0.0/8
      ports:
        - protocol: TCP
          port: 443
```

On the detection side, alert on VPC Flow Logs or eBPF network telemetry showing web-tier pods initiating outbound connections to `169.254.169.254` or internal admin ports, watch CloudWatch or host audit logs for `HTTP 401` rejections on IMDSv1 requests (an immediate early warning of an SSRF probe), and monitor internal DNS logs for external domains resolving to RFC 1918, CGNAT, or loopback IPs. Whenever your team builds an internal webhook or link-preview pipeline, treat egress isolation as a shared platform primitive—because one unpinned third-party HTTP client anywhere in the stack is enough to bypass an entire application-level allowlist.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Wah](/assets/images/krypton/sui.gif)

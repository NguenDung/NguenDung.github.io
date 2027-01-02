---
title: "Dreamhack — Web SSRF: IPv4/IPv6 Loopback Normalization & Allowlists"
description: "Blocking alternate loopback notations (0.0.0.0, decimal, IPv6-mapped) safely — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-03-01"
slug: "dreamhack-ssrf-loopback-and-ip-normalization"
category: "Web"
series: "dreamhack"
seriesOrder: 3
difficulty: "Intermediate"
tags: ["dreamhack", "web", "ssrf", "networking"]
officialUrl: "https://dreamhack.io/"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Today we are unpacking **Dreamhack — Web SSRF**, a classic server-side request forgery challenge that exposes why naive string blocklists like `"127.0.0.1"` and `"localhost"` collapse the moment an OS resolver or HTTP client parses alternate IP notations.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## Challenge Context & The Parsing Gap

In `web-ssrf`, an image-viewer proxy fetches a user-supplied `url` parameter using Python's `requests.get()` and returns the body as a base64-encoded image. Behind the scenes, an internal Flask flag service binds exclusively to `127.0.0.1` on an unexposed internal port (`1500`–`1800`).

To block access to the internal service, the vulnerable application checks the parsed hostname string against a literal denylist:

```python
# Vulnerable blocklist pattern
host = urlparse(url).hostname
if host in ("localhost", "127.0.0.1"):
    return render_template("img_viewer.html", img=error_img)
```

The fatal flaw is comparing an **unnormalized string** in Python while delegating actual name resolution and socket connection to `urllib3` and the OS `getaddrinfo()` stack.

---

## How Alternate IP Notations Evade String Filters

Operating system resolvers and URL libraries interpret a wide range of IPv4 and IPv6 representations that all route straight back to the loopback interface (`lo`):

| Input Host | Standard Form | Why Naive Check Misses It |
|---|---|---|
| `0.0.0.0` | `INADDR_ANY` | On Linux, connecting to `0.0.0.0` routes to local loopback services |
| `127.1` / `127.0.1` | `127.0.0.1` | `inet_aton` zero-pads 2-part and 3-part IPv4 shorthand |
| `2130706433` | `127.0.0.1` | 32-bit decimal representation (`0x7f000001`) |
| `0177.0.0.1` | `127.0.0.1` | Leading `0` triggers octal parsing in legacy `inet_aton` |
| `[::1]` | `::1` | IPv6 loopback address |
| `[::ffff:127.0.0.1]` | `::ffff:7f00:1` | IPv4-mapped IPv6 address; `ipaddress.IPv6Address.is_loopback` is `False` unless unwrapped! |

That last row catches even experienced engineers off guard. Let's inspect how Python's `ipaddress` module classifies `[::ffff:127.0.0.1]` if you forget to inspect `.ipv4_mapped`:

```python
import ipaddress

ip = ipaddress.ip_address("::ffff:127.0.0.1")
print("is_loopback:", ip.is_loopback)   # False!
print("is_global:", ip.is_global)       # False, but is_private is True
print("ipv4_mapped:", ip.ipv4_mapped)   # IPv4Address('127.0.0.1')
print("mapped loopback:", ip.ipv4_mapped.is_loopback)  # True
```

If an application checks `if ip.is_loopback:` without first unwrapping `ip.ipv4_mapped` (or rejecting all non-global addresses via `not ip.is_global`), IPv4-mapped IPv6 addresses slip past loopback-only checks.

---

## Eliminating TOCTOU & DNS Rebinding with Pinned Resolution

Even if you resolve the hostname with `socket.getaddrinfo()` and verify every returned IP address, calling `requests.get(original_url)` afterward introduces a **Time-of-Check to Time-of-Use (TOCTOU)** race: a short-TTL DNS record (`TTL=0`) can return a public IP during validation and `127.0.0.1` milliseconds later when `requests` re-resolves the hostname.

The robust pattern resolves DNS **once**, validates every canonicalized IP against strict public-only rules, disables redirects, and binds the outbound connection directly to the verified IP while preserving the `Host` header and SNI:

```python
import ipaddress
import socket
from urllib.parse import urlparse
import urllib3

ALLOWED_SCHEMES = {"https"}
ALLOWED_PORTS = {443}


def is_safe_public_ip(raw_ip: str) -> bool:
    ip = ipaddress.ip_address(raw_ip)
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return (
        ip.is_global
        and not ip.is_private
        and not ip.is_loopback
        and not ip.is_link_local
        and not ip.is_multicast
        and not ip.is_reserved
        and not ip.is_unspecified
    )


def resolve_and_validate(url: str) -> tuple[str, str, int, str]:
    parsed = urlparse(url)
    if parsed.scheme not in ALLOWED_SCHEMES or not parsed.hostname:
        raise ValueError("Only HTTPS URLs with an explicit hostname are allowed")

    port = parsed.port or 443
    if port not in ALLOWED_PORTS:
        raise ValueError("Disallowed destination port")

    infos = socket.getaddrinfo(parsed.hostname, port, type=socket.SOCK_STREAM)
    if not infos:
        raise ValueError("DNS resolution failed")

    verified_ips = []
    for _, _, _, _, sockaddr in infos:
        candidate_ip = sockaddr[0].split("%")[0]
        if not is_safe_public_ip(candidate_ip):
            raise PermissionError(f"Blocked non-public address: {candidate_ip}")
        verified_ips.append(candidate_ip)

    path = parsed.path or "/"
    if parsed.query:
        path = f"{path}?{parsed.query}"
    return parsed.hostname, verified_ips[0], port, path


def fetch_pinned_image(url: str) -> bytes:
    hostname, pinned_ip, port, path = resolve_and_validate(url)
    pool = urllib3.HTTPSConnectionPool(
        host=pinned_ip,
        port=port,
        server_hostname=hostname,
        assert_hostname=hostname,
        timeout=3.0,
        retries=False,
    )
    resp = pool.request("GET", path, headers={"Host": hostname}, redirect=False)
    if resp.status != 200:
        raise RuntimeError(f"Unexpected upstream status: {resp.status}")
    return resp.data
```

---

## Testing Edge Cases & Network-Layer Egress Guardrails

Before deploying an outbound fetcher, verify both your IP normalization logic and your host/container firewall. First, run a local test across tricky notations:

```bash
python3 - <<'EOF'
from ssrf_guard import resolve_and_validate

probes = [
    "https://127.0.0.1/flag",
    "https://0.0.0.0:1800/flag",
    "https://127.1/flag",
    "https://2130706433/flag",
    "https://[::1]/flag",
    "https://[::ffff:127.0.0.1]/flag",
    "https://169.254.169.254/latest/meta-data/",
]
for target in probes:
    try:
        resolve_and_validate(target)
        print("FAIL (allowed):", target)
    except (ValueError, PermissionError) as exc:
        print("PASS (blocked):", target, "->", exc)
EOF
```

In production, never rely solely on application-layer validation. Isolate outbound fetchers into a dedicated egress proxy or apply a Kubernetes `NetworkPolicy` that denies all RFC 1918, loopback, and cloud metadata CIDRs:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: image-fetcher-egress-deny-internal
spec:
  podSelector:
    matchLabels:
      app: image-fetcher
  policyTypes:
    - Egress
  egress:
    - to:
        - ipBlock:
            cidr: 0.0.0.0/0
            except:
              - 10.0.0.0/8
              - 127.0.0.0/8
              - 169.254.0.0/16
              - 172.16.0.0/12
              - 192.168.0.0/16
```

---

## Hardening Checklist

- **Replace string blocklists with allowlists:** Whenever possible, restrict fetches to pre-approved partner hostnames (`ALLOWED_DOMAINS`) rather than arbitrary user URLs.
- **Normalize before checking:** Unwrap IPv6 `ipv4_mapped` addresses and validate `ip.is_global` after DNS resolution.
- **Disable HTTP redirects (`redirect=False`):** An allowlisted domain with an open redirect can otherwise bounce an outbound client straight into `http://127.0.0.1` or `http://169.254.169.254`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/leviathan/sui.gif)

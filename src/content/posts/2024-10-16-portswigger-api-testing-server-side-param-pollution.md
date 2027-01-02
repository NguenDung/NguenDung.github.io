---
title: "PortSwigger — Server-Side Parameter Pollution in Internal REST Calls"
description: "URL-encoding interpolated path/query parameters when calling upstream microservices — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-12-24"
slug: "portswigger-api-testing-server-side-param-pollution"
category: "Web"
series: "portswigger"
seriesOrder: 23
difficulty: "Intermediate"
tags: ["portswigger", "web", "api-security", "http"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 6
---

Every API gateway or Backend-for-Frontend (BFF) starts with the same tidy promise: hide messy internal microservices behind one clean public endpoint. Yet the moment a BFF parses a user's field and formats it into an internal URL with an f-string or `fmt.Sprintf`, that neat abstraction leaks. Characters the public endpoint decoded as harmless data—`&`, `=`, `#`, `/`—become live URI syntax again on the internal wire, letting callers rewrite query flags, chop off constraints, or walk across internal REST routes.

![Suisei Intro](/assets/images/formulaone/suipad.gif)

---

## Inside the Two-Hop Decoding Trap

Trace what happens to a single string as it crosses the gateway trust boundary:

```text
Public Client                     BFF / API Gateway                    Internal Microservice
─────────────                     ─────────────────                    ─────────────────────
JSON: {"username":                1. JSON/form parser decodes          3. Parses ?name=admin
       "admin%26role%3dadmin"}       -> raw = "admin%26role%3dadmin"      and role=admin (or
  OR  form: user=admin%26...         (or "admin&role=admin" in form)      evaluates # fragment)
                                  2. Unsafe interpolation:
                                     f"/v1/users?name={val}&public=1"
```

When a client submits `application/x-www-form-urlencoded` data like `username=admin%26role%3dadmin`, the BFF's web framework automatically percent-decodes it once into `"admin&role=admin"`. If the BFF then concatenates that decoded string straight into `http://users.internal/v1/users?name={username}&publicOnly=true`, the downstream HTTP client puts raw `&` and `=` bytes on the wire. Even with JSON bodies, sending literal `"admin&role=admin"`—or double-encoded `%2526` when an intermediate proxy or sanitization layer decodes once before the BFF forwards—triggers the exact same second-hop re-interpretation.

Worse, different backend frameworks resolve duplicate query keys differently—classic **HTTP Parameter Pollution (HPP)** behavior:
- **Flask / Werkzeug / Go `r.URL.Query().Get()`:** Returns the *first* occurrence (`name=admin&publicOnly=false&publicOnly=true` resolves `publicOnly=false`).
- **PHP / Apache:** Overwrites with the *last* occurrence (`&role=user&role=admin` resolves `role=admin`).
- **Express (`qs`):** Collects duplicate keys into an array (`["false", "true"]`), which can bypass naive string checks or crash `.toLowerCase()` calls.
- **ASP.NET:** Joins duplicates with a comma (`"false,true"`).

Two additional URI delimiters catch developers off guard on the internal hop:
- **Early `?` injection in REST paths:** If a user-controlled ID lands inside `http://billing.internal/v1/invoices/{invoice_id}`, an unencoded `?` or `%3f` starts a brand-new query string on the internal microservice even though the BFF thought it was only filling a path segment.
- **Semicolon matrix syntax (`;`):** Java/Spring microservices that still accept matrix parameters treat `;debug=true` inside a path segment as structured key-value metadata, bypassing WAF rules that only inspect `?` query strings.

---

## Query Injection, Fragment Truncation, and Internal Path Traversal

Depending on where the unescaped value lands in the internal URL template, three distinct primitives show up during API testing:

```http
# 1. Public request carrying URL-encoded delimiters inside form or JSON input
POST /api/account/lookup HTTP/1.1
Host: gateway.example.internal
Content-Type: application/x-www-form-urlencoded

username=admin%26role%3dsuperuser%23

# 2. Resulting internal REST call when BFF concatenates decoded input unescaped:
GET /v1/users?name=admin&role=superuser#&publicOnly=true HTTP/1.1
Host: users-service.internal:8080
```

Look at all three effects in play:
1. **Query parameter injection (`&role=superuser`):** Decoded `%26` (`&`) and `%3d` (`=`) inject an extra parameter or override a security-sensitive flag later in the query string.
2. **Fragment truncation (`#`):** Decoded `%23` (`#`) turns `&publicOnly=true` into a URI fragment. Even though raw HTTP/1.1 servers technically shouldn't receive fragments, many server-side HTTP libraries strip `#...` before sending, or the receiving parser truncates the query string at `#`, dropping trailing restrictions like `&tenantId=acme` or `&includeToken=false`.
3. **REST path traversal (`../`):** When user input fills a path segment (`/v1/users/{id}/summary`), sending `alice%2f..%2f..%2finternal%2fkeys` (or `..%2f` when the gateway decodes `/` once) lets the caller break out of `/v1/users/` and invoke completely different internal endpoints—especially dangerous when the microservice relies on network isolation rather than per-route authorization.
4. **REST body pollution:** The same bug appears in `POST` or `PATCH` proxies when raw strings are spliced into `application/x-www-form-urlencoded` or unescaped JSON templates instead of using a serializer like `json.dumps()` or `encodeURIComponent()`.

---

## Context-Aware URL Building in Python and Go

Never construct internal URLs with `+`, f-strings, or `fmt.Sprintf`. Separate path-segment encoding from query-parameter serialization, and validate the identifier shape at the gateway boundary before opening any internal request.

```python
import re
from urllib.parse import quote
import httpx

# Strict allowlist for usernames / resource IDs before touching internal HTTP
USERNAME_RE = re.compile(r"^[a-zA-Z0-9._-]{3,32}$")

async def fetch_internal_user_profile(client: httpx.AsyncClient, raw_username: str) -> dict:
    if not USERNAME_RE.fullmatch(raw_username):
        raise ValueError("Invalid username format")

    # 1. Path segment: percent-encode EVERY reserved char including '/' (safe="")
    encoded_user = quote(raw_username, safe="")
    url = f"http://users-service.internal:8080/v1/users/{encoded_user}/summary"

    # 2. Query string: always pass structured dict/tuples so httpx encodes '&', '=', '#'
    resp = await client.get(
        url,
        params={"view": "public", "include_secrets": "false"},
        timeout=3.0,
    )
    resp.raise_for_status()
    return resp.json()
```

Notice the crucial `safe=""` argument to Python's `urllib.parse.quote`. By default, `quote(string)` sets `safe="/"`, leaving forward slashes unencoded—a subtle trap that allows `alice/../admin` to stay a live path traversal on the wire! Setting `safe=""` turns `/` into `%2F`. Also avoid forwarding arbitrary client query dictionaries (`params=request.query_params`) wholesale to an internal microservice: map only an explicit allowlist of public query keys (`sort`, `page`, `q`) so callers cannot smuggle hidden internal flags like `bypassAuth=true` or `tenantId=*` even when URL encoding is intact.

In **Go**, use `url.PathEscape` for path segments and `url.Values` for query strings (never `url.QueryEscape` inside a path, because `QueryEscape` turns spaces into `+` instead of `%20` and treats `/` differently). And for `POST`/`PATCH` internal calls, always serialize payloads via `json=` in `httpx` or `json.NewEncoder` in Go rather than interpolating strings into JSON or form-encoded bodies.

```go
u := &url.URL{
    Scheme: "http",
    Host:   "users-service.internal:8080",
    Path:   "/v1/users/" + url.PathEscape(rawUsername) + "/summary",
}
q := url.Values{}
q.Set("view", "public")
q.Set("include_secrets", "false")
u.RawQuery = q.Encode()
```

---

## Verifying Serialized Wire URLs With Mock Transports

Unit tests for BFFs often mock the HTTP response JSON and ignore the outgoing request URL—which lets SSPP slip straight into production. Inspect the serialized `httpx.Request.url` (or `httpx.MockTransport`) directly in CI:

```python
import httpx
import pytest
from urllib.parse import quote

def build_safe_internal_request(raw_query: str) -> httpx.Request:
    client = httpx.Client(base_url="http://users-service.internal:8080")
    safe_segment = quote("v1", safe="")
    return client.build_request(
        "GET",
        f"/{safe_segment}/directory",
        params={"q": raw_query, "publicOnly": "true"},
    )

@pytest.mark.parametrize("payload", [
    "alice&role=admin",
    "alice#&publicOnly=false",
    "alice/../../internal/keys",
])
def test_sspp_delimiters_remain_percent_encoded(payload: str):
    req = build_safe_internal_request(payload)
    assert list(req.url.params.keys()) == ["q", "publicOnly"]
    assert req.url.params["q"] == payload
    assert req.url.params["publicOnly"] == "true"
    assert req.url.path == "/v1/directory"
    # Verify raw wire bytes never contain unencoded '#' or extra '&'
    assert b"&role=" not in req.url.raw_path
    assert b"#" not in req.url.raw_path
```

To sanity-check what an actual Node/Python/Go BFF sends during local integration testing without reading only its source code, point the internal base URL at a one-line socket listener (`nc -lvnp 8080` or `python3 -m http.server` / small echo server) and inspect the raw HTTP request line that arrives over TCP:

```bash
$ pytest -v tests/test_sspp_serialization.py
tests/test_sspp_serialization.py::test_sspp_delimiters_remain_percent_encoded[alice&role=admin] PASSED
tests/test_sspp_serialization.py::test_sspp_delimiters_remain_percent_encoded[alice#&publicOnly=false] PASSED
tests/test_sspp_serialization.py::test_sspp_delimiters_remain_percent_encoded[alice/../../internal/keys] PASSED
============================== 3 passed in 0.08s ===============================
```

---

## Defense-in-Depth Across Internal Services

- **Ban string-built internal URLs:** Always use `urllib.parse.quote(seg, safe="")` / `url.PathEscape` for path segments and structured query builders (`httpx` `params`, `url.Values`, `URLSearchParams`) for query parameters.
- **Enforce strict input schemas at the gateway:** Validate IDs, slugs, and usernames against narrow regex, UUID, or integer schemas (`400 Bad Request` on `%`, `&`, `#`, `/`, `..`) before making any upstream call.
- **Authenticate and authorize inside every microservice:** Never assume an internal endpoint can trust arbitrary parameters simply because it sits behind an API gateway; enforce caller identity (mTLS or scoped service JWTs) and object-level permissions inside the microservice itself.
- **Watch internal access logs for anomalies:** Alert on unexpected `404`/`403` bursts on internal-only routes (signaling path traversal probes) or duplicate query parameter keys appearing in microservice request logs.

---

## Thanks for reading!

Keep your internal REST clients strictly typed and properly encoded — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/re/sui.gif)

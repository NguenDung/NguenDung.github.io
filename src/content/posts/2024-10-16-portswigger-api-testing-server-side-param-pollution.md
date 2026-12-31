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
readingTime: 4
---

Hello everyone — **SuiiKawaii** here! 💙☄️ Modern web apps love hiding microservice complexity behind an API gateway or Backend-for-Frontend (BFF). When that BFF decodes a user's input and formats it straight into an internal HTTP request string, **Server-Side Parameter Pollution (SSPP)** lets an attacker rewrite query parameters, truncate trailing constraints, or traverse internal REST paths. Let's trace how it happens and build a bulletproof client pattern.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## When Public APIs Glue Unescaped Inputs into Internal URLs

A public-facing endpoint often translates a user-friendly request into a richer internal REST call to an unexposed service:

- **Public request:** `POST /api/password-reset` with body `username=alice`
- **Internal call:** `GET http://auth-service.internal:8080/v1/users/search?username=alice&includeToken=false`

The flaw emerges when the BFF parses `username` (automatically URL-decoding `%26`, `%23`, or `%2f` once) and interpolates the decoded string directly into the internal URL using string concatenation or f-strings. Because the internal HTTP client sends that string raw over the wire, characters like `&`, `#`, `?`, and `/` regain syntactic meaning on the second hop.

---

## Anatomy of Query, Fragment, and Path Injection

Depending on where the input lands in the internal URL, three distinct SSPP primitives appear:

```http
# 1. Public request carrying URL-encoded delimiters inside JSON or form data
POST /api/account/lookup HTTP/1.1
Host: gateway.example.internal
Content-Type: application/json

{"username": "admin%26role%3dsuperuser%23"}

# 2. Resulting internal REST call when BFF concatenates decoded input unescaped:
GET /v1/users?name=admin&role=superuser#&publicOnly=true HTTP/1.1
Host: users-service.internal:8080
```

Look closely at what the internal `users-service` receives:
1. **Parameter injection (`&role=superuser`):** Decoded `%26` (`&`) and `%3d` (`=`) introduce a brand-new `role` query parameter—or override a subsequent parameter depending on whether the internal framework picks the first or last occurrence (HPP).
2. **Query truncation (`#`):** Decoded `%23` (`#`) turns `&publicOnly=true` into a URI fragment, which HTTP clients or server parsers drop before dispatching/evaluating the query string.
3. **Path traversal (`../`):** When input sits inside a REST path (`/v1/users/{id}/profile`), sending `alice%2f..%2f..%2fadmin%2fexport` escapes `/v1/users/` and hits an internal-only endpoint on the same microservice.

---

## Safe Upstream Request Construction in Python & Go

Never build internal URLs with f-strings, `+`, or `fmt.Sprintf`. Treat path segments and query values with separate, context-aware serialization and validate identifiers at the gateway DTO layer before any internal network call is made.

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

    # 2. Query string: always pass structured dict/tuples so the HTTP library encodes '&', '=', '#'
    resp = await client.get(
        url,
        params={"view": "public", "include_secrets": "false"},
        timeout=3.0,
    )
    resp.raise_for_status()
    return resp.json()
```

Two defenses reinforce each other here:
- `USERNAME_RE.fullmatch` rejects `&`, `#`, `?`, `/`, `\`, and `.`-only traversal segments (`..`) immediately at the trust boundary.
- Even if a business field legitimately permits punctuation (such as display names or search terms), `quote(val, safe="")` for path segments and `params={...}` for query parameters guarantee that `%26` stays `%26` on the internal wire instead of becoming a live `&` delimiter.

---

## Contract Testing Downstream URL Serialization

Unit tests should assert on the **actual serialized request URL** emitted to the downstream microservice—not just mock return values. Using `httpx.MockTransport`, we can inspect the exact `request.url` in CI:

```python
import asyncio
import httpx
import pytest
from urllib.parse import quote

def build_safe_internal_request(raw_query: str) -> httpx.Request:
    # Demonstrates safe serialization even for free-form search inputs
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
    # Query must keep exactly two parameters: q and publicOnly
    assert list(req.url.params.keys()) == ["q", "publicOnly"]
    assert req.url.params["q"] == payload
    assert req.url.params["publicOnly"] == "true"
    assert req.url.path == "/v1/directory"
```

Running `pytest` validates that injected delimiters stay locked inside the `q` parameter value:

```text
$ pytest -v tests/test_sspp_serialization.py
tests/test_sspp_serialization.py::test_sspp_delimiters_remain_percent_encoded[alice&role=admin] PASSED
tests/test_sspp_serialization.py::test_sspp_delimiters_remain_percent_encoded[alice#&publicOnly=false] PASSED
tests/test_sspp_serialization.py::test_sspp_delimiters_remain_percent_encoded[alice/../../internal/keys] PASSED
============================== 3 passed in 0.08s ===============================
```

---

## Microservice Boundary Guardrails

- **Never concatenate raw strings into internal URLs:** Use `urllib.parse.quote(seg, safe="")` for path parameters and structured query builders (`httpx` `params`, Go `url.Values`, Node `URLSearchParams`) for query parameters.
- **Validate shapes at the edge:** Enforce strict regex, UUID, or integer schemas on identifiers before forwarding to internal REST APIs.
- **Enforce authorization inside every microservice:** Never assume an internal service is only reachable with "trusted" parameters—validate caller identity (mTLS/JWT scopes) and least-privilege flags on the backend itself.
- **Audit single vs. double URL decoding:** Confirm your reverse proxy, BFF, and internal service agree on decoding depth so `%252f` cannot slip past a first-pass filter.

---

## Thanks for reading!

Keep your internal REST clients strictly typed and properly encoded — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)

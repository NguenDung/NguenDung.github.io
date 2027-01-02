---
title: "PortSwigger — OAuth 2.0 Security: Strict `redirect_uri`, PKCE & `state`"
description: "Stopping authorization-code theft and account-linking CSRF with exact `redirect_uri` matching, mandatory PKCE (`S256`), and bound `state` tokens."
pubDate: "2025-01-04"
slug: "portswigger-oauth2-redirect-uri-and-state-defense"
category: "Web"
series: "portswigger"
seriesOrder: 16
difficulty: "Advanced"
tags: ["portswigger","web","oauth2","csrf","auth-bypass"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 💙☄️ OAuth 2.0 authorization-code bugs remain one of the highest-impact account takeover vectors in modern web applications. Even when teams switch away from the legacy Implicit Flow, weak `redirect_uri` matching, missing `state` verification, or optional PKCE can still let an attacker hijack codes or force-link accounts. Today we'll build a clean, spec-compliant authorization server and client boundary aligned with **OAuth 2.1 / RFC 9700**.

![Suisei Intro](/assets/images/maze/suipad.gif)

---

## Threat Model: Authorization Code Interception and Login CSRF

Three distinct failure modes dominate PortSwigger's OAuth 2.0 labs and real-world identity audits:

1. **Prefix or substring `redirect_uri` matching:** When an authorization server checks `redirect_uri.startswith(registered_uri)`, an attacker can pivot through an open redirect or user-uploaded page under the same origin (`https://client.example/callback/../redirect?to=https://attacker.invalid`) and capture the `?code=...` parameter from the query string or `Referer` header.
2. **Missing or unbound `state` (Account-Linking CSRF):** If the client application accepts `/oauth/callback?code=...` without verifying a cryptographic `state` value tied to the user's current session, an attacker can start an OAuth flow on their own account, pause before redeeming the code, and trick a logged-in victim into visiting the callback URL—silently linking the attacker's SSO identity to the victim's profile.
3. **Absent or downgraded PKCE:** Without **Proof Key for Code Exchange (PKCE)** using `S256`, any stolen authorization code can be redeemed directly at `/oauth/token` (especially for public clients or misconfigured confidential clients), and accepting `code_challenge_method=plain` weakens code-interception resistance.

---

## Why Prefix Matching and Unbound State Fail

Inspect a vulnerable authorization request and callback exchange:

```http
# Attacker crafts authorization link exploiting prefix-matched redirect_uri
GET /authorize?client_id=portal-web&response_type=code&redirect_uri=https://app.example.internal/oauth/callback/../avatar?next=https://evil.example/collect HTTP/2
Host: idp.example.internal

# If IdP uses startswith("https://app.example.internal/oauth/callback"), it responds:
HTTP/2 302 Found
Location: https://app.example.internal/oauth/callback/../avatar?next=https://evil.example/collect&code=authz_9f82c1
```

Two things happen simultaneously if the client app lacks strict defenses:
- The browser resolves `/oauth/callback/../avatar`, hits an unhardened redirector, and forwards `code=authz_9f82c1` (either in the redirect target or via `Referer`) off-origin.
- Because `state` wasn't included or checked against an `HttpOnly` session cookie, the attacker can also feed their own `code` straight to `https://app.example.internal/oauth/callback?code=attacker_code` inside an `<img>` or top-level navigation on a victim's session.

---

## Reference Authorization Server & Client Implementation

To close all three paths, the authorization server must enforce **exact byte-for-byte `redirect_uri` equality** and **mandatory `S256` PKCE**, while the client must bind `state` to the user's session via a `SameSite=Lax`, `HttpOnly`, `Secure` cookie.

```python
import base64
import hashlib
import hmac
import secrets
from dataclasses import dataclass

@dataclass(frozen=True)
class RegisteredClient:
    client_id: str
    exact_redirect_uris: frozenset[str]

def handle_authorize_request(
    client: RegisteredClient,
    redirect_uri: str,
    state: str,
    code_challenge: str,
    code_challenge_method: str,
) -> str:
    # 1. Exact byte-for-byte comparison (no prefix, regex, or normalization fallback)
    if redirect_uri not in client.exact_redirect_uris:
        raise ValueError("redirect_uri mismatch")

    # 2. Require high-entropy state and mandatory PKCE S256
    if len(state) < 22:
        raise ValueError("missing or low-entropy state")
    if code_challenge_method != "S256" or not (43 <= len(code_challenge) <= 128):
        raise ValueError("PKCE S256 required")

    auth_code = secrets.token_urlsafe(32)
    # Persist (auth_code -> client_id, redirect_uri, code_challenge) with 60s TTL, single-use
    return auth_code

def verify_pkce_s256(code_verifier: str, stored_challenge: str) -> bool:
    if not (43 <= len(code_verifier) <= 128):
        return False
    digest = hashlib.sha256(code_verifier.encode("ascii")).digest()
    computed = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return hmac.compare_digest(computed, stored_challenge)

def verify_client_state(callback_state: str, session_cookie_state: str) -> bool:
    if not callback_state or not session_cookie_state:
        return False
    return hmac.compare_digest(callback_state, session_cookie_state)
```

Notice also what the `/token` endpoint must still validate alongside `verify_pkce_s256`: the `redirect_uri` submitted during token exchange must match the exact `redirect_uri` originally stored with `auth_code`, and `auth_code` must be atomically invalidated after its first use.

---

## Probing the Flow with Automated Security Tests

We can verify every negative case deterministically in a unit test suite before shipping identity code:

```python
import base64
import hashlib
import secrets
import pytest

client = RegisteredClient(
    client_id="portal-web",
    exact_redirect_uris=frozenset({"https://app.example.internal/oauth/callback"}),
)

def make_s256(verifier: str) -> str:
    return base64.urlsafe_b64encode(
        hashlib.sha256(verifier.encode("ascii")).digest()
    ).rstrip(b"=").decode("ascii")

def test_oauth_hardening_invariants():
    verifier = secrets.token_urlsafe(48)
    challenge = make_s256(verifier)
    state = secrets.token_urlsafe(32)

    # Prefix / path traversal redirect_uri must fail
    with pytest.raises(ValueError, match="redirect_uri"):
        handle_authorize_request(
            client,
            "https://app.example.internal/oauth/callback/../open",
            state,
            challenge,
            "S256",
        )

    # PKCE plain downgrade must fail
    with pytest.raises(ValueError, match="PKCE S256"):
        handle_authorize_request(
            client,
            "https://app.example.internal/oauth/callback",
            state,
            verifier,
            "plain",
        )

    # Valid flow succeeds and verifies both PKCE and bound state
    code = handle_authorize_request(
        client, "https://app.example.internal/oauth/callback", state, challenge, "S256"
    )
    assert len(code) >= 32
    assert verify_pkce_s256(verifier, challenge)
    assert not verify_pkce_s256("wrong-" + verifier, challenge)
    assert verify_client_state(state, state)
    assert not verify_client_state(state, "forged-state")
```

```bash
$ pytest -v tests/test_oauth2_security.py
tests/test_oauth2_security.py::test_oauth_hardening_invariants PASSED         [100%]
```

---

## OAuth 2.1 Hardening Summary

- **Exact `redirect_uri` matching only:** Compare registered URIs as exact strings on both `/authorize` and `/token`—never use prefix, wildcard, or substring rules.
- **Mandate PKCE (`S256`) for all clients:** Confidential clients benefit too, preventing stolen-code replay if a client secret ever leaks or is misconfigured.
- **Bind `state` to the browser session:** Store a CSPRNG `state` value in an `HttpOnly`, `Secure`, `SameSite=Lax` session cookie and verify it with constant-time comparison on callback.
- **Single-use, short-lived codes:** Expire authorization codes within 60 seconds and revoke issued tokens if a code replay is attempted.

---

## Thanks for reading!

Stay sharp with your OAuth trust boundaries — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/protections/sui.gif)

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
readingTime: 7
---

Switching an application off the legacy OAuth 2.0 Implicit Flow (`response_type=token`) onto the Authorization Code Flow does not automatically make authentication safe. In identity audits and PortSwigger's OAuth 2.0 labs, the same three implementation shortcuts keep surfacing: loose `redirect_uri` matching, optional or unverified `state` parameters, and missing `S256` PKCE enforcement. Any one of those gaps lets an attacker turn a standard SSO login into authorization-code theft or silent account-linking CSRF. What follows is a walkthrough of how those boundaries fail at the HTTP and parser layers, plus a clean implementation aligned with **OAuth 2.1 / RFC 9700**.

![Suisei Intro](/assets/images/maze/suipad.gif)

---

## Trust Boundaries in Authorization Code Flow

Before writing validation logic, map where secrets cross untrusted contexts. The authorization code travels through the user's browser address bar via a `302` redirect, while the `code_verifier` and `client_secret` stay on back-channel or local memory paths.

```text
  Browser (Untrusted Redirects & Links)       IdP (idp.example.internal)
  -------------------------------------       --------------------------
  1. GET /authorize?redirect_uri=...  ------> 2. Exact match redirect_uri?
     &state=<HMAC/random>&code_challenge=...     Require S256 + state?
  3. 302 Location: callback?code=X&state=Y <- 
  4. Follow redirect to Client App
     (Referer / Open Redirect leak risk!)
                                              Client App (app.example.internal)
                                              ---------------------------------
                                              5. Verify state == HttpOnly cookie
                                              6. POST /token (back-channel):
                                                 code + exact redirect_uri
                                                 + code_verifier (+ client_secret)
```

Three failure modes consistently break this boundary:

1. **Prefix, regex, or normalized `redirect_uri` matching:** When an authorization server checks `redirect_uri.startswith(registered_uri)` or normalizes dot-segments before comparing, an attacker pivots through an open redirect or user-controlled path on the client origin (`https://app.example.internal/oauth/callback/../avatar?next=https://attacker.invalid`) and harvests `?code=...` from the target URL or `Referer` header.
2. **Missing or unbound `state` (Account-Linking CSRF):** If `/oauth/callback` accepts `?code=...` without validating a high-entropy `state` bound to the active browser session, an attacker can initiate OAuth on their own IdP account, pause before redeeming the code, and force a logged-in victim's browser to visit `/oauth/callback?code=attacker_code`—linking the attacker's SSO identity to the victim's account.
3. **Absent or downgraded PKCE:** Without **Proof Key for Code Exchange (PKCE)** using `S256`, any intercepted authorization code can be redeemed directly at `/token`. Even worse, servers that accept `code_challenge_method=plain` let anyone who observes the `/authorize` URL (via proxy logs, browser history, or TLS inspection) replay the challenge verbatim as `code_verifier`.

---

## Why Prefix Matching and Parser Differentials Leak Codes

Inspect what happens when an authorization server validates `redirect_uri` with a prefix check or naive URL parsing:

```http
GET /authorize?client_id=portal-web&response_type=code&redirect_uri=https://app.example.internal/oauth/callback/../avatar?next=https://evil.example/collect HTTP/2
Host: idp.example.internal

HTTP/2 302 Found
Location: https://app.example.internal/oauth/callback/../avatar?next=https://evil.example/collect&code=authz_9f82c1
```

Even when `startswith()` is replaced by host-only checks (`parsed.netloc == "app.example.internal"`), subtle **parser differentials** between the authorization server's URL library and the browser's WHATWG URL parser still cause trouble:

- **Path normalization vs raw comparison:** If the IdP checks `posixpath.normpath()` on one branch or strips trailing slashes while the reverse proxy routes `/oauth/callback/..;/redirect`, a path-traversal gadget can survive validation and hit an open redirector on the same host.
- **Query parameter pollution and fragments:** Appending `#` fragments or duplicate `redirect_uri` query keys can confuse downstream frameworks that read `request.args.getlist("redirect_uri")[-1]` after a WAF validated index `[0]`.
- **`Referer` leakage on the callback page:** Even with an exact `redirect_uri`, if `/oauth/callback` renders third-party images, analytics scripts, or external links on the response page before redirecting to `/dashboard`, the browser can include `code` and `state` in the `Referer` header unless `Referrer-Policy: no-referrer` is set.

A related multi-IdP edge case documented in **RFC 9207** is the **OAuth Mix-Up Attack**. When a client integrates with multiple identity providers using the same `/oauth/callback` endpoint, an attacker who tampers with the initial login initiation can trick the client into sending an honest IdP's authorization `code` to an attacker-controlled `/token` endpoint. Requiring an explicit `iss` parameter on the callback response (and comparing it against the IdP selected at step 1) shuts down mix-up entirely.

Another practical operational detail is where the authorization code lands in logs. In standard `response_type=code` flows, the IdP returns `?code=...&state=...` in the query string of the `Location` header, which means browser history, corporate TLS-inspection proxies, and Nginx access logs on the client edge all record the raw authorization code. Enabling `Referrer-Policy: no-referrer` on `/oauth/callback`, keeping code TTLs under 60 seconds, and binding every code to an `S256` `code_challenge` ensures that a leaked query string in an access log cannot be exchanged at `/token` without the ephemeral `code_verifier` held exclusively in the originating client session. Even for confidential server-side web apps that authenticate at `/token` with a `client_secret` (preferably via HTTP Basic auth rather than form-encoded body fields), mandatory PKCE stops **authorization-code injection**, where an attacker swaps a victim's callback `code` for a stolen one because the stolen code's `code_challenge` will not match the victim session's `code_verifier`.

---

## Reference Authorization Server & Client Boundary

To close all three paths, the authorization server must enforce **exact byte-for-byte `redirect_uri` equality** (RFC 9700 Section 4.1) and **mandatory `S256` PKCE**—including for confidential clients, because client secrets can rotate poorly or leak in CI logs. Meanwhile, the client application must bind `state` to the user's browser via a `SameSite=Lax`, `HttpOnly`, `Secure` session cookie (never `SameSite=Strict`, which drops the cookie on cross-site top-level `302` redirects back from the IdP!).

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
    issuer: str

def handle_authorize_request(
    client: RegisteredClient,
    redirect_uri: str,
    state: str,
    code_challenge: str,
    code_challenge_method: str,
) -> str:
    # 1. Exact byte-for-byte comparison (never prefix, regex, or path-normalized fallback)
    if redirect_uri not in client.exact_redirect_uris:
        raise ValueError("redirect_uri mismatch")

    # 2. Require high-entropy state (RFC 9700) and mandatory PKCE S256
    if len(state) < 22:
        raise ValueError("missing or low-entropy state")
    if code_challenge_method != "S256" or not (43 <= len(code_challenge) <= 128):
        raise ValueError("PKCE S256 required")

    auth_code = secrets.token_urlsafe(32)
    # Persist (auth_code -> client_id, redirect_uri, code_challenge, expires_at=now+60s, used=False)
    return auth_code

def verify_pkce_s256(code_verifier: str, stored_challenge: str) -> bool:
    if not (43 <= len(code_verifier) <= 128):
        return False
    digest = hashlib.sha256(code_verifier.encode("ascii")).digest()
    computed = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return hmac.compare_digest(computed, stored_challenge)

def verify_client_callback(
    callback_state: str,
    session_cookie_state: str,
    callback_iss: str,
    expected_iss: str,
) -> bool:
    if not callback_state or not session_cookie_state:
        return False
    if not hmac.compare_digest(callback_state, session_cookie_state):
        return False
    # RFC 9207 issuer verification prevents multi-IdP mix-up attacks
    return hmac.compare_digest(callback_iss, expected_iss)
```

Notice two critical details on `/token` exchange that code reviews often miss:
- The `redirect_uri` sent in the `POST /token` body must be compared byte-for-byte against the `redirect_uri` originally bound to `auth_code`, not merely checked against the client's allowlist again.
- Consuming `auth_code` must be **atomic** (e.g., `UPDATE auth_codes SET used = true WHERE code = $1 AND used = false AND expires_at > now() RETURNING *`). If a replay occurs, RFC 6749 recommends immediately revoking any refresh or access tokens previously issued for that authorization code.
- If the client supports `response_mode=form_post` on `/authorize`, the IdP returns `code` and `state` via an auto-submitted HTML `POST` form rather than URL query parameters—keeping sensitive codes out of browser history and `Referer` headers completely, while still requiring strict `redirect_uri` and PKCE checks.

---

## Probing Endpoints via CLI & Automated Security Tests

When auditing an OAuth authorization endpoint in staging, start with quick `curl` checks against the `/authorize` endpoint to confirm that path traversal, unencoded extra query parameters, and `plain` PKCE downgrades fail closed with `400 Bad Request` rather than issuing a `302` redirect:

```bash
# 1. Probe path traversal in redirect_uri (must NOT return 302 with ?code=)
curl -i -s "https://idp.example.internal/authorize?client_id=portal-web&response_type=code&redirect_uri=https://app.example.internal/oauth/callback/../open&state=demo_state_value_1234567890&code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&code_challenge_method=S256" \
  | grep -iE "^(HTTP/|location:|content-type:)"

# 2. Probe PKCE downgrade to plain (must be rejected)
curl -i -s "https://idp.example.internal/authorize?client_id=portal-web&response_type=code&redirect_uri=https://app.example.internal/oauth/callback&state=demo_state_value_1234567890&code_challenge=plain_secret_verifier_12345678901234567890123&code_challenge_method=plain" \
  | grep -iE "^(HTTP/|location:|content-type:)"
```

Pair live probes with deterministic unit tests covering every negative invariant in CI:

```python
import base64
import hashlib
import secrets
import pytest

client = RegisteredClient(
    client_id="portal-web",
    exact_redirect_uris=frozenset({"https://app.example.internal/oauth/callback"}),
    issuer="https://idp.example.internal",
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

    # Valid flow succeeds and verifies PKCE, bound state, and RFC 9207 issuer
    code = handle_authorize_request(
        client, "https://app.example.internal/oauth/callback", state, challenge, "S256"
    )
    assert len(code) >= 32
    assert verify_pkce_s256(verifier, challenge)
    assert not verify_pkce_s256("wrong-" + verifier, challenge)
    assert verify_client_callback(state, state, client.issuer, client.issuer)
    assert not verify_client_callback(state, "forged-state", client.issuer, client.issuer)
    assert not verify_client_callback(state, state, "https://rogue-idp.invalid", client.issuer)
```

```bash
$ pytest -v tests/test_oauth2_security.py
tests/test_oauth2_security.py::test_oauth_hardening_invariants PASSED         [100%]
```

---

## Production Hardening & Detection Telemetry

- **Exact `redirect_uri` matching only:** Compare registered URIs as exact strings on both `/authorize` and `/token`—never allow wildcards, prefix rules, or path normalization. (For native desktop/mobile loopback clients per RFC 8252, allow only dynamic ephemeral ports on `http://127.0.0.1:<port>/callback`, never arbitrary hosts.)
- **Mandate PKCE (`S256`) and suppress `Referer` leaks:** Require `S256` for every client type, and return `Referrer-Policy: no-referrer` plus `Cache-Control: no-store` on both `/authorize` redirects and `/oauth/callback` responses.
- **Bind `state` with `SameSite=Lax` cookies and verify `iss`:** Store a CSPRNG `state` value in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie (avoiding `SameSite=Strict` breaks on cross-site redirects) and check RFC 9207 `iss` before exchanging the code.
- **Monitor for code-replay and redirect tampering:** Log `redirect_uri_mismatch`, `invalid_grant` (reused or expired `auth_code`), and `state_mismatch` events with `client_id`, source IP, and user-agent. A spike in `redirect_uri_mismatch` or duplicate `auth_code` redemption attempts against `/token` is a strong signal of active phishing or code-interception probing—trigger automatic token-family revocation on any code replay.

---

## Thanks for reading!

Stay sharp with your OAuth trust boundaries — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/protections/sui.gif)

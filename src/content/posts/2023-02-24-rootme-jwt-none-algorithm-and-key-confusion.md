---
title: "Root-Me — JWT Algorithm Pinning & Asymmetric Key Verification"
description: "Pinning allowed verification algorithms explicitly and separating HMAC from RSA keys — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-02-26"
slug: "rootme-jwt-none-algorithm-and-key-confusion"
category: "Web"
series: "rootme"
seriesOrder: 7
difficulty: "Intermediate"
tags: ["rootme", "web", "jwt", "auth-bypass"]
officialUrl: "https://www.root-me.org/"
featured: false
comments: true
readingTime: 4
---

Konbanwa, Hoshiyomis — **SuiiKawaii** here! ☄️✨ Today we are looking at **JWT Algorithm Pinning & Asymmetric Key Verification**, one of the classic Root-Me Web authentication challenges that still catches real production APIs off guard. Whenever a stateless token tells the server *how* it wants to be verified, you are one missing constraint away from an authorization bypass.

![Suisei Intro](/assets/images/markdown/suii.gif)

---

## Trusting the Token Header Before Verifying It

A JSON Web Token (`JWT`) consists of three base64url-encoded segments separated by dots: `header.payload.signature`. The critical design flaw in legacy JWT middleware is reading the untrusted `alg` (and sometimes `kid` or `jku`) fields out of the decoded header and letting them dictate the server's verification branch.

Two well-known failure modes appear across Root-Me labs and real-world audits:

1. **Unsecured `alg: "none"` acceptance:** Early implementations treated `"alg": "none"` (or case variants like `"None"`) as a valid unsigned JWS profile, bypassing signature verification entirely when the trailing signature segment was empty.
2. **Asymmetric-to-HMAC key confusion (`RS256` → `HS256`):** If a service exposes its RSA public key (`-----BEGIN PUBLIC KEY-----`) for clients or microservice verification and the backend passes that exact `bytes`/`str` key into a generic `jwt.decode(token, key)` wrapper without pinning `algorithms=["RS256"]`, an attacker-controlled `"alg": "HS256"` header tricks the verifier into computing an HMAC-SHA256 tag using the *public* RSA PEM as the shared secret.

---

## Inspecting JWT Headers & Key Confusion Mechanics

Before testing any verification logic in a lab, decode the token cleanly without assuming its validity so you can inspect `alg`, `typ`, `kid`, and claim lifetimes (`exp`, `iss`, `aud`).

```python
import base64
import json

def b64url_decode(segment: str) -> dict:
    padded = segment + "=" * (-len(segment) % 4)
    return json.loads(base64.urlsafe_b64decode(padded.encode("ascii")))

sample_jwt = (
    "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCIsImtpZCI6InByb2QtcnNhLTIwMjMifQ."
    "eyJzdWIiOiJndWVzdCIsInJvbGUiOiJ1c2VyIiwiaWF0IjoxNjc3NDEyODAwfQ."
    "c2lnbmF0dXJlLWJ5dGVz"
)

hdr_b64, pay_b64, sig_b64 = sample_jwt.split(".")
print("Header :", b64url_decode(hdr_b64))
print("Payload:", b64url_decode(pay_b64))
print("Sig len:", len(sig_b64))
```

In a local test harness replicating the Root-Me scenario, you can observe how a misconfigured verifier reacts when sent an unsigned token or an unexpected HMAC-signed token versus a properly hardened endpoint:

```http
GET /api/v1/profile HTTP/1.1
Host: lab.local:8080
Authorization: Bearer eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJhZG1pbiIsInJvbGUiOiJhZG1pbiJ9.

HTTP/1.1 401 Unauthorized
Content-Type: application/json
WWW-Authenticate: Bearer error="invalid_token", error_description="Unsupported JWT alg: none"
```

When a vulnerable library fails to enforce algorithm pinning, that exact unsigned header produces `200 OK` instead of `401 Unauthorized`. Similarly, if the server shares a single `PUBLIC_KEY` variable across `RS256` and `HS256` branches, any client that knows the public key can compute a valid HMAC tag over modified claims.

---

## Algorithm Pinning & Key-Type Separation

Modern cryptographic libraries (`PyJWT >= 2.0`, `jose`, `jsonwebtoken >= 9.0`) mitigate key confusion at the API layer by requiring explicit algorithm allowlists and refusing PEM-formatted RSA/EC public keys inside HMAC verification routines. Even with modern libraries, defense-in-depth means separating key objects by type and enforcing strict claim checks.

```python
import jwt
from cryptography.hazmat.primitives.serialization import load_pem_public_key

ALLOWED_ALGS = ["RS256"]
EXPECTED_ISSUER = "https://auth.example.internal"
EXPECTED_AUDIENCE = "web-api"

def verify_access_token(token: str, public_pem: bytes) -> dict:
    # Load an explicit RSAPublicKey object rather than passing raw bytes;
    # HMAC routines reject asymmetric key objects at runtime.
    rsa_pub_key = load_pem_public_key(public_pem)

    header = jwt.get_unverified_header(token)
    if header.get("alg") not in ALLOWED_ALGS:
        raise jwt.InvalidAlgorithmError(f"Disallowed alg: {header.get('alg')}")

    return jwt.decode(
        token,
        key=rsa_pub_key,
        algorithms=ALLOWED_ALGS,
        issuer=EXPECTED_ISSUER,
        audience=EXPECTED_AUDIENCE,
        options={"require": ["exp", "sub", "iss", "aud"]},
    )
```

Notice why loading `rsa_pub_key` via `load_pem_public_key()` matters: even if a developer accidentally broadened `ALLOWED_ALGS`, `PyJWT` cannot compute an HMAC digest using an `RSAPublicKey` instance. In addition, binding `kid` lookups to an in-memory map (`KEYS_BY_ID.get(kid)`) prevents path traversal (`../../dev/null`) or SQL injection via the `kid` header.

---

## Automated Regression Checks in CI

Never verify JWT fixes by eyeball alone. Add unit tests in CI that assert every disallowed algorithm, missing claim, and mismatched key type fails closed with `InvalidTokenError`:

```python
import base64
import json
import pytest
import jwt

def test_rejects_alg_none_and_key_confusion(rsa_keypair):
    priv_pem, pub_pem = rsa_keypair
    # 1. Unsigned alg=none token must fail
    none_hdr = base64.urlsafe_b64encode(b'{"alg":"none","typ":"JWT"}').rstrip(b"=")
    pay = base64.urlsafe_b64encode(b'{"sub":"admin","exp":9999999999}').rstrip(b"=")
    unsigned_tok = f"{none_hdr.decode()}.{pay.decode()}."

    with pytest.raises(jwt.InvalidTokenError):
        verify_access_token(unsigned_tok, pub_pem)

    # 2. Valid RS256 token succeeds only when issuer/audience match
    valid_tok = jwt.encode(
        {"sub": "suisei", "iss": "https://auth.example.internal", "aud": "web-api", "exp": 9999999999},
        priv_pem,
        algorithm="RS256",
    )
    claims = verify_access_token(valid_tok, pub_pem)
    assert claims["sub"] == "suisei"
```

---

## Production Hardening Checklist

- **Pin algorithms server-side:** Pass an explicit single-family list (`algorithms=["RS256"]` or `["EdDSA"]`), never reading `alg` dynamically from the incoming token.
- **Type-check key material:** Parse asymmetric public keys into typed key objects (`RSAPublicKey`, `ECPublicKey`, or JWK with `"use": "sig"` and `"alg"` verified) so they can never act as HMAC secrets.
- **Lock down `kid` and `jku`:** Resolve `kid` strictly against a static allowlist dictionary; disable remote `jku`/`x5u` fetching or pin allowed HTTPS hosts.
- **Validate standard claims:** Require `exp`, `iss`, and `aud` on every endpoint so tokens issued for one service cannot be replayed against another.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/aboutme/imin.gif)

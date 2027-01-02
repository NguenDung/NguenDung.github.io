---
title: "PortSwigger — JWT kid Header Validation: Strict Key-ID Map Lookups"
description: "Mapping JWT kid strings through an in-memory dictionary rather than filesystem paths — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-01-12"
slug: "portswigger-jwt-kid-path-traversal-and-key-lookup"
category: "Web"
series: "portswigger"
seriesOrder: 24
difficulty: "Intermediate"
tags: ["portswigger", "web", "jwt", "lfi-rfi"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 💙✨ The JSON Web Signature (`JWS`) `kid` (Key ID) header exists to make key rotation painless: instead of trying every active signing key in a loop, the verifier checks `kid` to grab the right key immediately. The trouble starts when developers treat `kid` as a trusted filesystem path or database query fragment instead of an opaque lookup token. Let's walk through why that fails and replace it with a strict in-memory key map.

![Suisei Intro](/assets/images/bandit/suipad.gif)

---

## The Risk of Treating JOSE kid as a File Path or Query Key

In **RFC 7515 §4.1.4**, `kid` is an untrusted, unauthenticated hint inside the JOSE header—anyone can edit it before signature verification ever runs. Yet legacy services often wire `kid` straight into:

- **Filesystem paths:** `open(f"/etc/app/keys/{kid}", "rb").read()`. With directory traversal (`../../../../dev/null`), the verifier reads zero bytes (`b""`) and verifies an **HS256** token signed with an empty HMAC secret—or reads a static, predictable file like `/proc/sys/kernel/osrelease` or a public CSS asset.
- **SQL queries:** `SELECT secret FROM signing_keys WHERE id = '{kid}'`. An injected `' UNION SELECT 'known_secret'--` lets a client sign arbitrary admin claims using a key they chose themselves.

Both bugs stem from the exact same mistake: letting unauthenticated header metadata choose *arbitrary bytes* as cryptographic key material.

---

## Tracing a Malicious kid Header Through Naive Verification

Consider a decoded JWT header targeting a naive HMAC verifier that resolves `kid` against disk:

```json
{
  "alg": "HS256",
  "typ": "JWT",
  "kid": "../../../../dev/null"
}
```

When a vulnerable verifier parses that token, three fatal steps happen in sequence:
1. It decodes the header **before** verifying any signature (unavoidable in JWT, which is why headers are untrusted input).
2. It joins `"/opt/auth/keys/" + header["kid"]`, resolving via the OS VFS to `/dev/null` and returning `key = b""`.
3. It computes `HMAC-SHA256(b"", header_b64 + "." + payload_b64)`. Since the caller knows `b""` is the key, the signature check passes for forged `"role": "admin"` claims.

---

## Hardened Key Resolver: In-Memory Keyrings and Algorithm Pinning

Never resolve `kid` to a file path, URL (`jku`/`x5u`), or dynamic SQL string at request time. Load your active verification keys at startup (or via a background JWKS refresh job) into an immutable dictionary keyed by strict, canonical `kid` identifiers, and pin the **expected algorithm per key** rather than trusting the token's `alg` header.

```python
from dataclasses import dataclass
from typing import Mapping
import jwt
from jwt import InvalidTokenError

@dataclass(frozen=True)
class KeyEntry:
    algorithm: str
    key_material: str | bytes

# Loaded from KMS / Vault / static config at startup — never resolved dynamically from disk
TRUSTED_KEYRING: Mapping[str, KeyEntry] = {
    "2025-01-ed25519-main": KeyEntry(
        algorithm="EdDSA",
        key_material=b"-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEA...\n-----END PUBLIC KEY-----",
    ),
    "2024-12-hmac-internal": KeyEntry(
        algorithm="HS256",
        key_material=b"\x91\x4f...32-byte-csprng-secret...",
    ),
}

def verify_jwt_strict(token: str) -> dict:
    try:
        header = jwt.get_unverified_header(token)
    except InvalidTokenError as exc:
        raise PermissionError("Malformed JWT header") from exc

    kid = header.get("kid")
    if not isinstance(kid, str) or kid not in TRUSTED_KEYRING:
        raise PermissionError("Unknown or invalid kid")

    entry = TRUSTED_KEYRING[kid]

    # Pin algorithm from our keyring metadata — defeats alg=none and RS256->HS256 confusion
    if header.get("alg") != entry.algorithm:
        raise PermissionError("Algorithm mismatch for kid")

    try:
        return jwt.decode(
            token,
            key=entry.key_material,
            algorithms=[entry.algorithm],
            options={"require": ["exp", "sub", "iat"]},
        )
    except InvalidTokenError as exc:
        raise PermissionError("JWT verification failed") from exc
```

Notice how `TRUSTED_KEYRING[kid]` eliminates filesystem and SQL touchpoints completely: traversal strings like `../../../../dev/null` simply miss the dictionary lookup and fail closed with `PermissionError` before any cryptographic operation runs. Pinning `entry.algorithm` also blocks classic `alg=none` and asymmetric-to-HMAC key-confusion attacks in the same block.

---

## Unit Tests & Key-Rotation Verification

Add regression tests covering traversal `kid` values, SQL-shaped `kid` strings, algorithm downgrades, and valid rotated keys:

```python
import time
import jwt
import pytest

def test_kid_traversal_and_alg_confusion_rejected(monkeypatch):
    # Inject a deterministic test HS256 key into TRUSTED_KEYRING
    test_secret = b"suisei-test-signing-key-32bytes!"
    monkeypatch.setitem(
        TRUSTED_KEYRING,
        "test-hs256-v1",
        KeyEntry(algorithm="HS256", key_material=test_secret),
    )

    now = int(time.time())
    claims = {"sub": "user-42", "iat": now, "exp": now + 300}

    valid_tok = jwt.encode(claims, test_secret, algorithm="HS256", headers={"kid": "test-hs256-v1"})
    assert verify_jwt_strict(valid_tok)["sub"] == "user-42"

    for bad_kid in ("../../../../dev/null", "' UNION SELECT 'abc'--", "", None):
        forged = jwt.encode(claims, b"", algorithm="HS256", headers={"kid": bad_kid})
        with pytest.raises(PermissionError, match="Unknown or invalid kid"):
            verify_jwt_strict(forged)

    none_tok = jwt.encode(claims, "", algorithm="none", headers={"kid": "test-hs256-v1"})
    with pytest.raises(PermissionError, match="Algorithm mismatch"):
        verify_jwt_strict(none_tok)
```

```text
$ pytest -v tests/test_jwt_kid.py
tests/test_jwt_kid.py::test_kid_traversal_and_alg_confusion_rejected PASSED   [100%]
```

---

## JWT Verification Hardening Checklist

- **Use an explicit in-memory `kid -> KeyEntry` map:** Never pass `kid` into filesystem paths, template strings, or unparameterized SQL queries.
- **Bind `alg` to each `kid`:** Store the permitted signature algorithm alongside the key material and pass a single-element `algorithms=[entry.algorithm]` allowlist to your JWT library.
- **Reject empty or weak HMAC secrets:** Enforce at least 256 bits of CSPRNG entropy for `HS256` keys—or better yet, adopt asymmetric `EdDSA` / `RS256` for services that separate issuers from verifiers.
- **Ignore untrusted header URLs:** Disable `jku`, `x5u`, and embedded `jwk` resolution unless explicitly validated against a pinned HTTPS allowlist.

---

## Thanks for reading!

Keep your signing keys off the user's filesystem path — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/behemoth/sui.gif)

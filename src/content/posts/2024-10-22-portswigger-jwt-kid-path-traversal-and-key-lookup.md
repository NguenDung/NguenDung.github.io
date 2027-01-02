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
readingTime: 6
---

Spotting `open(f"/etc/app/keys/{header['kid']}", "rb")` inside an authentication middleware PR is one of those code-review moments that immediately stops the merge. The JSON Web Signature (`JWS`) `kid` header exists to make key rotation painless—telling the verifier which key signed the token so it doesn't have to loop through every active key. The catch is that `kid` lives inside the *unverified* JOSE header, meaning any client can rewrite it before a single byte of cryptographic verification ever runs.

![Suisei Intro](/assets/images/bandit/suipad.gif)

---

## Why JOSE Headers Are Untrusted User Input

A compact JWS has three Base64URL-encoded segments: `header.payload.signature`. Because the verifier needs to know *which* algorithm and key to use before it can check `signature`, it has no choice but to Base64URL-decode and JSON-parse `header` while it is still completely unauthenticated.

```text
Naive Lookup:
  token ─▶ decode header ─▶ open("/etc/keys/" + kid) ─▶ key = b"" (/dev/null) ─▶ HMAC-SHA256 passes!

Hardened Lookup:
  token ─▶ decode header ─▶ TRUSTED_KEYRING.get(kid) ─▶ pin entry.algorithm ─▶ verify signature + exp/aud
                                  │
                             missing -> fail closed (401)
```

Per **RFC 7515 §4.1.4**, `kid` is purely an opaque hint, yet real-world implementations repeatedly wire it straight into dangerous sinks:

- **Filesystem paths:** `open(f"/etc/app/keys/{kid}", "rb").read()`. Traversing to `../../../../dev/null` yields zero bytes (`b""`), while traversing to a static predictable file (`/proc/sys/kernel/osrelease`, `/etc/hostname`, or a shipped public asset like `/var/www/static/favicon.ico`) hands the attacker known bytes to sign an `HS256` token.
- **SQL queries:** `SELECT secret FROM signing_keys WHERE id = '{kid}'`. An injected `' UNION SELECT 'attacker-chosen-secret'--` returns a known string directly from SQLite or Postgres as the HMAC key.
- **Related header sinks:** Sibling JOSE headers (`jku` for remote JWKS URLs, `x5u` for X.509 cert chains, and embedded `jwk` objects) fail the exact same way when the verifier fetches or trusts attacker-supplied key material before validating provenance.

---

## Anatomy of a Forged Token Using `/dev/null`

Take a look at a decoded JWT header targeting a naive HMAC verifier on Linux:

```json
{
  "alg": "HS256",
  "typ": "JWT",
  "kid": "../../../../dev/null"
}
```

When a vulnerable verifier accepts that token, three things happen in sequence:
1. It decodes the header and extracts `kid = "../../../../dev/null"` without sanitizing path separators or dot-segments.
2. `os.path.join("/opt/auth/keys/", header["kid"])` or string concatenation resolves through the kernel VFS to `/dev/null`, and `.read()` returns `b""`. (Note a subtle Python footgun: `os.path.join("/opt/auth/keys/", "/etc/passwd")` discards the base directory completely whenever `kid` begins with a leading `/`!)
3. Under **RFC 2104** (HMAC-SHA256), a 0-byte key is completely valid: HMAC zero-pads the empty key to the 64-byte SHA-256 block size, XORs it with `ipad` (`0x36`) and `opad` (`0x5c`), and computes a normal 32-byte digest over `header_b64.payload_b64`. Anyone can reproduce that exact signature offline with `openssl dgst` or three lines of Python, forging `"role": "admin"` claims at will.

Even if `/dev/null` is blocked or the container runs on Windows where `/dev/null` doesn't exist, an attacker can target any readable file with predictable contents on the container image—such as `/proc/sys/kernel/osrelease`, `/etc/os-release`, or a static bundle inside `/app/public/`. Worse still, if a service normally signs with `RS256` and stores its public PEM certificate inside `/app/static/` or `/etc/app/certs/`, a `kid` traversal paired with `"alg": "HS256"` pulls the *public* PEM bytes into an HMAC verifier—combining `kid` path traversal with classic `RS256 -> HS256` algorithm confusion.

---

## Replacing Dynamic Lookups With an Immutable Keyring

Never map `kid` to a filesystem path, template string, remote URL, or unparameterized SQL query at request time. Load active verification keys at startup (or from an authenticated background JWKS sync job pinning a single trusted IdP issuer URL) into an in-memory map, and **bind the allowed algorithm to each `kid` entry**.

If your architecture rotates keys dynamically via an IdP JWKS endpoint rather than static deploy-time config, enforce three extra guardrails:
- **Pin the JWKS URL in server config:** Never read `jku` or `x5u` from the incoming token, and restrict `kid` syntax to a tight pattern (`^[A-Za-z0-9._-]{1,64}$`) before consulting the cache.
- **Guard against `kid` cache-busting DoS:** Do not blindly refetch the IdP's JWKS endpoint on every unknown `kid` from an unauthenticated caller. Rate-limit or cooldown JWKS refreshes (for example, at most once every 60 seconds) so attackers cannot turn random `kid` floods into an upstream amplification loop.
- **Require matching `kty` and `alg`:** Validate that an RSA key from JWKS can only verify `RS256`/`PS256` tokens and never `HS256`.

```python
from dataclasses import dataclass
from typing import Mapping
import jwt
from jwt import InvalidTokenError

@dataclass(frozen=True)
class KeyEntry:
    algorithm: str
    key_material: str | bytes

# Loaded from KMS / Vault / static config at startup — never resolved from disk per request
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

def verify_jwt_strict(token: str, expected_aud: str, expected_iss: str) -> dict:
    try:
        header = jwt.get_unverified_header(token)
    except InvalidTokenError as exc:
        raise PermissionError("Malformed JWT header") from exc

    kid = header.get("kid")
    if not isinstance(kid, str) or kid not in TRUSTED_KEYRING:
        raise PermissionError("Unknown or invalid kid")

    entry = TRUSTED_KEYRING[kid]

    # Pin algorithm from keyring metadata — blocks alg=none and RS256->HS256 confusion
    if header.get("alg") != entry.algorithm:
        raise PermissionError("Algorithm mismatch for kid")

    try:
        return jwt.decode(
            token,
            key=entry.key_material,
            algorithms=[entry.algorithm],
            audience=expected_aud,
            issuer=expected_iss,
            options={"require": ["exp", "sub", "iat"]},
        )
    except InvalidTokenError as exc:
        raise PermissionError("JWT verification failed") from exc
```

Notice how `TRUSTED_KEYRING[kid]` fails closed on every invalid input: traversal payloads (`../../../../dev/null`), SQL payloads, null bytes, and non-string JSON values (`kid: 123` or `kid: null`) miss the dictionary lookup before touching any cryptographic primitive. Passing `algorithms=[entry.algorithm]` alongside `audience`, `issuer`, and `require` prevents cross-service token replay too.

---

## Inspecting Tokens and Testing Key-Rotation Edge Cases

During audits, you can inspect an untrusted token's JOSE header safely on the command line without executing verification logic using Python's stdlib or `jq`:

```bash
python3 -c 'import sys,base64,json; h=sys.argv[1].split(".")[0]; print(json.dumps(json.loads(base64.urlsafe_b64decode(h+"==")), indent=2))' "$TOKEN"
```

And in CI, cover traversal strings, SQLi strings, `alg=none`, and algorithm mismatches against your verifier:

```python
import time
import jwt
import pytest

def test_kid_traversal_and_alg_confusion_rejected(monkeypatch):
    test_secret = b"suisei-test-signing-key-32bytes!"
    monkeypatch.setitem(
        TRUSTED_KEYRING,
        "test-hs256-v1",
        KeyEntry(algorithm="HS256", key_material=test_secret),
    )

    now = int(time.time())
    claims = {
        "sub": "user-42",
        "aud": "api.example.internal",
        "iss": "auth.example.internal",
        "iat": now,
        "exp": now + 300,
    }

    valid_tok = jwt.encode(claims, test_secret, algorithm="HS256", headers={"kid": "test-hs256-v1"})
    assert verify_jwt_strict(valid_tok, "api.example.internal", "auth.example.internal")["sub"] == "user-42"

    for bad_kid in ("../../../../dev/null", "' UNION SELECT 'abc'--", "", 123, None):
        forged = jwt.encode(claims, b"", algorithm="HS256", headers={"kid": bad_kid})
        with pytest.raises(PermissionError, match="Unknown or invalid kid"):
            verify_jwt_strict(forged, "api.example.internal", "auth.example.internal")

    none_tok = jwt.encode(claims, "", algorithm="none", headers={"kid": "test-hs256-v1"})
    with pytest.raises(PermissionError, match="Algorithm mismatch"):
        verify_jwt_strict(none_tok, "api.example.internal", "auth.example.internal")
```

```text
$ pytest -v tests/test_jwt_kid.py
tests/test_jwt_kid.py::test_kid_traversal_and_alg_confusion_rejected PASSED   [100%]
```

---

## Production Key Management and Monitoring

- **Audit existing codebases for unverified-header sinks:** Search repositories (`rg -n "get_unverified_header|decodeHeader|jwt\.decode"`) and verify `kid` never reaches `open()`, `fs.readFile()`, `fetch()`, or string-interpolated SQL. Check `semgrep` rules in CI so new PRs cannot reintroduce dynamic key-path joins.
- **Follow a zero-downtime key-rotation sequence:** Publish the new `kid` into `TRUSTED_KEYRING` (or JWKS) across all verifier replicas *first*, wait until verification caches refresh, switch the issuer to sign with the new `kid`, and retire the old `kid` only after the longest active token `exp` window has elapsed.
- **Prefer asymmetric keys (`EdDSA` / `RS256`):** Resource servers only need public keys to verify signatures, eliminating shared HMAC secrets across services. If `HS256` is unavoidable internally, enforce >= 256 bits of CSPRNG entropy and reject zero-length keys at startup.
- **Monitor `kid`-miss and `alg`-mismatch rates:** Log sanitized failure reasons (like `jwt_unknown_kid` or `jwt_alg_mismatch`—never log the raw JWT bearer string itself!) and alert on spikes, which reliably expose active `kid` fuzzing against your auth layer.

---

## Thanks for reading!

Keep your signing keys off the user's filesystem path — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/behemoth/sui.gif)

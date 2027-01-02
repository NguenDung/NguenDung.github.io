---
title: "PortSwigger Academy — JWT Signature Verification & Key Management"
description: "Preventing alg:none acceptance, HS256/RS256 key confusion, and untrusted jwk/kid header injection when validating JSON Web Tokens."
pubDate: "2023-11-27"
slug: "portswigger-jwt-signature-verification-and-kid-safety"
category: "Web"
series: "portswigger"
seriesOrder: 7
difficulty: "Intermediate"
tags: ["portswigger", "web", "jwt", "auth-bypass", "crypto", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

A signed JSON Web Token (JWS) carries a subtle architectural contradiction: it is self-describing. Before an API gateway can verify the third segment (`signature`), it has to Base64URL-decode the first segment (`header`)—an unauthenticated JSON blob controlled entirely by the client. When a verifier lets fields inside that untrusted header (`alg`, `jwk`, `jku`, or `kid`) dictate *how* and *with which key* the signature gets checked, attackers gain control over verification logic before a single cryptographic comparison executes.

![Suisei Intro](/assets/images/aboutme/suisei.gif)

---

## Anatomy of a JWS & The Unauthenticated Header Paradox

A compact JWS has the exact wire structure `BASE64URL(UTF8(header)) || '.' || BASE64URL(payload) || '.' || BASE64URL(signature)`. Notice that Base64URL (RFC 4648 §5) replaces `+` and `/` with `-` and `_` and strips trailing `=` padding. The signature covers the exact ASCII bytes of `header.payload`—meaning the header itself is *signed*, but only *after* verification passes.

```text
  Incoming Bearer / Cookie JWT:  <header_b64>.<payload_b64>.<sig_b64>
                                       │
        ┌──────────────────────────────┴───────────────────────────────┐
        ▼ (UNSAFE: header drives policy)                               ▼ (SAFE: server pins policy)
   Read header.alg / jwk / jku / kid                            1. Enforce 3-part format & max size
        │                                                       2. Pin allowed alg list (e.g. ["RS256"])
        ├─▶ alg="none" -> skip sig check!                       3. Ignore inline jwk & external jku
        ├─▶ alg="HS256" -> feed RSA pubkey as HMAC key!         4. Lookup kid in pinned JWKS / Map only
        └─▶ kid="../../dev/null" -> empty key ""                5. Verify signature -> validate iss/aud/exp
```

The core invariant is straightforward: **never trust anything in the decoded header until the signature passes verification against server-chosen policy.**

---

## Signature Stripping & Case-Insensitive `alg:none` Bugs

Two distinct mistakes neutralize signature checking altogether:

1. **Calling decode instead of verify:** Helpers like `jwt.decode()` parse Base64URL JSON for logging or routing without checking the third segment at all. If an endpoint reads claims from a decoded token prior to middleware verification—or forgets to call `verify()` on an internal microservice—an attacker simply edits `sub` or `role` directly.
2. **Permitting `alg: "none"`:** RFC 7519 defines the `"none"` algorithm for unsecured JWTs (`header.payload.`). Older libraries or permissive configurations accept empty signatures whenever `header.alg` equals `"none"`, and naive string checks (`if (alg === 'none') throw`) fail when an attacker sends `"None"`, `"NONE"`, or `"nOnE"` before a case-insensitive switch dispatches to the unsecured handler.

```http
GET /admin/users HTTP/1.1
Host: lab.local
Cookie: session=eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJhZG1pbiIsInJvbGUiOiJhZG1pbmlzdHJhdG9yIn0.
```

If stripping the third segment while keeping the trailing dot yields `200 OK`, the backend is not enforcing a strict server-side algorithm allowlist.

---

## RS256-to-HS256 Algorithm Confusion Under the Hood

Algorithm confusion exploits polymorphic `verify(token, key)` APIs that infer the cryptographic primitive from `header.alg` instead of the server's key type:

- **Intended `RS256` (RSASSA-PKCS1-v1_5 with SHA-256):** The identity provider signs with private exponent `d` and modulus `n`. The verifier checks `s^e mod n` against the PKCS#1 v1.5 `EMSA-PKCS1-v1_5` padded ASN.1 `DigestInfo` structure containing `SHA256(header.payload)` using the public key `(e, n)`.
- **Confused `HS256` (HMAC-SHA256):** HMAC computes `SHA256((K' ^ opad) || SHA256((K' ^ ipad) || message))` using a single symmetric secret `K`. If the server passes its exported RSA public key (from `/jwks.json` or an X.509 certificate) as the `key` argument to an unconstrained `verify()` call, switching `header.alg` to `"HS256"` makes the library feed the literal *public key bytes* as `K`!

A subtle real-world detail often trips up both defenders and lab solvers: **the attacker's HMAC secret must match the exact byte encoding the server feeds into HMAC**—for example, SPKI PEM (`-----BEGIN PUBLIC KEY-----...`) with `\n` vs `\r\n` line endings, PKCS#1 PEM (`-----BEGIN RSA PUBLIC KEY-----`), or raw DER bytes. Even if the server doesn't expose `/jwks.json`, an attacker can sometimes recover the RSA modulus `n` mathematically from two existing `RS256` tokens using `RS256` signature GCD tricks, reconstruct the PEM, and forge `HS256` tokens. Pinning `algorithms: ['RS256']` (or `['EdDSA']`) completely closes this class of bugs because symmetric and asymmetric key types never share a verification path.

---

## Key Injection via `jwk`, `jku`, and `kid` Lookup Sinks

Even with `algorithms` locked to `['RS256']`, letting the token dictate which key verifies it breaks the trust boundary:

- **Inline `jwk` embedding:** If a verifier trusts `header.jwk`, an attacker generates a fresh RSA-2048 keypair locally, signs `{"sub":"administrator"}` with their private key, and embeds their matching public `(n, e)` components right inside `header.jwk`.
- **Untrusted `jku` fetching:** Fetching a remote JWKS URL from `header.jku` without pinning the exact origin invites both forged-key injection and Server-Side Request Forgery (SSRF). Naive allowlists like `url.startsWith("https://auth.example.com")` still break if an open redirect or CRLF/header-injection bug on `auth.example.com` reflects attacker JSON.
- **`kid` filesystem and SQL injection:** Custom verifiers frequently resolve `header.kid` dynamically, such as `readFile('/keys/' + kid)` or `SELECT key FROM signing_keys WHERE kid = '${kid}'`. On Linux, traversing `kid` to `../../../../dev/null` returns `0` bytes—allowing an attacker to sign any `HS256` token using an empty byte string `b""` as the HMAC secret. In SQL-backed key stores, `kid: "' UNION SELECT 'deadbeef' -- "` forces the query to return `'deadbeef'` as the verification secret.

---

## Inspecting & Hardening the Verifier

You can inspect an arbitrary JWT's header and payload safely from the shell without trusting its claims, and verify how a JWKS endpoint formats its public keys:

```bash
# Decode header and payload segments locally with Python base64url (handles missing '=' padding)
python3 -c '
import base64, json, sys
h, p, _ = sys.argv[1].split(".")
dec = lambda s: json.loads(base64.urlsafe_b64decode(s + "=" * (-len(s) % 4)))
print("HEADER:", json.dumps(dec(h), indent=2))
print("PAYLOAD:", json.dumps(dec(p), indent=2))
' "$TOKEN"

# Inspect a server X.509 / SPKI public key format via OpenSSL
openssl pkey -pubin -in server-spki.pem -text -noout
```

In production TypeScript services, use a library such as `jose` that separates key discovery from header parsing and pins every cryptographic invariant explicitly:

```typescript
import { createRemoteJWKSet, jwtVerify, JWTPayload } from 'jose';

// 1. Pin JWKS to an exact internal HTTPS origin; ignore inline jwk and external jku headers
const JWKS = createRemoteJWKSet(
  new URL('https://auth.internal.example.com/.well-known/jwks.json')
);

// 2. If verifying local symmetric keys, resolve kid strictly from a preloaded Map
const SYMMETRIC_KEYS = new Map<string, Uint8Array>();

export async function verifyAccessToken(token: string): Promise<JWTPayload> {
  if (!token || token.split('.').length !== 3) {
    throw new Error('Malformed JWT structure');
  }

  const { payload, protectedHeader } = await jwtVerify(token, JWKS, {
    algorithms: ['EdDSA', 'RS256'], // Never mix HS* and RS*/EdDSA in one verifier
    issuer: 'https://auth.internal.example.com',
    audience: 'api.example.com',
    clockTolerance: '15s',
  });

  if (!protectedHeader.kid || !/^[A-Za-z0-9_-]{1,64}$/.test(protectedHeader.kid)) {
    throw new Error('Invalid or missing key identifier');
  }
  return payload;
}
```

### Hardening & Detection Checklist
- **Enforce strict algorithm pinning:** Never combine `HS*` and `RS*`/`EdDSA` in the same `algorithms` array, and reject `"none"` case-insensitively before key lookup.
- **Ignore untrusted `jwk` and `jku`:** Resolve verification keys exclusively from server-configured JWKS URLs or an in-memory key map keyed by `kid`. During zero-downtime key rotation, publish both old and new public keys in your pinned `/.well-known/jwks.json` endpoint—each tagged with a distinct `kid` (such as an RFC 7638 JWK thumbprint)—and keep the prior key active only for one token lifetime rather than ever accepting inline keys from tokens.
- **Sanitize `kid` as an opaque identifier:** Match `kid` against `^[A-Za-z0-9_-]{1,64}$` and query via an in-memory `Map` or parameterized SQL—never build file paths or interpolated queries from it.
- **Monitor authentication anomalies:** Log and alert on spikes in JWT rejections carrying `alg=none`, `jwk`/`jku` headers, or unrecognized `kid` values; they are reliable fingerprints of automated JWT fuzzers like `jwt_tool`.
- **Validate temporal and scope claims:** Always enforce `exp`, `nbf`, `iss`, and `aud`, keeping access token lifetimes short (5–15 minutes).

---

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/krypton/sui.gif)

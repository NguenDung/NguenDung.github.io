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
readingTime: 5
---

Konmachi — **SuiiKawaii** here! 💙✨ Today we're diving into **PortSwigger Academy — JWT Signature Verification & Key Management**. JSON Web Tokens look deceptively simple—three Base64URL segments separated by dots—yet trusting the unauthenticated header segment during verification is one of the most reliable ways authentication systems break in production. Let's trace the exact failure modes and build a strictly pinned verifier.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## Architecture & Trust Boundaries in Stateless JWT Auth

A signed JWS (`header.payload.signature`) is self-describing: the `header` JSON claims *which* algorithm (`alg`) and *which* key (`kid`, `jwk`, `jku`) produced the signature. The fundamental design rule is simple: **nothing inside the unverified token header is trustworthy until after the signature passes verification against server-chosen policy.**

Whenever an application reads `header.alg`, `header.jwk`, `header.jku`, or `header.kid` first and lets those fields drive verification behavior, an attacker controls the verifier's control flow before any cryptography checks run.

```json
// Legitimate RS256 token header
{ "alg": "RS256", "typ": "JWT", "kid": "auth-2023-11" }

// Attack pattern A: Signature stripping via alg:none
{ "alg": "none", "typ": "JWT" }

// Attack pattern B: Embedded self-signed public key
{
  "alg": "RS256",
  "jwk": { "kty": "RSA", "kid": "forged", "n": "0vx7agoebGcQ...", "e": "AQAB" }
}

// Attack pattern C: Path traversal / SQLi inside kid key lookup
{ "alg": "HS256", "kid": "../../../../dev/null" }
```

---

## Failure Mode 1: Unverified Signatures & alg:none Acceptance

Two closely related implementation bugs bypass signature checks entirely:

1. Calling a decoding helper (`jwt.decode()`) instead of a cryptographic verification method (`jwt.verify()`), which parses claims without checking the third segment at all.
2. Leaving `alg: "none"` enabled in a library that treats an empty signature (`header.payload.`) as valid when `header.alg` equals `"none"`, `"None"`, or `"NONE"`.

```http
GET /admin/users HTTP/1.1
Host: lab.local
Cookie: session=eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJhZG1pbiIsInJvbGUiOiJhZG1pbmlzdHJhdG9yIn0.

HTTP/1.1 200 OK
Content-Type: application/json

{"status": "ok", "users": ["alice", "carlos", "wiener"]}
```

If an API responds `200 OK` when the signature segment is emptied and `alg` is swapped to `none`, the backend isn't enforcing an algorithm allowlist at the verification boundary.

---

## Failure Mode 2: HS256 / RS256 Algorithm Confusion

Algorithm confusion arises when a server exposes its RSA public key (via `/jwks.json` or an embedded certificate) and passes that same `publicKey` blob into a generic `verify(token, key)` function without pinning `algorithms: ['RS256']`.

- **Intended `RS256` flow:** Private key signs, public key verifies using asymmetric RSA-PKCS1-v1_5 + SHA-256.
- **Confused `HS256` flow:** If the token header says `"alg": "HS256"` and the library isn't constrained, it treats the server's *public* PEM/JWK bytes as a symmetric HMAC-SHA256 shared secret. Because the public key is public by definition, anyone can compute a valid HMAC tag over forged claims using the server's own public key!

---

## Failure Mode 3: Untrusted jwk, jku, and kid Header Injection

Even when `algorithms` is pinned to `['RS256']`, letting the token dictate *which* key verifies it breaks the trust model:

- **`jwk` / `jku` headers:** If a verifier honors an inline `jwk` or fetches a remote `jku` URL without pinning it to an exact, server-configured JWKS origin, an attacker can sign a forged token with their own RSA keypair and attach the matching public key right inside the header.
- **`kid` header injection:** Some custom verifiers build a file path or SQL query from `header.kid`—for example `fs.readFileSync('/keys/' + header.kid)` or `SELECT secret FROM keys WHERE kid = '${kid}'`. In the filesystem case, pointing `kid` at `../../../../dev/null` yields an empty byte string as the HMAC secret, letting an attacker sign arbitrary `HS256` tokens with `""`. In the SQL case, a `UNION SELECT` inside `kid` can return a known string as the verification secret.

---

## Reference Verification Pipeline & Key Rotation Checklist

The cleanest mitigation is separating **key resolution** from **token parsing** and pinning every cryptographic invariant on the server:

```typescript
import { createRemoteJWKSet, jwtVerify, JWTPayload } from 'jose';

// 1. Pin JWKS to an exact internal/trusted HTTPS origin (never read jku from tokens)
const JWKS = createRemoteJWKSet(new URL('https://auth.internal.example.com/.well-known/jwks.json'));

// 2. For local symmetric/static keys, resolve kid via a strict in-memory Map (never filesystem/SQL)
const LOCAL_KEYS = new Map<string, Uint8Array>();

export async function verifyAccessToken(token: string): Promise<JWTPayload> {
  if (!token || token.split('.').length !== 3) {
    throw new Error('Malformed JWT structure');
  }

  const { payload, protectedHeader } = await jwtVerify(token, JWKS, {
    algorithms: ['EdDSA', 'RS256'], // Never mix symmetric (HS*) and asymmetric algorithms
    issuer: 'https://auth.internal.example.com',
    audience: 'api.example.com',
    clockTolerance: '15s',
  });

  if (!protectedHeader.kid) {
    throw new Error('Missing key identifier');
  }
  return payload;
}
```

Notice how `jose`'s `jwtVerify` ignores inline `jwk` and `jku` headers by default, refuses `alg: "none"`, enforces the explicit `algorithms` array, and verifies `iss`, `aud`, and `exp` automatically.

### Automated Verification Output

Always maintain negative regression tests covering every JWT bypass vector so a library upgrade or refactor never reintroduces header trust bugs:

```bash
$ npx vitest run tests/jwt-verifier.test.ts
 ✓ rejects alg:none tokens with empty signature (3ms)
 ✓ rejects HS256 token signed with server RSA public key (2ms)
 ✓ ignores embedded jwk header and rejects untrusted signature (2ms)
 ✓ rejects path-traversal kid values outside key allowlist (1ms)
 ✓ accepts valid RS256 token from pinned JWKS endpoint (4ms)

Test Files  1 passed (1)
     Tests  5 passed (5)
```

### Hardening Checklist
- **Pin allowed algorithms explicitly:** Keep `HS*` and `RS*`/`EdDSA` strictly separated; never share one `verify()` call across symmetric and asymmetric keys.
- **Ignore untrusted `jwk` and `jku`:** Resolve verification keys exclusively from server-pinned JWKS URLs or static key stores.
- **Treat `kid` as an opaque map key:** Validate `kid` against `[A-Za-z0-9_-]{1,64}` and look it up in an in-memory map or parameterized query—never concatenate it into paths or SQL.
- **Enforce `exp`, `iss`, and `aud`:** Pair short token lifetimes (5–15 minutes) with explicit issuer and audience validation.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/advice/cinema.gif)

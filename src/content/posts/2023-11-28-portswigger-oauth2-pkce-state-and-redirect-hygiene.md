---
title: "PortSwigger Academy — OAuth 2.0 & OIDC Hardening (PKCE, State, Redirects)"
description: "Eliminating authorization code interception, account-linking CSRF, and open redirect leaks with exact redirect URI matching, state nonces, and PKCE."
pubDate: "2024-01-04"
slug: "portswigger-oauth2-pkce-state-and-redirect-hygiene"
category: "Web"
series: "portswigger"
seriesOrder: 8
difficulty: "Advanced"
tags: ["portswigger", "web", "oauth2", "auth-bypass", "api-security", "csrf", "sql-injection"]
featured: false
comments: true
readingTime: 7
---

OAuth 2.0 and OpenID Connect split a single login event across two channels with completely different threat models: an observable, user-controlled browser front-channel and a private server-to-server back-channel. Even when TLS and JWT signing keys are spotless, most real account-takeover bugs happen in the glue between those two channels—loose `redirect_uri` normalization, unbound `state` parameters, missing `nonce` checks, or Authorization Code flows shipped without PKCE.

![Suisei Intro](/assets/images/natas/suipad.gif)

---

## Dual-Channel Trust Boundaries in Authorization Code Flows

In the Authorization Code grant (RFC 6749, updated by OAuth 2.1), the browser never handles long-lived access tokens directly. Instead, it ferries a single-use authorization `code` from the Identity Provider (IdP) back to the Relying Party (RP), which exchanges that code directly over HTTPS:

```text
  [Browser / Front-Channel]                     [Relying Party (RP)]              [IdP / Auth Server]
             │                                           │                                 │
             │── 1. GET /login ─────────────────────────▶│ (mint state, nonce,             │
             │                                           │  code_verifier -> S256 hash)    │
             │◀─ 2. 302 /authorize?state&nonce&challenge ┘                                 │
             │── 3. Authenticate + consent ───────────────────────────────────────────────▶│
             │◀─ 4. 302 redirect_uri?code=...&state=... ───────────────────────────────────┘
             │── 5. GET /callback?code&state ───────────▶│ (verify state == session)       │
             │                                           │── 6. POST /token (back-channel)▶│
             │                                           │   code + client_secret          │
             │                                           │        + code_verifier          │
             │                                           │◀─ 7. access_token + id_token ───┘
             │                                           │ (verify id_token sig + nonce)
```

Because step 4 crosses browser history, `Referer` headers, extensions, and proxy logs, the security of the entire handshake depends on two invariants: the IdP must refuse to deliver `code` anywhere except an exact pre-registered endpoint, and the RP must prove at `/token` that it is the exact instance that initiated step 1.

---

## Redirect URI Parser Differentials & Fragment Preservation

Authorization servers routinely get `redirect_uri` validation wrong by treating URLs as loose strings rather than structured origins. Attackers exploit mismatches between the IdP's validator and the browser's URL parser:

- **Prefix/suffix checks:** Checking `startsWith("https://app.example.com")` lets `https://app.example.com.attacker.test` pass; checking `endsWith("app.example.com")` matches `https://evil-app.example.com`.
- **Path traversal & open redirect chaining:** If the validator accepts `https://app.example.com/auth/callback/../go?next=https://attacker.test/log`, the IdP signs off on the `/auth/callback/` prefix, the browser normalizes `..` away to `/go?next=...`, and the RP's open redirect forwards the query string—including `?code=...`—straight to `attacker.test`.
- **Authority confusion & fragment retention:** URL parsers sometimes disagree on `https://app.example.com@attacker.test/cb` (`userinfo` vs host). Even subtler, browsers **preserve `#fragment` values across HTTP `302` redirects** unless the `Location` header explicitly sets a new fragment. In legacy Implicit flows (`response_type=token`) or hybrid flows, chaining a `redirect_uri` onto an open redirect carries `#access_token=...` all the way to the attacker's landing page.

```http
GET /authorize?client_id=app_123&response_type=code&redirect_uri=https://app.example.com/auth/callback/../go?next=https://untrusted.example/log HTTP/1.1
Host: idp.example.com

HTTP/1.1 302 Found
Location: https://app.example.com/auth/callback/../go?next=https://untrusted.example/log&code=spl_8f92a1c4&state=xyz
```

RFC 6749 §3.1.2.3 and OAuth 2.1 eliminate this entire bug class by requiring **exact byte-for-byte string equality** against the client's registered callback list—no wildcards, no dot-segment normalization, and no arbitrary query parameters.

---

## State vs. Nonce: Stopping Login CSRF and Token Replay

Engineers often treat `state` and `nonce` as interchangeable, yet they protect different boundaries:

- **`state` (OAuth 2.0 CSRF protection):** Protects the RP's `/callback` endpoint. Without a high-entropy `state` bound to the user's `HttpOnly; SameSite=Lax; Secure` browser session, an attacker starts an OAuth login on their own account, pauses before hitting `/callback`, and tricks a victim into visiting `/callback?code=ATTACKER_CODE`. On "Connect social account" flows, the victim's active session cookie binds the attacker's IdP identity to the victim's account—allowing the attacker to log in as the victim via SSO later. Note that `SameSite=Lax` allows session cookies on top-level `GET` navigations back from the IdP (whereas `SameSite=Strict` breaks `GET` callbacks and `SameSite=Lax` drops cookies on cross-site `POST` `response_mode=form_post` callbacks, often tempting developers into setting `SameSite=None`).
- **`nonce` (OIDC ID Token replay protection):** Embedded inside the signed `id_token` claims (`{"nonce": "..."}`) and returned over the back-channel (or hybrid response). Binding `nonce` to the initiating session stops an attacker from replaying or swapping a stolen `id_token` into another login transaction. In OIDC hybrid flows (`response_type=code id_token`), the RP must also validate `c_hash` (left half of `SHA-256(code)`, Base64URL-encoded) inside the `id_token` so a front-channel authorization code cannot be swapped independently of the ID token.

Also remember `Referer` leakage and client authentication hygiene: if `/auth/callback` renders third-party analytics, fonts, or user-supplied image URLs directly after the redirect, the browser may leak `?code=...&state=...` in the `Referer` header unless the callback response sets `Referrer-Policy: no-referrer` and immediately `302`-redirects to a clean route. For confidential backend clients, prefer asymmetric `private_key_jwt` assertions (RFC 7523) over static `client_secret` strings so a leaked config file doesn't expose a long-lived shared secret.

---

## PKCE Internals & Preventing `S256` Downgrades

Proof Key for Code Exchange (PKCE, RFC 7636) defeats authorization code interception—whether on a public mobile/SPA client without a `client_secret`, or on a confidential web backend whose `code` leaked via logs or `Referer`.

Before redirecting to `/authorize`, the client generates a cryptographic random `code_verifier` (43–128 characters from the unreserved set `[A-Za-z0-9._~-]`) and derives:

$$\text{code\_challenge} = \text{BASE64URL}(\text{SHA256}(\text{ASCII}(\text{code\_verifier})))$$

with trailing `=` padding stripped (producing a 43-character digest). The IdP stores `(code_challenge, code_challenge_method="S256")` alongside the issued `code`. At `/token`, the IdP recomputes `BASE64URL(SHA256(submitted_verifier))` and checks equality in constant time. Two subtle server-side bugs break PKCE in practice:

1. **Allowing `code_challenge_method=plain`:** With `plain`, `code_challenge == code_verifier`, so any eavesdropper who saw `/authorize` already holds the verifier.
2. **Optional PKCE enforcement (downgrade attack):** If an IdP only checks `code_verifier` *when `code_challenge` was sent at `/authorize`*, an attacker who intercepts a `code` simply omits `code_challenge` in a fresh flow or strips `code_verifier` if the server fails to mandate PKCE per client policy. OAuth 2.1 requires PKCE (`S256` only) for all clients.

---

## Reference Boundary Code & Staging Audit Checks

On the Authorization Server side, validate exact `redirect_uri` equality and strict `S256` PKCE parameters before issuing any `code`, and verify the verifier in constant time at `/token`:

```typescript
import crypto from 'node:crypto';

const REGISTERED_REDIRECTS = new Set([
  'https://app.example.com/auth/callback',
]);

export function validateAuthorizeParams(
  redirectUri: string,
  challengeMethod: string,
  challenge: string
): void {
  if (!REGISTERED_REDIRECTS.has(redirectUri)) {
    throw new Error('invalid_redirect_uri');
  }
  if (challengeMethod !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) {
    throw new Error('invalid_pkce_challenge');
  }
}

export function verifyPkceS256(storedChallenge: string, codeVerifier: string): boolean {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(codeVerifier)) return false;
  const computed = crypto.createHash('sha256').update(codeVerifier, 'ascii').digest('base64url');
  const a = Buffer.from(storedChallenge, 'utf8');
  const b = Buffer.from(computed, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
```

On the Relying Party (OIDC Client), mint single-use `state`, `nonce`, and `code_verifier` values tied to an `HttpOnly; SameSite=Lax; Secure` session, and delete them immediately after verification:

```typescript
export function startOidcLogin(session: Record<string, string>): string {
  const state = crypto.randomBytes(32).toString('base64url');
  const nonce = crypto.randomBytes(32).toString('base64url');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier, 'ascii').digest('base64url');

  session.oauthState = state;
  session.oidcNonce = nonce;
  session.pkceVerifier = codeVerifier;

  const params = new URLSearchParams({
    client_id: 'app_123',
    response_type: 'code',
    scope: 'openid profile email',
    redirect_uri: 'https://app.example.com/auth/callback',
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });
  return `https://idp.example.com/authorize?${params.toString()}`;
}

export function assertValidCallback(
  session: Record<string, string>,
  returnedState: string,
  idTokenNonce: string
): void {
  const sA = Buffer.from(session.oauthState ?? '', 'utf8');
  const sB = Buffer.from(returnedState ?? '', 'utf8');
  if (sA.length === 0 || sA.length !== sB.length || !crypto.timingSafeEqual(sA, sB)) {
    throw new Error('CSRF check failed: state mismatch');
  }
  const nA = Buffer.from(session.oidcNonce ?? '', 'utf8');
  const nB = Buffer.from(idTokenNonce ?? '', 'utf8');
  if (nA.length === 0 || nA.length !== nB.length || !crypto.timingSafeEqual(nA, nB)) {
    throw new Error('Replay check failed: ID token nonce mismatch');
  }
  delete session.oauthState;
  delete session.oidcNonce;
}
```

You can sanity-check your staging IdP's boundary behavior directly from the shell—generating a real S256 verifier pair and probing whether `/authorize` rejects path traversal or `plain` downgrades:

```bash
# Generate an S256 verifier/challenge pair and verify the IdP rejects 'plain' and '/../'
python3 -c '
import base64, hashlib, secrets
v = secrets.token_urlsafe(32)
c = base64.urlsafe_b64encode(hashlib.sha256(v.encode()).digest()).rstrip(b"=").decode()
print("verifier:", v)
print("challenge:", c)
'

curl -s -o /dev/null -w "traversal_status=%{http_code}\n" \
  "https://idp.staging.internal/authorize?client_id=app_123&response_type=code&redirect_uri=https://app.example.com/auth/callback/../evil&code_challenge=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&code_challenge_method=S256"

curl -s -o /dev/null -w "plain_pkce_status=%{http_code}\n" \
  "https://idp.staging.internal/authorize?client_id=app_123&response_type=code&redirect_uri=https://app.example.com/auth/callback&code_challenge=plainsecret123&code_challenge_method=plain"
```

### Hardening & Detection Checklist
- **Retire the Implicit Flow:** Reject `response_type=token` and `id_token` in URL fragments; enforce Authorization Code + `S256` PKCE for every client.
- **Exact `redirect_uri` equality:** Enforce HTTPS in production and byte-for-byte registered URI matching without path normalization or query wildcards.
- **Single-use `code` & short TTL:** Expire authorization codes within 60 seconds, invalidate immediately on first `/token` redemption, and revoke any already-issued tokens if a `code` is replayed (RFC 6749 §4.1.2).
- **Telemetry & detection:** Alert on spikes in `invalid_grant` (code replay/PKCE mismatch), `redirect_uri` rejection events, and `/callback` hits missing a valid `state` cookie—common signatures of active code-interception or login-CSRF campaigns.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/binary/sui.gif)
